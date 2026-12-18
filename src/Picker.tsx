// The full-screen picker: the screen's pixels under the pointer, magnified in
// a grid, with the color's values and what is done with them.
//
// The screen is captured before the overlay shows, and the overlay samples
// only that picture. The pointer's place is its position in the overlay,
// moved to screen coordinates by the overlay's content origin.

import { Canvas, Clipboard, effect, keymap, signal, View } from "nsh";
import { currentWindow } from "nsh/desktop";
import { Screen, Swatches } from "coolpick-native";
import { groupFilter, UNNAMED } from "./library-state";
import {
	closePicker,
	libraryChanged,
	MAGNIFIER,
	savePick,
} from "./picker-state";
import { hsl, rgb } from "./theme";
import { Text } from "./app-text";

/** What the pointer is over, in screen coordinates. */
const point = signal({ x: 0, y: 0 });
/** The color under it, `#RRGGBB`. */
const color = signal("#000000");
/** The magnifier's cells, row by row. */
const cells = signal<string[]>([]);
/** The last thing done, for the confirmation line. */
const done = signal<string | null>(null);
/** Whether the mouse button is down over the overlay: the release of such a
 * drag picks the color, as a click does. */
const dragging = signal(false);
/** Whether the release of a drag already picked the color: the tap that
 * follows it does not pick again. */
const picked = signal(false);

/** Where the overlay's content starts on the screen. */
const origin = signal({ x: 0, y: 0 });

/** Reads the overlay's content origin from its window, once it is placed. */
function readOrigin(win: ReturnType<typeof currentWindow>) {
	const state = win.state();
	if (!state) return;
	const content = state.contentBounds;
	origin.set({ x: content.origin.x, y: content.origin.y });
}

/** Refreshes everything the pointer's new place changes. */
function follow(position: { x: number; y: number }) {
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
	done.set("Saved");
	setTimeout(() => closePicker(), 150);
}

/** Copies the color under the pointer, staying open. */
function copy() {
	const hex = color();
	Clipboard.writeText(hex).then(() => {
		done.set(`Copied ${hex}`);
		setTimeout(() => done.set(null), 900);
	});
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
			<Panel
				cells={cells()}
				hex={color()}
				at={point()}
				done={done()}
				onCopy={copy}
				onPick={pick}
				onCancel={() => closePicker()}
			/>
		</View>
	);
}

interface PanelProps {
	cells: string[];
	hex: string;
	at: { x: number; y: number };
	done: string | null;
	onCopy: () => void;
	onPick: () => void;
	onCancel: () => void;
}

/** The floating card beside the pointer: magnifier, values and keys. */
function Panel(props: PanelProps) {
	const cell = 14;
	const size = MAGNIFIER;
	const side = size * cell;
	const center = Math.floor(size / 2);
	return (
		<View
			style={{
				position: "absolute",
				right: 24,
				bottom: 24,
				width: 300,
				padding: 14,
				gap: 10,
				borderRadius: 14,
				backgroundColor: "rgba(17, 24, 39, 0.92)",
				boxShadow: "0 12px 32px rgba(0, 0, 0, 0.45)",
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
						cx.strokeStyle = "#ffffff";
						cx.lineWidth = 2;
						cx.strokeRect(
							center * cell + 1,
							center * cell + 1,
							cell - 2,
							cell - 2,
						);
						cx.strokeStyle = "#000000";
						cx.lineWidth = 1;
						cx.strokeRect(center * cell, center * cell, cell, cell);
					}}
				/>
			</View>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
				<View
					style={{
						width: 34,
						height: 34,
						borderRadius: 8,
						backgroundColor: rgb(props.hex),
					}}
				/>
				<View style={{ flex: 1 }}>
					<Text
						style={{ color: "#ffffff", fontSize: 18, fontFamily: "monospace" }}
					>
						{props.hex}
					</Text>
					<Text style={{ color: "rgba(255, 255, 255, 0.6)", fontSize: 12 }}>
						{`${rgb(props.hex)} · ${hsl(props.hex)}`}
					</Text>
				</View>
				<Text style={{ color: "rgba(255, 255, 255, 0.5)", fontSize: 12 }}>
					{`${props.at.x}, ${props.at.y}`}
				</Text>
			</View>
			<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
				<Hint testID="picker-pick" label="Click" what="pick" />
				<Hint testID="picker-copy" label="C" what="copy" />
				<Hint testID="picker-cancel" label="Esc" what="cancel" />
				<View style={{ flex: 1 }} />
				<Text testID="picker-done" style={{ color: "#86efac", fontSize: 12 }}>
					{props.done ?? ""}
				</Text>
			</View>
		</View>
	);
}

/** One key and what it does. */
function Hint(props: { label: string; what: string; testID?: string }) {
	return (
		<View
			testID={props.testID}
			style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
		>
			<View
				style={{
					paddingHorizontal: 5,
					paddingVertical: 2,
					borderRadius: 4,
					backgroundColor: "rgba(255, 255, 255, 0.12)",
				}}
			>
				<Text style={{ color: "rgba(255, 255, 255, 0.85)", fontSize: 12 }}>
					{props.label}
				</Text>
			</View>
			<Text style={{ color: "rgba(255, 255, 255, 0.55)", fontSize: 12 }}>
				{props.what}
			</Text>
		</View>
	);
}
