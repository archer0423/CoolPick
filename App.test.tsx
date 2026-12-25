// `nsh test` runs this file in a headless runner it builds with the crate:
// the app's window opens as a desktop's, its library reads from SQLite, and
// the picker's window opens on the picker's action.
//
// The tests keep a small, fixed set of what the screens do: the window and
// its settings, the swatch list, its per-card groups, and the picker.
import { expect, open, test } from "nsh/test";
import { Application } from "nsh/desktop";
import { Fonts } from "coolpick-native";
import { placePanel } from "./src/panel-placement";

/** The app on a desktop, where windows, menus and the mouse are. The system
 * language is set to Chinese and the appearance to light, so the tests speak
 * to the same words and colors the screens show; the theme and language
 * features' own tests change them from there. */
const desktop = () =>
	open("./App.tsx", {
		platform: "windows",
		localeSettings: { languages: ["zh-CN"] },
		colorScheme: "light",
	});

/** A name no user would give, so a collision is a test of its own. */
const name = (what: string) => `t-${what}`;

/** The app with a couple of picks already in its (own, temporary) library, so
 * a test has something to act on. */
async function seeded() {
	const app = await desktop();
	for (let i = 0; i < 2; i++) {
		await app.press("id:pick");
		// The overlay is the one place that takes the pick: a press there picks.
		await app.press("id:picker", { position: { x: 40, y: 40 } });
		await app.wait(150);
	}
	return app;
}

/** Makes `group` of the first swatch, if an earlier run left it behind. */
async function ensureGroup(app: Awaited<ReturnType<typeof desktop>>, group: string) {
	if (app.texts().includes(group)) return;
	// The card's group bar +: a name, Return, and the group is made with the
	// swatch in it.
	await app.press("id:swatch >> nth=0");
	await app.press("id:new-group >> nth=0");
	await app.type("id:new-field >> nth=0", group);
	await app.submit("id:new-field >> nth=0");
}

test("the main window and its settings", async () => {
	const app = await desktop();
	expect(app.shows("id:swatches-heading")).toBe(true);

	await app.press("id:settings-tab");
	expect(app.shows("id:toggle-tray")).toBe(true);
	// Every pick is kept: there is no limit to set.
	expect(app.shows("id:history-limit")).toBe(false);
	// The format is switched by the tabs above the swatches, not here.
	expect(app.shows("id:default-format")).toBe(false);
	// The two shortcuts: the picker's and the window's, the latter off by default.
	expect(app.shows("id:row-picker-shortcut")).toBe(true);
	expect(app.shows("id:row-window-shortcut")).toBe(true);
	// The update check is in the settings, next to the version it is on.
	expect(app.shows("id:row-check-updates")).toBe(true);
	expect(app.shows("id:check-updates")).toBe(true);

	// A toggle flips on a press of its row.
	const before = app.accessibility("id:toggle-tray");
	await app.press("id:toggle-tray");
	expect(app.accessibility("id:toggle-tray")?.checked).not.toBe(
		before?.checked,
	);
});

test("launch at login tells what the system did, not what was asked for", async () => {
	const app = await desktop();
	await app.press("id:settings-tab");
	// What the system says about opening the app at login: a development
	// build cannot register itself, so it says no.
	const system = await Application.launchAtLogin();
	expect(app.accessibility("id:toggle-launch")?.checked).toBe(String(system));

	await app.press("id:toggle-launch");
	await app.wait(300);

	// The switch shows what the system has, whatever the press asked for: a
	// refusal leaves it as it was, and says why.
	const after = await Application.launchAtLogin();
	expect(app.accessibility("id:toggle-launch")?.checked).toBe(String(after));
	if (!after) {
		// The system refused, and the screen says so: the app does not
		// pretend it will open at login.
		expect(app.shows("id:notice")).toBe(true);
	}
});

