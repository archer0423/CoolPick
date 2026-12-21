// The app's look, shared by its screens: a calm neutral theme with a single
// accent, in the style NSH apps use (Tailwind classes with tokens). The
// colors are reactive: `tone()` reads NSH's `colorScheme()`, so every style
// built from it — and every component that reads one inside its render —
// changes the moment the app switches between the light and dark palettes.

import { colorScheme } from "nsh";

/** The accent, the app's one color besides the neutrals. The same in both. */
export const ACCENT = "#3AA782";

/** A neutral theme: the colors a screen paints with. */
export interface Palette {
	/** The window's own ground, behind the panels. */
	app: string;
	/** The left column's ground. */
	panel: string;
	/** A card, a field, a popup: a raised surface. */
	card: string;
	/** A field's outline. */
	fieldBorder: string;
	/** A quiet divider between rows. */
	border: string;
	/** A heading's text. */
	ink: string;
	/** Body text. */
	body: string;
	/** A secondary label. */
	muted: string;
	/** A tertiary one: a timestamp, a hint. */
	faint: string;
	/** Text over the accent. */
	onAccent: string;
	/** An unselected chip or tab's ground. */
	tabIdle: string;
	/** Text in an unselected chip or tab. */
	tabIdleInk: string;
	/** A chosen row or tab's ground. */
	selected: string;
	/** A quiet filled control's ground: the settings tab, the add button. */
	filled: string;
	/** An error. */
	danger: string;
	/** A required field's mark. */
	required: string;
	/** The dim behind a dialog. */
	scrim: string;
	/** A toast's ground and text: it turns over with the theme. */
	toastBg: string;
	toastInk: string;
	/** The picker's coordinate bar: a neutral strip over the screen. */
	pickerStrip: string;
	pickerStripInk: string;
	/** The picker's floating card: a dim panel over any screen content. */
	pickerCard: string;
}

const LIGHT: Palette = {
	app: "#f5f5f4",
	panel: "#fafaf9",
	card: "#ffffff",
	fieldBorder: "#e5e5e5",
	border: "#e7e5e4",
	ink: "#1c1917",
	body: "#292524",
	muted: "#78716c",
	faint: "#a8a29e",
	onAccent: "#f8fafc",
	tabIdle: "#f5f5f4",
	tabIdleInk: "#292524",
	selected: "#e7e5e4",
	filled: "#e7e5e4",
	danger: "#b91c1c",
	required: "#ff3f0e",
	scrim: "rgba(0, 0, 0, 0.25)",
	toastBg: "#1c1917",
	toastInk: "#fafaf9",
	pickerStrip: "#ffffff",
	pickerStripInk: "#111827",
	pickerCard: "rgba(17, 24, 39, 0.92)",
};

/** The dark look, built on the slate base #272E33: the card sits at the base,
 * the window ground steps below it, the lines and chips above, the texts cool
 * from near-white down — the same hierarchy the warm neutrals had, in hue. */
const DARK: Palette = {
	app: "#181C20",
	panel: "#1F252A",
	card: "#272E33",
	fieldBorder: "#3F4951",
	border: "#363F46",
	ink: "#F4F6F7",
	body: "#DCE1E4",
	muted: "#A2ABB1",
	faint: "#737C83",
	onAccent: "#f8fafc",
	tabIdle: "#2D353B",
	tabIdleInk: "#DCE1E4",
	selected: "#3F4951",
	filled: "#3F4951",
	danger: "#f87171",
	required: "#ff6a4d",
	scrim: "rgba(0, 0, 0, 0.6)",
	toastBg: "#F4F6F7",
	toastInk: "#1C2226",
	pickerStrip: "#1C2226",
	pickerStripInk: "#F4F6F7",
	pickerCard: "rgba(24, 28, 32, 0.94)",
};

/** The palette of the appearance shown. Reads colorScheme() inside the render
 * that asks for it, so a change of the theme repaints the whole screen. */
