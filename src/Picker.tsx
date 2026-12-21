// The full-screen picker: the screen's pixels under the pointer, magnified in
// a grid, with the color's hex value and where the pointer is.
//
// The screen is captured before the overlay shows, and the overlay samples
// only that picture. The pointer's place is its position in the overlay,
// moved to screen coordinates by the overlay's content origin.

import { Canvas, Clipboard, effect, keymap, signal, View, type ViewStyle } from "nsh";
import { currentWindow } from "nsh/desktop";
import { Screen, Swatches } from "coolpick-native";
import { groupFilter, UNNAMED } from "./library-state";
import {
	closePicker,
	libraryChanged,
	MAGNIFIER,
	savePick,
} from "./picker-state";
import { Text } from "./app-text";
import { readableOn, tone } from "./theme";
import { placePanel } from "./panel-placement";

/** What the pointer is over, in screen coordinates. */
const point = signal({ x: 0, y: 0 });
/** The color under it, `#RRGGBB`. */
const color = signal("#000000");
/** The magnifier's cells, row by row. */
const cells = signal<string[]>([]);
/** Whether the mouse button is down over the overlay: the release of such a
 * drag picks the color, as a click does. */
const dragging = signal(false);
/** Whether the release of a drag already picked the color: the tap that
 * follows it does not pick again. */
const picked = signal(false);

/** Where the overlay's content starts on the screen. */
const origin = signal({ x: 0, y: 0 });

/** Where the pointer is inside the overlay, which the panel follows: `null`
 * until the mouse first moves there. */
const pointer = signal<{ x: number; y: number } | null>(null);

/** The overlay's own size, which the panel is placed in. */
const overlaySize = signal({ width: 0, height: 0 });

/** The panel's measured size: it flips sides before it passes an edge. */
const panelSize = signal({ width: 0, height: 0 });

/** One magnifier cell's side, in points. */
const CELL = 14;

/** The magnifier's side: its cells across, and the card's width, so the
 * magnifier fills it edge to edge. */
const SIDE = MAGNIFIER * CELL;

/** Reads the overlay's content origin from its window, once it is placed. */
function readOrigin(win: ReturnType<typeof currentWindow>) {
	const state = win.state();
	if (!state) return;
	const content = state.contentBounds;
	origin.set({ x: content.origin.x, y: content.origin.y });
}

/** Refreshes everything the pointer's new place changes. */
function follow(position: { x: number; y: number }) {
	pointer.set({ x: Math.round(position.x), y: Math.round(position.y) });
	const x = Math.round(position.x + origin().x);
	const y = Math.round(position.y + origin().y);
	point.set({ x, y });
	color.set(Screen.colorAt(x, y) ?? "#000000");
	cells.set(Screen.gridAt(x, y, MAGNIFIER));
}

/** Saves the color under the pointer, into the group the list is showing when
 * it is one, then closes. */
function pick() {
	const { x, y } = point();
	const id = savePick(color(), x, y);
	// A pick made while a group is shown joins it: that is what the user is
	// looking at.
	const group = groupFilter();
	if (id !== null && group !== null && group !== UNNAMED) {
		try {
			Swatches.setSwatchGroup(id, group);
		} catch (error) {
			console.warn(`the pick did not join the group: ${error}`);
		}
		libraryChanged();
	}
	setTimeout(() => closePicker(), 150);
}

/** Keeps the color under the pointer in the library and copies it to the
 * clipboard, without closing: the overlay stays open for more picks, where
 * `pick()` is the one-shot pick that closes it. */
function copy() {
	Clipboard.writeText(color()).catch((error) =>
		console.warn(`the color was not copied: ${error}`),
	);

	const { x, y } = point();
	const id = savePick(color(), x, y);
	// A pick made while a group is shown joins it: that is what the user is
	// looking at.
	const group = groupFilter();
	if (id !== null && group !== null && group !== UNNAMED) {
		try {
			Swatches.setSwatchGroup(id, group);
		} catch (error) {
			console.warn(`the pick did not join the group: ${error}`);
		}
		libraryChanged();
	}
}

