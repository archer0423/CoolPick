//! The app's Rust, an nshm of its own (`nsh.json` `"dependencies"`): what
//! `App.tsx` imports from `coolpick-native`. Their TypeScript declarations are
//! generated from these types into `.nsh/types/coolpick-native.d.ts`.
//!
//! Two halves: [`capture`] reads the screen's pixels for the picker, and
//! [`library`] keeps the swatches, groups and settings in SQLite.

mod capture;
mod fonts;
mod library;

use capture::Shot;
use library::{Group, Library, Settings, Swatch};
use nsh_core::prelude::*;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

/// What the nshm exports to TSX, imported from `coolpick-native`.
#[native_module("coolpick-native")]
fn native(registry: &mut Registry) {
    registry
        .module::<Screen>()
        .module::<Swatches>()
        .module::<Fonts>();
}

// The screen as it was when the picker opened, kept between calls.
static SHOT: Mutex<Option<Shot>> = Mutex::new(None);
// The database, opened once on first use.
static LIBRARY: OnceLock<Result<Library, String>> = OnceLock::new();

fn library() -> Result<&'static Library, String> {
    LIBRARY
        .get_or_init(|| {
            let dir = data_dir()?;
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            Library::open(&dir.join("coolpick.db").to_string_lossy())
        })
        .as_ref()
        .map_err(|e| e.clone())
}

/// Where the database lives: the directory the app was given, and never the
/// user's own when the app runs headless (`nsh test`), which keeps its data
/// in a directory of the process's own.
fn data_dir() -> Result<PathBuf, String> {
    if let Some(dir) = std::env::var_os("COOLPICK_DATA_DIR") {
        return Ok(PathBuf::from(dir));
    }
    // The runner's per-app directory: the packaged app's, and a test run's
    // when the host was given `--data-dir`.
    if let Some(dir) = nsh_core::data_dir() {
        return Ok(dir);
    }
    // A headless run has no desktop OS: it writes to a directory of the
    // process's own, so tests never touch what the user picked.
    if !try_os().is_some_and(|os| os.is_desktop()) {
        return Ok(std::env::temp_dir().join(format!("coolpick-headless-{}", std::process::id())));
    }
    dirs_data_dir()
        .map(|d| d.join("CoolPick"))
        .ok_or_else(|| "there is no data directory for the database".to_string())
}

/// The platform's per-user data directory.
fn dirs_data_dir() -> Option<PathBuf> {
    if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support"))
    } else {
        std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
    }
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Reading the screen for the picker.
#[module]
pub struct Screen;

#[module]
impl Screen {
    /// Captures every display into memory, once, before the picker's overlay
    /// shows: the overlay is never part of what the picker samples. Resolves
    /// with the number of displays captured.
    pub async fn open() -> Result<u32, String> {
        let shot = Shot::capture()?;
        let count = shot.displays().len() as u32;
        *SHOT.lock().map_err(|_| "the screen lock is poisoned".to_string())? = Some(shot);
        Ok(count)
    }

    /// The pixel at `(x, y)`, in the app's points, as `#RRGGBB` (upper case),
    /// or `null` off every display. Opening the picker first is the app's.
    pub fn color_at(x: i32, y: i32) -> Option<String> {
        let shot = SHOT.lock().ok()?;
        shot.as_ref()?.pixel(x, y).map(|p| p.hex())
    }

    /// `size` × `size` pixels around `(x, y)`, row by row, as `#RRGGBB`, black
    /// off every display: what the magnifier draws. `size` is odd.
    pub fn grid_at(x: i32, y: i32, size: u32) -> Vec<String> {
        let size = (size.max(1) | 1) as i32;
        let half = size / 2;
        let Ok(shot) = SHOT.lock() else {
            return Vec::new();
        };
        let Some(shot) = shot.as_ref() else {
            return Vec::new();
        };
        let mut cells = Vec::with_capacity((size * size) as usize);
        for dy in -half..=half {
            for dx in -half..=half {
                let hex = shot
                    .pixel(x + dx, y + dy)
                    .map(|p| p.hex())
                    .unwrap_or_else(|| "#000000".into());
                cells.push(hex);
            }
        }
        cells
    }

