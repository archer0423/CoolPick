// The picker's state, shared by the app root and the overlay window it opens:
// the overlay is a window of its own, with its own component tree, so the
// state travels through signals rather than props.

import { Clipboard, signal } from "nsh";
import { Screen, Swatches } from "coolpick-native";
import { Window } from "nsh/desktop";

/** The picker's overlay window. */
export const OVERLAY = "picker";

/** Whether the overlay is open: the app root declares the window with it. */
export const picking = signal(false);

/** The last color picked, as `#RRGGBB`, for the app to show. */
export const lastPick = signal<string | null>(null);

/** How many cells each side the magnifier shows (odd). */
export const MAGNIFIER = 11;

let listeners: (() => void)[] = [];

/** Called whenever the swatch library changes, so screens reload it. */
export function onLibraryChange(listener: () => void): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

/** Tells every screen the library changed. */
export function libraryChanged() {
  for (const listener of listeners) listener();
}

/** Saves a pick: the history record, the clipboard, then the screens. Returns
 * the new record's id, or `null` when it could not be saved. */
export function savePick(hex: string, x?: number, y?: number): number | null {
  lastPick.set(hex);
  // The color is copied at once: a pick is usually pasted right after.
  Clipboard.writeText(hex).catch((error) => console.warn(`the color was not copied: ${error}`));
  let id: number | null = null;
  try {
    id = Swatches.addPick(hex, x ?? null, y ?? null);
  } catch (error) {
    console.warn(`the pick was not saved: ${error}`);
  }
  libraryChanged();
  return id;
}

/** Opens the overlay, unless it is open already: the screen is captured
 * first, so the overlay is never part of what the picker samples. */
export function openPicker() {
  if (picking()) return;
  Screen.open()
    .then(() => {
      picking.set(true);
      Window.get(OVERLAY)?.focus();
    })
    .catch((error: unknown) => console.warn(`the screen was not read: ${error}`));
}

/** Closes the overlay and gives the screen's picture back. */
export function closePicker() {
  picking.set(false);
  Screen.close();
}

/** Whether the main window is open: the app root declares the window with it,
 * so the tray and the window's shortcut can open it again after it was closed. */
export const mainOpen = signal(true);

/** Shows the main window, opening it again if it was closed: what the tray's
 * "Show CoolPick" and the window's shortcut do. */
export function showMainWindow() {
  const win = Window.get("main");
  if (!win) {
    mainOpen.set(true);
  } else {
    win.show();
    win.focus();
  }
}
