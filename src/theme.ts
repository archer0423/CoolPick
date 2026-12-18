// The app's look, shared by its screens: a calm neutral light theme with a
// single accent, in the style NSH apps use (Tailwind classes with tokens).

/** The accent, the app's one color besides the neutrals. */
export const ACCENT = "#3AA782";

export const LIGHT = "#F8FAFC";

export const DARK = "#171717";

export const TABBED = "#F5F5F4";

/** A card's classes: white, rounded, softly raised. */
export const CARD = "rounded-xl bg-white shadow-sm";

/** A small, quiet label's classes. */
export const MUTED = "text-xs text-neutral-500";

/** A text field's classes. */
export const FIELD =
	"h-9 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900";

/** A text field's style, for the views that take one: the same look as FIELD. */
export const FIELD_STYLE = {
	height: 36,
	borderRadius: 8,
	borderWidth: 1,
	borderColor: "#e5e5e5",
	backgroundColor: "#ffffff",
	paddingHorizontal: 12,
	fontSize: 14,
	color: DARK,
} as const;

/** A button's classes, neutral. */
export const BUTTON =
	"h-9 items-center justify-center rounded-lg border border-neutral-200 bg-white px-3 active:bg-neutral-100";

/** A button's classes, the accent one. */
export const PRIMARY_STYLE = {
	height: 36,
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "center",
	gap: 6,
	paddingHorizontal: 14,
	borderRadius: 8,
	backgroundColor: ACCENT,
} as const;

/** A plain button's style: white, outlined. */
export const BUTTON_STYLE = {
	...PRIMARY_STYLE,
	borderWidth: 1,
	borderColor: "#e5e5e5",
	backgroundColor: "#ffffff",
} as const;

/** A button's classes, the accent one. */
export const PRIMARY =
	"h-9 items-center justify-center rounded-lg px-3 active:opacity-80";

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