export function tone(): Palette {
	return colorScheme() === "dark" ? DARK : LIGHT;
}

/** A text field's style, for the views that take one. Its colors read the
 * theme through getters, so a screen that spreads it follows the palette. */
export const FIELD_STYLE = {
	height: 36,
	borderRadius: 8,
	borderWidth: 1,
	get borderColor() {
		return tone().fieldBorder;
	},
	get backgroundColor() {
		return tone().card;
	},
	paddingHorizontal: 12,
	fontSize: 14,
	get color() {
		return tone().body;
	},
};

/** A button's style, the accent one. The literal fields are `as const` so the
 * object still fits a ViewStyle when spread; the color fields read the theme. */
export const PRIMARY_STYLE = {
	height: 36,
	flexDirection: "row" as const,
	alignItems: "center" as const,
	justifyContent: "center" as const,
	gap: 6,
	paddingHorizontal: 14,
	borderRadius: 8,
	backgroundColor: ACCENT,
};

/** A plain button's style: a card, outlined. */
export const BUTTON_STYLE = {
	...PRIMARY_STYLE,
	borderWidth: 1,
	get borderColor() {
		return tone().fieldBorder;
	},
	get backgroundColor() {
		return tone().card;
	},
};

/** The formats a color is copied in. */
export type ColorFormat = "hex" | "rgb" | "hsl" | "hsv" | "cmyk";

/** Their names, in the order the picker and the settings show them. */
export const FORMATS: { value: ColorFormat; title: string }[] = [
	{ value: "hex", title: "HEX" },
	{ value: "rgb", title: "RGB" },
	{ value: "hsl", title: "HSL" },
	{ value: "hsv", title: "HSV" },
	{ value: "cmyk", title: "CMYK" },
];

/** `hex` as `hsv(h, s%, v%)`. */
export function hsv(hex: string): string {
	const [r, g, b] = channels(hex).map((c) => c / 255);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const d = max - min;
	const v = max;
	const s = max === 0 ? 0 : d / max;
	let h = 0;
	if (d !== 0) {
		if (max === r) h = ((g - b) / d) % 6;
		else if (max === g) h = (b - r) / d + 2;
		else h = (r - g) / d + 4;
		h *= 60;
		if (h < 0) h += 360;
	}
	return `hsv(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(v * 100)}%)`;
}

/** `hex` as `cmyk(c%, m%, y%, k%)`. */
export function cmyk(hex: string): string {
	const [r, g, b] = channels(hex).map((c) => c / 255);
	const k = 1 - Math.max(r, g, b);
	const share = (c: number) => (k === 1 ? 0 : (1 - c - k) / (1 - k));
	const pct = (n: number) => Math.round(n * 100);
	return `cmyk(${pct(share(r))}%, ${pct(share(g))}%, ${pct(share(b))}%, ${pct(k)}%)`;
}

/** `hex` written in `format`: what copying a color puts on the clipboard. */
export function formatColor(hex: string, format: ColorFormat): string {
	switch (format) {
		case "rgb":
			return rgb(hex);
		case "hsl":
			return hsl(hex);
		case "hsv":
			return hsv(hex);
		case "cmyk":
			return cmyk(hex);
		default:
			return hex;
	}
}