export function Picker() {
	// Captured before the overlay draws: the picture never holds the overlay.
	// Closing the picker gives it back.
	Screen.open().catch((error) =>
		console.warn(`the screen was not read: ${error}`),
	);

	// Escape gives the pick up. It is bound in the overlay's own tree, so
	// the key is heard in the window that has it: a binding in the app's
	// root is heard in every window, but the keys a focused view takes
	// (the ones the view captures) do not reach it.
	effect(() => {
		const unbind = keymap.bind("escape", () => closePicker());
		return unbind;
	});

	// The window is only readable while rendering, so it is kept here for the
	// pointer's handlers.
	const win = currentWindow();

	return (
		<View
			testID="picker"
			// The view takes the keyboard, so the keys the overlay listens for
			// (Escape, Return, Ctrl+C) reach it: a key that a window has but
			// no view holds goes nowhere.
			focusable
			ref={(node) => node?.focus()}
			style={{ flex: 1 }}
			// Its size places the panel: the overlay fills the screen.
			onLayout={(e) => {
				const { width, height } = e.bounds.size;
				if (overlaySize().width !== width || overlaySize().height !== height) {
					overlaySize.set({ width, height });
				}
			}}
			// Takes the keys, so Escape and Return reach the app, not the system.
			captureKeys={["escape", "return", "c"]}
			onKeyDown={(e) => {
				// The key's name is spelled as the platform spells it.
				if (e.key.toLowerCase() === "escape") closePicker();
				else if (e.key.toLowerCase() === "enter") pick();
				else if (e.key.toLowerCase() === "c") copy();
			}}
			onMouseMove={(e) => {
				if (origin().x === 0 && origin().y === 0) readOrigin(win);
				follow(e.pagePosition);
				// The button is down over the overlay: the release of such a
				// drag picks the color.
				if (e.pressedButton === "left") dragging.set(true);
			}}
			onMouseUp={(e) => {
				if (e.button !== "left") return;
				// The release picks the color only when the button was down
				// over the overlay: the click that opened it ends over the
				// overlay too, and that release is not a pick.
				const wasDragging = dragging();
				dragging.set(false);
				if (!wasDragging) return;
				follow(e.pagePosition);
				picked.set(true);
				// The tap that follows the release does not pick again.
				setTimeout(() => picked.set(false), 120);
				pick();
			}}
			onContextMenu={() => {
				// The right button gives the pick up, as Escape does: the
				// pick is not saved and the overlay closes.
				closePicker();
			}}
			onPress={(e) => {
				// A press on the overlay picks the color under the pointer, as a
				// click does.
				if (e.clickCount !== 1) return;
				// The release of a drag already picked the color.
				if (picked()) return;
				follow(e.pagePosition);
				pick();
			}}
		>
			<View style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.18)" }} />
			<Panel cells={cells()} hex={color()} at={point()} />
		</View>
	);
}

interface PanelProps {
	cells: string[];
	hex: string;
	at: { x: number; y: number };
}

/** The floating card's style: at the pointer's bottom right once it is seen,
 * inside the overlay, and at the window's corner before. Read as a signal read
 * in the style's binding, so the card moves as the pointer does. */
function panelStyle(): ViewStyle {
	const at = pointer();
	const place = at ? placePanel(at, overlaySize(), panelSize()) : null;
	return {
		position: "absolute",
		...(place ? { left: place.x, top: place.y } : { right: 24, bottom: 24 }),
		width: SIDE,
		borderRadius: 12,
		// The color strip's corners follow the card's.
		overflow: "hidden",
		backgroundColor: tone().pickerCard,
		boxShadow: "0 12px 32px rgba(0, 0, 0, 0.45)",
		// The card follows the pointer: a press under it still picks.
		pointerEvents: "none",
	};
}

/** The floating card beside the pointer: the magnifier, the color's hex value
 * and where the pointer is. */
function Panel(props: PanelProps) {
	const cell = CELL;
	const size = MAGNIFIER;
	const side = SIDE;
	const center = Math.floor(size / 2);
	return (
		<View
			testID="picker-panel"
			style={panelStyle()}
			onLayout={(e) => {
				const { width, height } = e.bounds.size;
				if (panelSize().width !== width || panelSize().height !== height) {
					panelSize.set({ width, height });
				}
			}}
		>
			<View style={{ alignItems: "center" }}>
				<Canvas
					style={{ width: side, height: side, borderRadius: 6 }}
					draw={(cx) => {
						cx.clearRect(0, 0, side, side);
						props.cells.forEach((hex, i) => {
							const col = i % size;
							const row = Math.floor(i / size);
							cx.fillStyle = hex;
							cx.fillRect(col * cell, row * cell, cell, cell);
						});
						// Faint grid lines, and the pointed pixel's white frame.
						cx.strokeStyle = "rgba(0, 0, 0, 0.10)";
						cx.lineWidth = 1;
						for (let i = 1; i < size; i++) {
							cx.beginPath();
							cx.moveTo(i * cell, 0);
							cx.lineTo(i * cell, side);
							cx.moveTo(0, i * cell);
							cx.lineTo(side, i * cell);
							cx.stroke();
						}
						// The pointed pixel's frame, one crisp hairline: black on
						// light colors, white on dark ones, half a point in so
						// it does not straddle two pixels.
						cx.strokeStyle = readableOn(props.hex);
						cx.lineWidth = 1;
						cx.strokeRect(
							center * cell + 0.5,
							center * cell + 0.5,
							cell - 1,
							cell - 1,
						);
					}}
				/>
			</View>
			{/* Where the pointer is, on a strip of the theme's own: light in
			    the light look, near black in the dark one. */}
			<View
				testID="picker-position"
				style={{
					alignItems: "center",
					paddingVertical: 5,
					backgroundColor: tone().pickerStrip,
				}}
			>
				<Text
					style={{
						color: tone().pickerStripInk,
						fontSize: 13,
						fontFamily: "monospace",
					}}
				>
					{`X: ${props.at.x} Y: ${props.at.y}`}
				</Text>
			</View>
			{/* The color itself, its hex value written on it. */}
			<View
				testID="picker-hex"
				style={{
					alignItems: "center",
					paddingVertical: 7,
					backgroundColor: props.hex,
				}}
			>
				<Text
					style={{
						color: readableOn(props.hex),
						fontSize: 16,
						fontFamily: "monospace",
					}}
				>
					{props.hex}
				</Text>
			</View>
		</View>
	);
}
