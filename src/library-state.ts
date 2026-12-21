// The library as the screens share it: the history, the groups and the
// settings, read from SQLite by the Rust crate (coolpick-native) and kept in
// signals so every screen follows them.

import { keymap, signal } from "nsh";
import { Application, GlobalShortcut } from "nsh/desktop";
import type { Group, Settings, Swatch } from "coolpick-native";
import { Swatches } from "coolpick-native";
import { openPicker, showMainWindow } from "./picker-state";

export const history = signal<Swatch[]>([]);
export const groups = signal<Group[]>([]);
export const settings = signal<Settings>({
  pickerShortcut: "alt+c",
  windowShortcut: "",
  tray: true,
  launchAtLogin: false,
  colorFormat: "hex",
  fontFamily: null,
  language: "auto",
  theme: "system",
});
/** The interface font's family, `null` for the system default: what the
 * shared Text applies, so every screen follows the setting. */
export const fontFamily = signal<string | null>(null);
/** Whether the system opens the app when the user logs in, as the system has
 * it: `null` while it is not known yet. The system's own setting stands, so
 * the screen reads it rather than trusting the stored one. */
export const launchAtLogin = signal<boolean | null>(null);

/** Reads what the system says about opening the app at login. The system
 * may refuse to answer (a development build cannot register itself), which
 * leaves the state unknown rather than "off". */
export async function readLaunchAtLogin(): Promise<boolean> {
	try {
		const value = await Application.launchAtLogin();
		launchAtLogin.set(value);
		return value;
	} catch {
		launchAtLogin.set(null);
		return false;
	}
}
/** The group the swatches are filtered by, `null` for all of them. */
export const groupFilter = signal<number | null>(null);
/** What the search field holds. */
export const search = signal("");
/** The last error, shown by the screens that act. */
export const notice = signal<string | null>(null);
/** The whole library, whatever the list's filter shows: what "All" counts. */
export const historyAll = signal(0);
/** The whole library's swatches, in the order they are kept: what "Ungrouped"
 * counts from, and what the group chips are read against. */
export const library = signal<Swatch[]>([]);
/** A passing message, shown at the window's bottom right. */
export const toast = signal<string | null>(null);

/** Shows `message` at the bottom right for `ms`, then takes it away. */
export function showToast(message: string, ms = 5000) {
  toast.set(message);
  setTimeout(() => {
    // Another message may have taken its place since.
    if (toast() === message) toast.set(null);
  }, ms);
}

/** The id the "Unnamed" group is shown under: swatches in no group. */
export const UNNAMED = -1;

/** The keystroke the picker opens with, as registered: the app root follows it
 * and the system is re-bound when it changes. */
export const pickerShortcut = signal("alt+c");

/** The keystroke that shows the main window, as registered: `""` when it is
 * off. The app root follows it and the system is re-bound when it changes. */
export const windowShortcut = signal("");

/** Registers `keystroke` for the picker, now: resolves `true` when the system
 * took it, `false` when another app holds it (or off the desktops). The saved
 * setting is the app root's to change, from `pickerShortcut`. */
export function registerShortcut(keystroke: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      GlobalShortcut.unregisterAll();
      GlobalShortcut.register(keystroke, openPicker).then((taken) => {
        if (taken) pickerShortcut.set(keystroke);
        resolve(taken);
      });
    } catch {
      resolve(false);
    }
  });
}

/** Registers `keystroke` to show the main window, now: `""` unbinds it.
 * Resolves `true` when the system took it (or the off was made), `false` when
 * another app holds it (or off the desktops). The app root's effect re-binds
 * both shortcuts when `windowShortcut` changes, with the same callback, so
 * the two registrations always agree. */
export function registerWindowShortcut(keystroke: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (keystroke) {
        GlobalShortcut.register(keystroke, showMainWindow).then((taken) => {
          if (taken) windowShortcut.set(keystroke);
          resolve(taken);
        });
      } else {
        windowShortcut.set("");
        resolve(true);
      }
    } catch {
      resolve(false);
    }
  });
}

/** The keystroke `k` if it is one, the default `alt+c` if it is not: what
 * the app uses and shows, whatever was saved. */
export function validShortcut(k: string): string {
  try {
    keymap.label(k);
    return k;
  } catch {
    return "alt+c";
  }
}

/** `k` if it is a keystroke, `""` when it is the window shortcut's "off":
 * an empty one is a valid window shortcut, a non-empty one must be a
 * keystroke. */
export function validWindowShortcut(k: string): string {
  if (k === "") return "";
  try {
    keymap.label(k);
    return k;
  } catch {
    return "";
  }
}

/** Reads everything the library holds into the signals. */
export function reload() {
  try {
    const wanted = search().trim() || null;
    // The library's whole list, whatever the list shows: what Ungrouped and
    // the group chips are read against.
    library.set(Swatches.history(null, null));
    // "All" counts every swatch in the library, not just the ones the list
  // happens to show after its filter.
    historyAll.set(Swatches.history(null, null).length);
    history.set(
        groupFilter() === UNNAMED
          ? // The swatches in no group: read them all, then keep the ungrouped.
            Swatches.history(null, wanted).filter((s) => s.groupIds.length === 0)
          : Swatches.history(groupFilter(), wanted),
      );
    groups.set(Swatches.groups());
    const saved = Swatches.settings();
    settings.set(saved);
    // The interface font as the database kept it, what the shared Text
    // applies on every screen.
    fontFamily.set(saved.fontFamily ?? null);
    // The first read of the library is the app's launch: the registered
    // shortcuts are still at the launch's defaults, and what the database
    // kept is what the next binding must take. Later reloads answer the
    // library's changes, with the shortcuts already in step.
    if (!shortcutsSynced) {
      shortcutsSynced = true;
      const windowKeystroke = saved.windowShortcut ?? "";
      if (pickerShortcut() !== saved.pickerShortcut)
        pickerShortcut.set(saved.pickerShortcut);
      if (windowShortcut() !== windowKeystroke) windowShortcut.set(windowKeystroke);
    }
  } catch (error) {
    notice.set(`${error}`);
  }
}

/** Whether the launch's read of the library has synced the registered
 * shortcuts to what the database kept: the first `reload` is the launch's. */
let shortcutsSynced = false;

/** Runs an action, reloads on success and reports its error on failure. */
export function act(action: () => void) {
  try {
    action();
    notice.set(null);
    reload();
  } catch (error) {
    notice.set(`${error}`);
  }
}

/** Deletes a swatch, or takes it out of the group the list is filtered by:
 * deleting in a group's own list only leaves the group. */
export function removeSwatch(id: number) {
  const filter = groupFilter();
  if (filter !== null && filter !== UNNAMED) {
    Swatches.removeSwatchGroup(id, filter);
  } else {
    Swatches.deleteSwatch(id);
  }
}
