//! The swatch library: history, groups, settings and their SQLite file.

use nsh_core::prelude::*;
use rusqlite::{Connection, params};
use std::sync::{Mutex, MutexGuard};

/// A picked color kept in the history.
#[derive(Debug, Clone, JsObject)]
pub struct Swatch {
    pub id: i64,
    /// `#RRGGBB`, upper case.
    pub hex: String,
    /// The user's name for it, when they gave one.
    pub name: Option<String>,
    /// The groups it was moved into: it may be in several.
    pub group_ids: Vec<i64>,
    /// Milliseconds since the Unix epoch.
    pub picked_at: i64,
    /// Where it was picked, when the screen said.
    pub x: Option<i32>,
    pub y: Option<i32>,
}

/// A named group of swatches. There is no limit on how many there are.
#[derive(Debug, Clone, JsObject)]
pub struct Group {
    pub id: i64,
    pub name: String,
    /// The swatches in it.
    pub count: i64,
}

/// What the settings screen changes.
#[derive(Debug, Clone, JsObject)]
pub struct Settings {
    /// The keystroke that opens the picker, as `nsh/desktop`'s shortcuts take it.
    pub picker_shortcut: String,
    /// The keystroke that shows the main window, or `""` when it is off.
    pub window_shortcut: String,
    /// Whether a tray icon shows.
    pub tray: bool,
    /// Whether the system opens the app at login.
    pub launch_at_login: bool,
    /// The format copied colors take: `hex`, `rgb`, `hsl`, `hsv` or `cmyk`.
    pub color_format: String,
    /// The interface font's family, or `None` for the system default.
    pub font_family: Option<String>,
    /// The language of the app's text: `auto` follows the system's preferred
    /// languages (Chinese where they lead, English in every other case),
    /// `zh` and `en` choose one outright.
    pub language: String,
    /// The appearance of the app's colors: `system` follows the system's
    /// light or dark look, `light` and `dark` choose one outright.
    pub theme: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            picker_shortcut: "alt+c".into(),
            window_shortcut: String::new(),
            tray: true,
            launch_at_login: false,
            color_format: "hex".into(),
            font_family: None,
            language: "auto".into(),
            theme: "system".into(),
        }
    }
}

/// The open database, shared by every call the app makes.
pub struct Library {
    conn: Mutex<Connection>,
}