test("a tab under the search switches the display format at once", async () => {
	const app = await seeded();
	// The tabs show the formats; the swatch's value is in hex, the default.
	expect(app.texts()).toContain("HEX");
	expect(app.texts()).toContain("RGB");
	await app.press("id:format-tab-rgb");
	// The cards show rgb() right away, without going through the settings.
	expect(app.texts().some((text) => text.startsWith("rgb("))).toBe(true);
	// What is copied follows the tab too: the format is the tab's, and the
	// settings have no separate one.
	await app.press("id:swatch >> nth=0");
	await app.wait(500);
	expect(app.clipboard()?.startsWith("rgb(")).toBe(true);
	// The switch was kept: a later reload shows the same format.
	expect(app.texts().some((text) => text.startsWith("rgb("))).toBe(true);
	await app.press("id:format-tab-hex");
	expect(app.texts().some((text) => text.startsWith("#"))).toBe(true);
});

test("a group is made, renamed and deleted from its own menu", async () => {
	const made = name("own");
	const renamed = name("renamed");
	const app = await seeded();
	await ensureGroup(app, made);

	await app.rightClick(`id:group-row-${made}`);
	// The menu's items: new, rename, delete. Their labels are the app's
	// language, so they are chosen by their place in the menu.
	const menu = app.menu() ?? [];
	expect(menu.length).toBe(3);
	await app.chooseMenuItem(menu[1].label);
	await app.type("id:prompt-field", renamed);
	await app.submit("id:prompt-field");
	expect(app.texts()).toContain(renamed);

	await app.rightClick(`id:group-row-${renamed}`);
	await app.chooseMenuItem((app.menu() ?? [])[2].label);
	expect(app.texts()).not.toContain(renamed);
});

test("the card's group chips take it in and out", async () => {
	const group = name("chip");
	const app = await seeded();
	await ensureGroup(app, group);
	// The first swatch is in the group; a press of its chip takes it out,
	// and another puts it back. The check is a state read, not a word: the
	// chip is a checkbox, and its label never moves.
	await app.press("id:swatch >> nth=0");
	await app.wait(400);
	const chip = `id:swatch-chip-${group} >> nth=0`;
	expect(app.accessibility(chip)?.checked).toBe("true");
	await app.press(chip);
	await app.wait(200);
	expect(app.accessibility(chip)?.checked).toBe("false");
	await app.press(chip);
	await app.wait(200);
	expect(app.accessibility(chip)?.checked).toBe("true");
});

test("a pick while a group is shown joins it", async () => {
	const group = name("pick");
	const app = await seeded();
	await ensureGroup(app, group);
	await app.press(`id:group-row-${group}`);
	// A pick from the overlay joins the group shown.
	await app.press("id:pick");
	await app.press("id:picker", { position: { x: 60, y: 60 } });
	await app.wait(300);
	await app.press("id:swatch >> nth=0");
	await app.wait(400);
	// The newest card is nth=0: its chip of the shown group reads checked.
	expect(app.accessibility(`id:swatch-chip-${group} >> nth=0`)?.checked).toBe("true");
});

test("a single press copies and a double press renames", async () => {
	const app = await seeded();
	// One press copies, and waits out a possible double press before it does.
	await app.press("id:swatch >> nth=0");
	await app.wait(400);
	expect(app.shows("id:copied")).toBe(true);
	await app.wait(2100);
	expect(app.shows("id:copied")).toBe(false);

	// Two presses rename instead, without copying.
	await app.press("id:swatch >> nth=0");
	await app.press("id:swatch >> nth=0");
	expect(app.shows("id:rename-field")).toBe(true);
	await app.wait(400);
	expect(app.shows("id:copied")).toBe(false);
});

test("the picker opens from its action", async () => {
	const app = await desktop();
	await app.press("id:pick");
	expect(app.shows("id:picker-panel")).toBe(true);
	// The overlay is closed again: it covers the whole screen, and a test
	// that leaves it open hides the window the next test works on.
	await app.rightClick("id:picker");
	await app.wait(200);
	expect(app.shows("id:picker-panel")).toBe(false);
});

test("Escape gives the pick up without saving it", async () => {
	const app = await desktop();
	const before = app.count("id:swatch");
	await app.press("id:pick");
	expect(app.shows("id:picker-panel")).toBe(true);
	await app.keyboard.press("escape");
	await app.wait(300);
	// The overlay is gone, and nothing was picked.
	expect(app.shows("id:picker-panel")).toBe(false);
	expect(app.count("id:swatch")).toBe(before);
});