    /// Forgets the capture.
    pub fn close() {
        if let Ok(mut shot) = SHOT.lock() {
            *shot = None;
        }
    }
}

/// The swatch library: the history, its groups and the settings, in SQLite.
#[module]
pub struct Swatches;

#[module]
impl Swatches {
    /// Records a pick of `hex` at `(x, y)`. Resolves with the new record's id.
    pub fn add_pick(hex: String, x: Option<i32>, y: Option<i32>) -> Result<i64, String> {
        let hex = normalize_hex(&hex)?;
        library()?.add_pick(&hex, x, y, now()).map(|s| s.id)
    }

    /// The history, newest first: one group's with `group_id`, or the records
    /// whose hex or name contains `search`.
    pub fn history(group_id: Option<i64>, search: Option<String>) -> Result<Vec<Swatch>, String> {
        library()?.history(group_id, search.as_deref())
    }

    /// Renames a swatch: its alias. An empty name clears it.
    pub fn rename_swatch(id: i64, name: String) -> Result<(), String> {
        library()?.rename_swatch(id, &name)
    }

    /// Puts a swatch in a group, or takes it out of its group with `null`.
    pub fn set_swatch_group(id: i64, group_id: Option<i64>) -> Result<(), String> {
        library()?.set_swatch_group(id, group_id)
    }

    /// Takes a swatch out of one group, keeping the swatch and its other
    /// groups: what deleting in a group's own list does.
    pub fn remove_swatch_group(id: i64, group_id: i64) -> Result<(), String> {
        library()?.remove_swatch_group(id, group_id)
    }

    pub fn delete_swatch(id: i64) -> Result<(), String> {
        library()?.delete_swatch(id)
    }

    /// Deletes every record of the history. Groups stay.
    pub fn clear_history() -> Result<(), String> {
        library()?.clear_history()
    }

    /// The groups, by name, each with how many swatches it holds. There is no
    /// limit on how many there are.
    pub fn groups() -> Result<Vec<Group>, String> {
        library()?.groups()
    }

    pub fn create_group(name: String) -> Result<Group, String> {
        library()?.create_group(&name, now())
    }

    pub fn rename_group(id: i64, name: String) -> Result<(), String> {
        library()?.rename_group(id, &name)
    }

    /// Deletes a group: its swatches stay in the history, ungrouped.
    pub fn delete_group(id: i64) -> Result<(), String> {
        library()?.delete_group(id)
    }

    /// The settings, with the defaults for what was never saved.
    pub fn settings() -> Result<Settings, String> {
        library()?.settings()
    }

    /// Saves every setting.
    pub fn save_settings(settings: Settings) -> Result<(), String> {
        library()?.save_settings(&settings)
    }
}

/// The system's font families, for the settings' interface font.
#[module]
pub struct Fonts;

#[module]
impl Fonts {
    /// The families installed on the system, sorted, each once: what the
    /// settings' interface font chooses among.
    pub fn families() -> Vec<String> {
        fonts::families()
    }
}

/// `#RGB`, `#RRGGBB` or their digits alone, as `#RRGGBB` upper case.
fn normalize_hex(hex: &str) -> Result<String, String> {
    let digits: Vec<char> = hex.trim().trim_start_matches('#').chars().collect();
    let expanded: Vec<char> = match digits.len() {
        3 => digits.iter().flat_map(|c| [*c, *c]).collect(),
        6 => digits,
        _ => return Err(format!("{hex:?} is not a color: give #RGB or #RRGGBB")),
    };
    if !expanded.iter().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!("{hex:?} is not a color: give #RGB or #RRGGBB"));
    }
    Ok(format!("#{}", expanded.iter().collect::<String>().to_uppercase()))
}