impl Library {
    pub fn open(path: &str) -> Result<Self, String> {
        let conn = Connection::open(path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS groups (
                 id       INTEGER PRIMARY KEY AUTOINCREMENT,
                 name     TEXT NOT NULL UNIQUE,
                 created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS swatches (
                 id        INTEGER PRIMARY KEY AUTOINCREMENT,
                 hex       TEXT NOT NULL,
                 name      TEXT,
                 group_id  INTEGER REFERENCES groups(id) ON DELETE SET NULL,
                 picked_at INTEGER NOT NULL,
                 x         INTEGER,
                 y         INTEGER
             );
             -- A swatch may be in several groups.
             CREATE TABLE IF NOT EXISTS swatch_groups (
                 swatch_id INTEGER NOT NULL REFERENCES swatches(id) ON DELETE CASCADE,
                 group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
                 PRIMARY KEY (swatch_id, group_id)
             );
             CREATE INDEX IF NOT EXISTS swatches_picked_at ON swatches(picked_at DESC);
             CREATE TABLE IF NOT EXISTS settings (
                 key   TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );",
        )
        .map_err(|e| e.to_string())?;

        // Migrate once the one group per swatch an earlier version kept in
        // `swatches.group_id` into the join table, and retire the column. Run
        // on every open, as part of the schema above, the copy handed back any
        // group a swatch had left since: leaving drops only the join row and
        // never clears the old value, so a restarted app restored the group.
        // The version marks the move as done — the column is read once, then
        // emptied for good, and the join table alone owns the memberships.
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        if version < 1 {
            conn.execute_batch(
                "INSERT INTO swatch_groups (swatch_id, group_id)
                     SELECT id, group_id FROM swatches WHERE group_id IS NOT NULL
                 ON CONFLICT DO NOTHING;
                 UPDATE swatches SET group_id = NULL WHERE group_id IS NOT NULL;
                 PRAGMA user_version = 1;",
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(Library {
            conn: Mutex::new(conn),
        })
    }

    fn conn(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.conn
            .lock()
            .map_err(|_| "the database lock is poisoned".to_string())
    }

    /// Records a pick, then drops the oldest records past the limit. A color
    /// already kept is not added twice: its record takes the pick's place,
    /// its name and groups stay, and it comes to the top of the list.
    pub fn add_pick(
        &self,
        hex: &str,
        x: Option<i32>,
        y: Option<i32>,
        at: i64,
    ) -> Result<Swatch, String> {
        let conn = self.conn()?;
        let id: i64 = match conn.query_row("SELECT id FROM swatches WHERE hex = ?1", [hex], |row| {
            row.get(0)
        }) {
            Ok(id) => id,
            Err(rusqlite::Error::QueryReturnedNoRows) => {
                conn.execute(
                    "INSERT INTO swatches (hex, picked_at, x, y) VALUES (?1, ?2, ?3, ?4)",
                    params![hex, at, x, y],
                )
                .map_err(|e| e.to_string())?;
                conn.last_insert_rowid()
            }
            Err(e) => return Err(e.to_string()),
        };
        // The record's own row: its pick is the newest, so it comes first.
        conn.execute(
            "UPDATE swatches SET picked_at = ?2, x = ?3, y = ?4 WHERE id = ?1",
            params![id, at, x, y],
        )
        .map_err(|e| e.to_string())?;
        swatch_by_id(&conn, id)?.ok_or_else(|| "the new swatch vanished".to_string())
    }

    /// The history, newest first, optionally only one group's or only named ones.
    pub fn history(
        &self,
        group_id: Option<i64>,
        search: Option<&str>,
    ) -> Result<Vec<Swatch>, String> {
        let conn = self.conn()?;
        let mut sql =
            String::from("SELECT id, hex, name, picked_at, x, y FROM swatches WHERE 1 = 1");
        let mut args: Vec<rusqlite::types::Value> = Vec::new();
        if let Some(g) = group_id {
            sql.push_str(" AND id IN (SELECT swatch_id FROM swatch_groups WHERE group_id = ?)");
            args.push(g.into());
        }
        if let Some(s) = search.map(str::trim).filter(|s| !s.is_empty()) {
            sql.push_str(" AND (lower(hex) LIKE ? OR lower(coalesce(name, '')) LIKE ?)");
            let like = format!("%{}%", s.to_lowercase());
            args.push(like.clone().into());
            args.push(like.into());
        }
        sql.push_str(" ORDER BY picked_at DESC, id DESC");
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(args), swatch_row)
            .map_err(|e| e.to_string())?;
        let mut swatches = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        drop(stmt);
        let ids: Vec<i64> = swatches.iter().map(|s| s.id).collect();
        let memberships = groups_of(&conn, &ids)?;
        for swatch in &mut swatches {
            swatch.group_ids = memberships
                .iter()
                .filter(|(swatch_id, _)| *swatch_id == swatch.id)
                .map(|(_, group)| *group)
                .collect();
        }
        Ok(swatches)
    }

    /// Renames a swatch: its alias. An empty name clears it.
    pub fn rename_swatch(&self, id: i64, name: &str) -> Result<(), String> {
        let name = name.trim();
        let value: Option<&str> = if name.is_empty() { None } else { Some(name) };
        self.conn()?
            .execute(
                "UPDATE swatches SET name = ?1 WHERE id = ?2",
                params![value, id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Puts a swatch in a group, or takes it out of every group with `None`.
    pub fn set_swatch_group(&self, id: i64, group_id: Option<i64>) -> Result<(), String> {
        let conn = self.conn()?;
        match group_id {
            Some(group) => conn.execute(
                "INSERT OR IGNORE INTO swatch_groups (swatch_id, group_id) VALUES (?1, ?2)",
                params![id, group],
            ),
            None => conn.execute(
                "DELETE FROM swatch_groups WHERE swatch_id = ?1",
                params![id],
            ),
        }
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Takes a swatch out of one group, keeping the swatch and its other
    /// groups: what deleting in a group's own list does.
    pub fn remove_swatch_group(&self, id: i64, group_id: i64) -> Result<(), String> {
        self.conn()?
            .execute(
                "DELETE FROM swatch_groups WHERE swatch_id = ?1 AND group_id = ?2",
                params![id, group_id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn delete_swatch(&self, id: i64) -> Result<(), String> {
        self.conn()?
            .execute("DELETE FROM swatches WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_history(&self) -> Result<(), String> {
        self.conn()?
            .execute("DELETE FROM swatches", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// The groups, by name, with how many swatches each holds.
    pub fn groups(&self) -> Result<Vec<Group>, String> {
        let conn = self.conn()?;
        let mut stmt = conn
            .prepare(
                "SELECT g.id, g.name,
                        (SELECT count(*) FROM swatch_groups s WHERE s.group_id = g.id)
                 FROM groups g ORDER BY g.name COLLATE NOCASE",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Group {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    count: row.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())
    }

    pub fn create_group(&self, name: &str, at: i64) -> Result<Group, String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("a group needs a name".into());
        }
        let conn = self.conn()?;
        conn.execute(
            "INSERT INTO groups (name, created_at) VALUES (?1, ?2)",
            params![name, at],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE") {
                format!("分组已存在（{name}）")
            } else {
                e.to_string()
            }
        })?;
        Ok(Group {
            id: conn.last_insert_rowid(),
            name: name.to_owned(),
            count: 0,
        })
    }

    pub fn rename_group(&self, id: i64, name: &str) -> Result<(), String> {
        let name = name.trim();
        if name.is_empty() {
            return Err("a group needs a name".into());
        }
        self.conn()?
            .execute(
                "UPDATE groups SET name = ?1 WHERE id = ?2",
                params![name, id],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Deletes a group; its swatches stay in the history, ungrouped.
    pub fn delete_group(&self, id: i64) -> Result<(), String> {
        self.conn()?
            .execute("DELETE FROM groups WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn settings(&self) -> Result<Settings, String> {
        let conn = self.conn()?;
        let defaults = Settings::default();
        let get = |key: &str| -> Result<Option<String>, String> {
            conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| {
                r.get(0)
            })
            .map(Some)
            .or_else(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => Ok(None),
                other => Err(other.to_string()),
            })
        };
        Ok(Settings {
            picker_shortcut: get("picker_shortcut")?
                .unwrap_or_else(|| defaults.picker_shortcut.clone()),
            window_shortcut: get("window_shortcut")?
                .unwrap_or_else(|| defaults.window_shortcut.clone()),
            tray: get("tray")?.map(|v| v == "true").unwrap_or(defaults.tray),
            launch_at_login: get("launch_at_login")?
                .map(|v| v == "true")
                .unwrap_or(defaults.launch_at_login),
            color_format: get("color_format")?
                .filter(|v| matches!(v.as_str(), "hex" | "rgb" | "hsl" | "hsv" | "cmyk"))
                .unwrap_or(defaults.color_format),
            font_family: get("font_family")?.filter(|v| !v.is_empty()),
            language: get("language")?
                .filter(|v| matches!(v.as_str(), "auto" | "zh" | "en"))
                .unwrap_or(defaults.language),
            theme: get("theme")?
                .filter(|v| matches!(v.as_str(), "system" | "light" | "dark"))
                .unwrap_or(defaults.theme),
        })
    }

    pub fn save_settings(&self, settings: &Settings) -> Result<(), String> {
        let conn = self.conn()?;
        let pairs: [(&str, String); 8] = [
            ("picker_shortcut", settings.picker_shortcut.clone()),
            ("window_shortcut", settings.window_shortcut.clone()),
            ("tray", settings.tray.to_string()),
            ("launch_at_login", settings.launch_at_login.to_string()),
            ("color_format", settings.color_format.clone()),
            (
                "font_family",
                settings.font_family.clone().unwrap_or_default(),
            ),
            ("language", settings.language.clone()),
            ("theme", settings.theme.clone()),
        ];
        for (key, value) in pairs {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map_err(|e| e.to_string())?;
        }
        // The setting an earlier version kept is gone with it.
        conn.execute("DELETE FROM settings WHERE key = 'history_limit'", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

fn swatch_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Swatch> {
    Ok(Swatch {
        id: row.get(0)?,
        hex: row.get(1)?,
        name: row.get(2)?,
        group_ids: Vec::new(),
        picked_at: row.get(3)?,
        x: row.get(4)?,
        y: row.get(5)?,
    })
}

/// The groups each swatch of `ids` is in.
fn groups_of(conn: &Connection, ids: &[i64]) -> Result<Vec<(i64, i64)>, String> {
    let mut stmt = conn
        .prepare("SELECT swatch_id, group_id FROM swatch_groups WHERE swatch_id = ?1")
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for id in ids {
        let rows = stmt
            .query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| e.to_string())?;
        for row in rows {
            out.push(row.map_err(|e| e.to_string())?);
        }
    }
    Ok(out)
}

fn swatch_by_id(conn: &Connection, id: i64) -> Result<Option<Swatch>, String> {
    conn.query_row(
        "SELECT id, hex, name, picked_at, x, y FROM swatches WHERE id = ?1",
        [id],
        swatch_row,
    )
    .map(Some)
    .or_else(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => Ok(None),
        other => Err(other.to_string()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!(
            "coolpick-test-{}-{:?}-{name}.db",
            std::process::id(),
            std::thread::current().id()
        ));
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{suffix}", path.display()));
        }
        path
    }

    fn temp_library() -> Library {
        Library::open(&temp_path("plain").to_string_lossy()).expect("the test database opens")
    }

    #[test]
    fn a_group_a_swatch_left_does_not_come_back_after_a_restart() {
        let path = temp_path("revive");
        // A database as an earlier version left it: the swatch's one group in
        // swatches.group_id, and the join table without the row.
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE groups (
                     id         INTEGER PRIMARY KEY AUTOINCREMENT,
                     name       TEXT NOT NULL UNIQUE,
                     created_at INTEGER NOT NULL
                 );
                 CREATE TABLE swatches (
                     id        INTEGER PRIMARY KEY AUTOINCREMENT,
                     hex       TEXT NOT NULL,
                     name      TEXT,
                     group_id  INTEGER REFERENCES groups(id) ON DELETE SET NULL,
                     picked_at INTEGER NOT NULL,
                     x         INTEGER,
                     y         INTEGER
                 );
                 CREATE TABLE swatch_groups (
                     swatch_id INTEGER NOT NULL REFERENCES swatches(id) ON DELETE CASCADE,
                     group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
                     PRIMARY KEY (swatch_id, group_id)
                 );
                 CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 INSERT INTO groups (name, created_at) VALUES ('Old', 1);
                 INSERT INTO swatches (hex, group_id, picked_at) VALUES ('#AB12CD', 1, 2);",
            )
            .unwrap();
        }
        // Opening moves the one group into the join table.
        let lib = Library::open(&path.to_string_lossy()).unwrap();
        let migrated = &lib.history(None, None).unwrap()[0];
        let id = migrated.id;
        assert_eq!(migrated.group_ids, vec![1], "the old group survives the move");
        // The user leaves it.
        lib.remove_swatch_group(id, 1).unwrap();
        assert!(lib.history(Some(1), None).unwrap().is_empty());
        drop(lib);
        // And a restart must not put it back: the join table owns the groups
        // now, and the old column may no longer speak after its one move.
        let lib = Library::open(&path.to_string_lossy()).unwrap();
        assert!(
            lib.history(Some(1), None).unwrap().is_empty(),
            "the left group was restored on reopening"
        );
        assert!(lib.history(None, None).unwrap()[0].group_ids.is_empty());
    }

    #[test]
    fn history_keeps_every_pick() {
        let lib = temp_library();
        for i in 0..5 {
            lib.add_pick(&format!("#00000{i}"), None, None, 1000 + i)
                .unwrap();
        }
        let kept = lib.history(None, None).unwrap();
        assert_eq!(kept.len(), 5, "every pick is kept");
        assert_eq!(kept[0].hex, "#000004", "newest first");
        assert_eq!(kept[4].hex, "#000000", "the oldest is kept too");
    }

    #[test]
    fn aliases_and_groups() {
        let lib = temp_library();
        let pick = lib.add_pick("#4F46E5", Some(10), Some(20), 42).unwrap();
        assert_eq!(pick.name, None);
        lib.rename_swatch(pick.id, "Brand").unwrap();
        let products = lib.create_group("Products", 43).unwrap();
        let brands = lib.create_group("Brands", 44).unwrap();
        // A swatch may be in several groups.
        lib.set_swatch_group(pick.id, Some(products.id)).unwrap();
        lib.set_swatch_group(pick.id, Some(brands.id)).unwrap();
        // Setting the same group again changes nothing.
        lib.set_swatch_group(pick.id, Some(brands.id)).unwrap();

        let renamed = &lib.history(None, None).unwrap()[0];
        assert_eq!(renamed.name.as_deref(), Some("Brand"));
        let mut in_groups = renamed.group_ids.clone();
        in_groups.sort();
        assert_eq!(
            in_groups,
            vec![products.id.min(brands.id), products.id.max(brands.id)]
        );
        assert_eq!(lib.history(Some(brands.id), None).unwrap().len(), 1);
        assert_eq!(lib.history(None, Some("brand")).unwrap().len(), 1);

        // Deleting a group keeps the swatch, in its others.
        lib.delete_group(brands.id).unwrap();
        assert_eq!(
            lib.history(None, None).unwrap()[0].group_ids,
            vec![products.id]
        );
    }

    #[test]
    fn a_pick_of_the_same_color_is_kept_once_and_moved_to_the_top() {
        let lib = temp_library();
        let first = lib.add_pick("#FF0000", None, None, 1).unwrap();
        let _ = lib.add_pick("#00FF00", None, None, 2).unwrap();
        let _ = lib.add_pick("#0000FF", None, None, 3).unwrap();
        // The same color again: not a new record...
        let again = lib.add_pick("#FF0000", Some(7), Some(8), 4).unwrap();
        assert_eq!(again.id, first.id, "the same record, not a new one");
        let kept = lib.history(None, None).unwrap();
        assert_eq!(kept.len(), 3, "no duplicate record");
        // ...and its place is the top, with the pick's own place.
        assert_eq!(kept[0].id, first.id);
        assert_eq!(kept[0].x, Some(7));
        assert_eq!(kept[0].y, Some(8));
    }

    #[test]
    fn removing_from_one_group_keeps_the_swatch_and_its_others() {
        let lib = temp_library();
        let pick = lib.add_pick("#123456", None, None, 1).unwrap();
        let left = lib.create_group("Left", 2).unwrap();
        let right = lib.create_group("Right", 3).unwrap();
        lib.set_swatch_group(pick.id, Some(left.id)).unwrap();
        lib.set_swatch_group(pick.id, Some(right.id)).unwrap();

        // Leaving one group keeps the swatch, in its other group.
        lib.remove_swatch_group(pick.id, left.id).unwrap();
        let kept = lib.history(None, None).unwrap();
        assert_eq!(kept.len(), 1);
        assert_eq!(kept[0].group_ids, vec![right.id]);
        assert_eq!(lib.history(Some(right.id), None).unwrap().len(), 1);
        assert_eq!(lib.history(Some(left.id), None).unwrap().len(), 0);
    }

    #[test]
    fn groups_have_no_limit() {
        let lib = temp_library();
        for i in 0..150 {
            lib.create_group(&format!("G{i}"), i).unwrap();
        }
        assert_eq!(lib.groups().unwrap().len(), 150);
    }
}