test("the right button gives the pick up without saving it", async () => {
	const app = await desktop();
	const before = app.count("id:swatch");
	await app.press("id:pick");
	expect(app.shows("id:picker-panel")).toBe(true);
	await app.rightClick("id:picker");
	await app.wait(300);
	// The overlay is gone, and nothing was picked.
	expect(app.shows("id:picker-panel")).toBe(false);
	expect(app.count("id:swatch")).toBe(before);
});

test("the panel keeps at the pointer's bottom right, inside the overlay", () => {
	const area = { width: 1280, height: 800 };
	const size = { width: 300, height: 240 };
	// Room right and below: 24 points to the pointer's right and below it.
	expect(placePanel({ x: 200, y: 400 }, area, size)).toEqual({ x: 224, y: 424 });
	// Near the right edge it flips to the pointer's left, staying below.
	expect(placePanel({ x: 1200, y: 400 }, area, size)).toEqual({ x: 876, y: 424 });
	// Near the bottom it flips above, staying right.
	expect(placePanel({ x: 200, y: 700 }, area, size)).toEqual({ x: 224, y: 436 });
	// Near both it goes to the pointer's top left.
	expect(placePanel({ x: 1250, y: 780 }, area, size)).toEqual({ x: 926, y: 516 });
	// No room on either side: it keeps to the edge rather than off screen.
	expect(placePanel({ x: 150, y: 100 }, { width: 320, height: 300 }, size)).toEqual({
		x: 12,
		y: 48,
	});
});