/** `hex` with its channels. */
export function channels(hex: string): [number, number, number] {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `#RRGGBB` from a color written any way the app shows one: `#RGB`,
 * `#RRGGBB`, `rgb(r, g, b)`, `hsl(h, s%, l%)`, `hsv(h, s%, v%)` or
 * `cmyk(c%, m%, y%, k%)`. `null` when it is not one. */
export function parseColor(text: string): string | null {
	const value = text.trim().toLowerCase();
	const hex = (r: number, g: number, b: number) => {
		const channel = (c: number) =>
			Math.round(Math.min(255, Math.max(0, c)))
				.toString(16)
				.padStart(2, "0");
		return `#${channel(r)}${channel(g)}${channel(b)}`.toUpperCase();
	};
	const digits = value.replace(/^#/, "");
	if (/^[0-9a-f]{3}$/.test(digits)) {
		const [r, g, b] = [...digits].map((c) => parseInt(c + c, 16));
		return hex(r, g, b);
	}
	if (/^[0-9a-f]{6}$/.test(digits)) {
		return `#${digits.toUpperCase()}`;
	}
	const numbers = (name: string): (number | null)[] | null => {
		const match = value.match(new RegExp(`^${name}\\(([^)]*)\\)$`));
		if (!match) return null;
		return match[1]
			.split(/[,\s/]+/)
			.filter(Boolean)
			.map((part) => {
				const n = parseFloat(part);
				return Number.isFinite(n) ? n : null;
			});
	};
	const [r, g, b] = numbers("rgb") ?? [];
	if ([r, g, b].every((n) => n !== null && n !== undefined)) {
		return hex(r!, g!, b!);
	}
	const hslParts = numbers("hsl");
	if (hslParts && hslParts.length >= 3) {
		const [h, s, l] = hslParts as [number, number, number];
		const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
		const channel = (n: number) => {
			const k = (n + h / 30) % 12;
			return (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
		};
		return hex(channel(0), channel(8), channel(4));
	}
	const hsvParts = numbers("hsv");
	if (hsvParts && hsvParts.length >= 3) {
		const [h, s, v] = hsvParts as [number, number, number];
		const c = (v / 100) * (s / 100);
		const hh = (((h % 360) + 360) % 360) / 60;
		const x = c * (1 - Math.abs((hh % 2) - 1));
		const [r1, g1, b1] =
			hh < 1
				? [c, x, 0]
				: hh < 2
					? [x, c, 0]
					: hh < 3
						? [0, c, x]
						: hh < 4
							? [0, x, c]
							: hh < 5
								? [x, 0, c]
								: [c, 0, x];
		const m = v / 100 - c;
		return hex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
	}
	const cmykParts = numbers("cmyk");
	if (cmykParts && cmykParts.length >= 4) {
		const [c, m, y, k] = cmykParts.map((n) => (n ?? 0) / 100) as [
			number,
			number,
			number,
			number,
		];
		return hex(
			255 * (1 - c) * (1 - k),
			255 * (1 - m) * (1 - k),
			255 * (1 - y) * (1 - k),
		);
	}
	return null;
}

/** `hex` in `format` as a color the app can read back with `parseColor`:
 * what a field of that format takes. */
export function exampleOf(format: ColorFormat): string {
	return formatColor("#4F46E5", format);
}

/** `hex` as `rgb(r, g, b)`. */
export function rgb(hex: string): string {
	const [r, g, b] = channels(hex);
	return `rgb(${r}, ${g}, ${b})`;
}

/** `hex` as `hsl(h, s%, l%)`. */
export function hsl(hex: string): string {
	const [r, g, b] = channels(hex).map((c) => c / 255);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	const d = max - min;
	if (d === 0) return `hsl(0, 0%, ${Math.round(l * 100)}%)`;
	const s = d / (1 - Math.abs(2 * l - 1));
	let h: number;
	if (max === r) h = ((g - b) / d) % 6;
	else if (max === g) h = (b - r) / d + 2;
	else h = (r - g) / d + 4;
	h = Math.round(h * 60);
	if (h < 0) h += 360;
	return `hsl(${h}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

/** Whether text on `hex` should be dark: compares with white and with black. */
export function readableOn(hex: string): string {
	const [r, g, b] = channels(hex);
	const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	return luminance > 0.6 ? "#111827" : "#ffffff";
}

/** `at` (milliseconds) as `2026-12-16 09:40`. */
export function when(at: number): string {
	const d = new Date(at);
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