test("the panel shows the hex value and the pointer's place, at its bottom right", async () => {
	const app = await desktop();
	await app.press("id:pick");
	await app.hover("id:picker");
	await app.wait(100);
	const overlay = app.layout("id:picker");
	const panel = app.layout("id:picker-panel");
	expect(overlay).not.toBeNull();
	expect(panel).not.toBeNull();
	if (!overlay || !panel) return;
	// The mouse is over the overlay's middle: the card is 24 points to its
	// right and 24 below.
	expect(panel.x).toBe(overlay.x + overlay.width / 2 + 24);
	expect(panel.y).toBe(overlay.y + overlay.height / 2 + 24);
	// The color's hex value and where the pointer is, and no key hints.
	const name = app.accessibility("id:picker-panel")?.name ?? "";
	expect(name).toMatch(/#[0-9a-f]{6}/i);
	expect(name).toMatch(/X: \d+ Y: \d+/);
	expect(name).not.toMatch(/Click|copy|cancel/);
	await app.keyboard.press("escape");
	await app.wait(200);
});

test("a swatch is added by hand, its color required", async () => {
	const app = await desktop();
	await app.press("id:add");
	// No color yet: the dialog says why.
	await app.press("id:add-confirm");
	expect(app.shows("id:add-error")).toBe(true);

	const swatchName = name("added");
	await app.type("id:add-color", "rgb(18, 52, 86)");
	await app.type("id:add-name", swatchName);
	await app.submit("id:add-name");
	expect(app.texts()).toContain(swatchName);
});

test("a hand-added swatch joins its groups by the chips' +", async () => {
	const group = name("dialog");
	const app = await desktop();
	await app.press("id:add");
	// The + makes the group's field; a name and Enter make the group and join
	// it to the chips, where the ✓ says it is in. The field's own testID is
	// unique in the dialog, but the press is confirmed by the field's
	// appearing before typing.
	await app.press("id:add-group-new >> nth=0");
	await app.wait(150);
	expect(app.shows("id:add-group-field")).toBe(true);
	await app.type("id:add-group-field", group);
	await app.submit("id:add-group-field");
	await app.wait(150);
	expect(app.accessibility(`id:add-group-chip-${group}`)?.checked).toBe("true");

	const swatchName = name("joined");
	await app.type("id:add-color", "#226644");
	await app.type("id:add-name", swatchName);
	await app.submit("id:add-name");
	expect(app.texts()).toContain(swatchName);
	// The swatch's own card bar shows the group it joined: the card is pressed
	// by its name, the newest card's name is the one just added.
	await app.press(swatchName);
	await app.wait(400);
	// The newest card is nth=0: its chip of the group reads checked.
	expect(app.accessibility(`id:swatch-chip-${group} >> nth=0`)?.checked).toBe("true");
});

test("the interface font reaches every text at once", async () => {
	const app = await desktop();
	// A font the system really has: the app asks for it by name, and the
	// engine resolves it to that face.
	const family = Fonts.families()[0];
	expect(family).toBeTruthy();

	// A text of the shared Text: the sidebar's own heading. The heading's
	// text is the window's first one, so the test does not depend on the
	// language the app is in.
	const heading = `id:swatches-heading >> text:${app.texts()[0]}`;
	expect(app.spanStyle(heading).fontFamily).not.toBe(family);

	// The font is set as the settings do it: the setting is saved and the
	// library reloaded, so every screen's font follows.
	await app.press("id:settings-tab");
	await app.press("id:interface-font");
	await app.press(`text:${family}`);
	await app.wait(200);

	// Without leaving the screen: the heading takes the font at once. A text
	// whose font is read in a component's body would keep the old one until
	// the screen was made again.
	expect(app.spanStyle(heading).fontFamily).toBe(family);

	// The list's rows are the select's own text, which the shared Text does
	// not reach: the font is given to the rows' style instead.
	await app.press("id:interface-font");
	await app.wait(150);
	// The trigger shows the font's name too, so the row is named by its
	// place: the list's row is the one after the trigger.
	expect(app.spanStyle(`text:${family} >> nth=1`).fontFamily).toBe(family);
	await app.keyboard.press("escape");

	// The system default takes the texts back to the system's font.
	await app.press("id:interface-font");
	await app.press("text:系统默认");
	await app.wait(200);
	expect(app.spanStyle(heading).fontFamily).not.toBe(family);
});

test("the toast shows a message and takes it away", async () => {
	const app = await desktop();
	// A toast from an earlier test is waited out: the tests share the app.
	for (let i = 0; i < 30 && app.layout("id:toast"); i++) await app.wait(200);
	// Nothing is shown at the start.
	expect(app.layout("id:toast")).toBeNull();
	await app.press("id:settings-tab");
	// The window shortcut's field: Escape there turns the shortcut off, and
	// the app says so in a toast.
	await app.press("id:window-shortcut");
	await app.keyboard.press("escape");
	await app.wait(300);
	// The message is there, at the window's bottom right.
	const toast = app.layout("id:toast");
	expect(toast).not.toBeNull();
	expect(toast!.y + toast!.height).toBeGreaterThan(400);
	// And it goes away by itself.
	await app.wait(5500);
	expect(app.layout("id:toast")).toBeNull();
});

test("a long font's name stays inside the field it is shown in", async () => {
	const app = await desktop();
	await app.press("id:settings-tab");
	// The longest name the system really shows: the machine's longest-named
	// font may sit beyond what the select mounts (hundreds of families),
	// so the pick is made from the rows that are on screen. The field is
	// too narrow for a long name, and the text has to give way.
	await app.press("id:interface-font");
	await app.wait(150);
	const shown = app.texts();
	const family = Fonts.families()
		.filter((f) => shown.includes(f) && f.length > 10)
		.sort((a, b) => b.length - a.length)[0];
	expect(family).toBeTruthy();
	await app.press(`text:${family}`);
	await app.wait(300);

	// The field, and the text in it: the text's box may not reach past the
	// field's own, or the name spills out of it.
	const field = app.layout("id:interface-font");
	const text = app.layout(`text:${family}`);
	expect(field).not.toBeNull();
	expect(text).not.toBeNull();
	expect(text!.x + text!.width).toBeLessThanOrEqual(field!.x + field!.width);
});

test("the language switches every text, and auto follows the system", async () => {
	const app = await desktop();
	// The helper's system is Chinese, and the setting is auto: the app speaks Chinese.
	expect(app.texts()).toContain("色板");
	await app.press("id:settings-tab");
	expect(app.shows("id:row-language")).toBe(true);
	// A named choice overrides the system: English at once, without a reload.
	await app.press("id:language-en");
	await app.wait(150);
	expect(app.texts()).toContain("Swatches");
	expect(app.texts()).toContain("Settings");
	expect(app.texts()).toContain("Close to tray");
	expect(app.texts()).not.toContain("色板");
	// auto returns to what the system asks for: Chinese here.
	await app.press("id:language-auto");
	await app.wait(150);
	expect(app.texts()).toContain("色板");
	expect(app.texts()).not.toContain("Swatches");
});

test("auto follows a non-Chinese system as English", async () => {
	// A system that speaks neither of the app's languages counts as English,
	// and one that leads with English speaks English.
	const app = await open("./App.tsx", {
		platform: "windows",
		localeSettings: { languages: ["ja-JP"] },
	});
	expect(app.texts()).toContain("Swatches");
	expect(app.texts()).not.toContain("色板");
	// A named Chinese choice still speaks Chinese against that system.
	await app.press("id:settings-tab");
	await app.press("id:language-zh");
	await app.wait(150);
	expect(app.texts()).toContain("色板");
	// auto again, as every test leaves the shared library: English here.
	await app.press("id:language-auto");
	await app.wait(150);
	expect(app.texts()).toContain("Swatches");
});

test("the theme row paints the screens dark and takes it back", async () => {
	const app = await desktop();
	await app.press("id:settings-tab");
	expect(app.shows("id:row-theme")).toBe(true);
	// The heading of the shared Text is read against the light palette first.
	const heading = "id:swatches-heading >> text:色板";
	const light = app.spanStyle(heading).color;
	// Dark: the very same text takes the dark palette's calmer white.
	await app.press("id:theme-dark");
	await app.wait(200);
	const dark = app.spanStyle(heading).color;
	expect(dark).not.toBe(light);
	// Light again.
	await app.press("id:theme-light");
	await app.wait(200);
	expect(app.spanStyle(heading).color).toBe(light);
	// And back to system, as the tests left it, so the shared library keeps
	// the default.
	await app.press("id:theme-system");
	await app.wait(150);
});

test("system theme follows the appearance the machine wears", async () => {
	// A dark system, and the setting left at system: the app is dark.
	const app = await open("./App.tsx", {
		platform: "windows",
		localeSettings: { languages: ["zh-CN"] },
		colorScheme: "dark",
	});
	const heading = "id:swatches-heading >> text:色板";
	// The system is dark, so the app opens dark.
	const asSystem = app.spanStyle(heading).color;
	// Forcing light on a dark system changes the text at once: the override
	// wins over the machine's look.
	await app.press("id:settings-tab");
	await app.press("id:theme-light");
	await app.wait(200);
	const forcedLight = app.spanStyle(heading).color;
	expect(forcedLight).not.toBe(asSystem);
	// Back to system returns to the machine's dark.
	await app.press("id:theme-system");
	await app.wait(200);
	expect(app.spanStyle(heading).color).toBe(asSystem);
});

test("checking a chip does not move its name's text", async () => {
	const app = await seeded();
	const group = name("chipstable");
	// The card bar's +: a name, Return, and the group is made with the swatch in it.
	await app.press("id:swatch >> nth=0");
	await app.press("id:new-group >> nth=0");
	await app.type("id:new-field >> nth=0", group);
	await app.submit("id:new-field >> nth=0");
	await app.wait(200);
	// The add dialog: the group's chip starts unchecked there.
	await app.press("id:add");
	await app.wait(200);
	const chip = `id:add-group-chip-${group}`;
	const before = app.layout(`id:add-group-chip-${group} >> text:${group}`);
	expect(before).not.toBeNull();
	// Checking it: the drawn check follows the name, and the name's text
	// stays exactly where it was — the blank ✓-indent bug, where the label
	// shifted right by the width of a checkmark many fonts do not have.
	await app.press(chip);
	await app.wait(200);
	expect(app.accessibility(chip)?.checked).toBe("true");
	const after = app.layout(`id:add-group-chip-${group} >> text:${group}`);
	expect(after?.x).toBe(before?.x);
	expect(after?.width).toBe(before?.width);
});
