// The main window: the swatch history and groups on the left, the swatches on
// the right, in tabs with the settings.

import {
	Canvas,
	Clipboard,
	colorScheme,
	effect,
	Image,
	keymap,
	Scroll,
	signal,
	View,
} from "nsh";
import { Input, Select, TextView } from "nsh/base";
import { Application, Menu } from "nsh/desktop";
import { checkForUpdate, promptForUpdate, shellInfo } from "nsh/updater";
import type { ViewRef } from "nsh";
import type { Group, Settings, Swatch } from "coolpick-native";
import { Fonts, Swatches } from "coolpick-native";
import { Text, fontStyle } from "./app-text";
import { tr } from "./i18n";
import {
	act,
	groupFilter,
	groups,
	history,
	historyAll,
	library,
	launchAtLogin,
	notice,
	readLaunchAtLogin,
	reload,
	registerShortcut,
	registerWindowShortcut,
	removeSwatch,
	search,
	settings,
	showToast,
	toast,
	UNNAMED,
	validShortcut,
	validWindowShortcut,
} from "./library-state";
import {
	closePicker,
	onLibraryChange,
	openPicker,
	picking,
} from "./picker-state";
import {
	ACCENT,
	exampleOf,
	FIELD_STYLE,
	FORMATS,
	formatColor,
	parseColor,
	PRIMARY_STYLE,
	readableOn,
	rgb,
	tone,
	when,
} from "./theme";
import type { ColorFormat } from "./theme";

// The mascot stands for the app in the picker's button: one colored
// chameleon reads on both the light and the dark panel, so it has no dark
// variant. The settings button keeps its sliders, tinted by the theme.
import mascot from "../assets/chameleon_mascot.svg";
import settingsIcon from "../assets/setting.svg";
import settingsIconDark from "../assets/setting-dark.svg";

/** The swatch the keyboard is on, `null` when none is. */
const selected = signal<number | null>(null);

/** Which tab shows. */
const tab = signal<"swatches" | "settings">("swatches");
/** The swatch renamed in place, `null` when none is. */
const renaming = signal<number | null>(null);
/** The group renamed in place, `null` when none is. */
const renamingGroup = signal<number | null>(null);
/** What the group's inline field holds while it is renamed. */
const groupDraft = signal("");

/** The shortcut being recorded, `null` when none is. */
const recording = signal(false);
/** The keystrokes the recorder heard, as typed. */
const recorded = signal("");
/** The shortcut field, focused while a keystroke is recorded. */
const shortcutField = signal<ViewRef | null>(null);
/** The window shortcut's own recorder: what is heard and the field focused. */
const recordingWindow = signal(false);
const recordedWindow = signal("");
const windowShortcutField = signal<ViewRef | null>(null);
/** Whether the Add dialog is open: it adds a swatch by hand. */
const adding = signal(false);
/** What a newer version changes, as its release wrote it; empty when there
 * is none, or when it was not checked. */
const updateNotes = signal("");

onLibraryChange(reload);

export function App() {
	reload();

	// Delete removes the swatch the keyboard is on, unless a field has the keys.
	// The binding is made in an effect: one made while the component renders
	// goes away with the component, and this one renders again often.
	effect(() => {
		const unbind = keymap.bind(
			"delete",
			() => {
				const id = selected();
				if (id === null) return;
				act(() => removeSwatch(id));
				selected.set(null);
			},
			{ when: "notEditing" },
		);
		return unbind;
	});

	return (
		<View style={{ flex: 1, flexDirection: "row", backgroundColor: tone().app }}>
			<Sidebar />
			<View style={{ flex: 1 }}>
				{tab() === "swatches" ? <SwatchTab /> : <SettingsTab />}
			</View>
			{promptShown() ? <TextPrompt /> : null}
			{adding() ? <AddDialog /> : null}
			<Toast />
		</View>
	);
}

/** A passing message at the window's bottom right, above everything else. */
function Toast() {
	return (
		<View
			testID="toast"
			style={{
				position: "absolute",
				right: 16,
				bottom: 16,
				maxWidth: 360,
				paddingHorizontal: 14,
				paddingVertical: 10,
				borderRadius: 10,
				backgroundColor: tone().toastBg,
				boxShadow: "0 10px 28px rgba(0, 0, 0, 0.25)",
				// The message is read here, in the JSX: a reading in the
				// component's body would be taken once, when the toast is
				// mounted, and the message would never show.
				display: toast() ? "flex" : "none",
			}}
		>
			<Text style={{ fontSize: 12, color: tone().toastInk }}>{toast() ?? ""}</Text>
		</View>
	);
}

/** The left column: the app, the groups and the picker's button. */
function Sidebar() {
	const row = (
		label: string,
		count: number | null,
		active: boolean,
		onPress: () => void,
		onContextMenu?: (e: { pagePosition: { x: number; y: number } }) => void,
		onDoublePress?: () => void,
		renamingThis?: boolean,
		commit?: (name: string) => void,
	) =>
		renamingThis ? (
			<View
				style={{ height: 32, justifyContent: "center", paddingHorizontal: 10 }}
			>
				<Input
					defaultValue={label}
					autoFocus
					style={fontStyle({ ...FIELD_STYLE, height: 26, fontSize: 12 })}
					onChange={(e) => groupDraft.set(e.value)}
					onSubmit={(e) => commit?.(e.text)}
					// Leaving the field keeps what was typed.
					onBlur={() => commit?.(groupDraft())}
				/>
			</View>
		) : (
			<View
				testID={`group-row-${label}`}
				onPress={(e) => {
					if (e.clickCount === 2 && onDoublePress) onDoublePress();
					else onPress();
				}}
				onContextMenu={onContextMenu}
				style={{
					height: 32,
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
					paddingHorizontal: 10,
					borderRadius: 8,
					backgroundColor: active ? tone().selected : "transparent",
				}}
			>
				<Text style={{ flex: 1, fontSize: 14, color: tone().body }}>{label}</Text>
				{count === null ? null : (
					<Text style={{ fontSize: 12, color: tone().muted }}>{count}</Text>
				)}
			</View>
		);

	const unnamedCount = () =>
		// The ungrouped count of the whole library, from `library`: reading it
		// here subscribes to it, so a group being taken off a swatch refreshes
		// the row at once.
		library().filter((s) => s.groupIds.length === 0).length;

	return (
		<View
			style={{
				width: 232,
				padding: 12,
				gap: 4,
				borderRightWidth: 1,
				borderColor: tone().border,
				backgroundColor: tone().panel,
			}}
		>
			<Text
				testID="swatches-heading"
				style={{
					fontSize: 12,
					fontWeight: "500",
					color: tone().muted,
					paddingHorizontal: 10,
					paddingTop: 4,
				}}
			>
				色板
			</Text>
			{row("全部", historyAll(), groupFilter() === null, () => {
				// The list shows whatever the tab was: going back to it is the point.
				tab.set("swatches");
				groupFilter.set(null);
				reload();
			})}
			{row("未分组", unnamedCount(), groupFilter() === UNNAMED, () => {
				tab.set("swatches");
				groupFilter.set(UNNAMED);
				reload();
			})}
			<View
				style={{ flexDirection: "row", alignItems: "center", paddingTop: 10 }}
			>
				<Text
					style={{
						flex: 1,
						fontSize: 12,
						fontWeight: "500",
						color: tone().muted,
						paddingHorizontal: 10,
					}}
				>
					分组
				</Text>
			</View>
			<Scroll
				contentInset={{ right: 10 }}
				scrollbarInset={{ right: 10 }}
				style={{ flex: 1 }}
			>
				<View style={{ gap: 4 }}>
					{groups().map((group) =>
						row(
							group.name,
							group.count,
							groupFilter() === group.id,
							() => {
								tab.set("swatches");
								groupFilter.set(group.id);
								reload();
							},
							(e) =>
								// A group's own menu: its name, or its end.
								Menu.popup(
									[
										{
											label: tr("新建"),
											onSelect: () =>
												act(() => {
													// The default name is data the group keeps: it is
													// born in the language the app speaks then.
													Swatches.createGroup(tr("未命名"));
												}),
										},
										{
											label: tr("重命名"),
											onSelect: () =>
												// The raw key: the prompt shows its title
												// through Text, which speaks by itself.
												askForText("重命名", group.name, (name) =>
													act(() => Swatches.renameGroup(group.id, name)),
												),
										},
										{
											label: tr("删除"),
											onSelect: () =>
												act(() => {
													Swatches.deleteGroup(group.id);
													// The list no longer filters by it.
													if (groupFilter() === group.id) groupFilter.set(null);
												}),
										},
									],
									e.pagePosition,
								),
							// A double press renames the group in place.
							() => renamingGroup.set(group.id),
							renamingGroup() === group.id,
							(name) => {
								renamingGroup.set(null);
								if (name.trim() && name !== group.name) {
									act(() => Swatches.renameGroup(group.id, name));
								}
							},
						),
					)}
				</View>
			</Scroll>

			<View style={{ paddingHorizontal: 10, paddingBottom: 8 }}>
				<View
					testID="settings-tab"
					onPress={() => {
						tab.set(tab() === "settings" ? "swatches" : "settings");
					}}
					style={{
						...FIELD_STYLE,
						height: 42,
						marginTop: 6,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 6,
						paddingHorizontal: 10,
						borderRadius: 8,
						backgroundColor:
							tab() === "settings" ? tone().selected : "transparent",
					}}
				>
					<Image
						src={colorScheme() === "dark" ? settingsIconDark : settingsIcon}
						style={{
							width: 20,
							height: 20,
						}}
					/>
					<Text style={{ fontSize: 14, color: tone().body }}>设置</Text>
				</View>
				<View
					testID="pick"
					onPress={openPicker}
					style={{
						...FIELD_STYLE,
						height: 42,
						marginTop: 6,
						backgroundColor: "transparent",
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 6,
					}}
				>
					<Image src={mascot} style={{ width: 28, height: 28 }} />
					<Text style={{ fontSize: 12, color: tone().body }}>
						{settings().pickerShortcut.toUpperCase()}
					</Text>
				</View>
			</View>
		</View>
	);
}

/** The system's font families, read once: what the interface font chooses
 * among. The enumeration is the OS's and slow, so it is kept after the
 * first read. */
let fontFamiliesCache: string[] | null = null;
function fontFamilies(): string[] {
	if (fontFamiliesCache === null) {
		try {
			fontFamiliesCache = Fonts.families();
		} catch {
			fontFamiliesCache = [];
		}
	}
	return fontFamiliesCache;
}

/** The history, searched and filtered by group. */
function SwatchTab() {
	const saveFormat = (value: ColorFormat) => {
		const next = { ...settings(), colorFormat: value };
		settings.set(next);
		try {
			Swatches.saveSettings(next);
		} catch (error) {
			notice.set(`${error}`);
		}
	};
	return (
		<View style={{ flex: 1, padding: 16, gap: 12 }}>
			<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
				<Input
					value={search()}
					placeholder={tr("搜索")}
					style={fontStyle({ ...FIELD_STYLE, flex: 1 })}
					onChange={(e) => {
						search.set(e.value);
						reload();
					}}
				/>
				<View
					testID="add"
					onPress={() => adding.set(true)}
					style={{
						...PRIMARY_STYLE,
						height: 32,
						paddingHorizontal: 12,
						backgroundColor: tone().filled,
					}}
				>
					<Text
						style={{
							fontSize: 12,
							color: tone().body,
						}}
					>
						添加
					</Text>
				</View>
			</View>
			<View
				style={{
					flexDirection: "row",
					gap: 6,
				}}
			>
				{FORMATS.map((f) => {
					// Read in each tab's own style: a tab's highlight follows
					// the setting as it is switched.
					const on = settings().colorFormat === f.value;
					return (
						<View
							testID={`format-tab-${f.value}`}
							onPress={() => saveFormat(f.value)}
							style={{
								height: 26,
								paddingHorizontal: 10,
								justifyContent: "center",
								borderRadius: 13,
								backgroundColor: on ? ACCENT : tone().tabIdle,
							}}
						>
							<Text
								style={{
									fontSize: 12,
									color: on ? tone().onAccent : tone().tabIdleInk,
								}}
							>
								{f.title}
							</Text>
						</View>
					);
				})}
			</View>
			{notice() ? (
				<Text testID="notice" style={{ fontSize: 12, color: tone().danger }}>
					{notice()}
				</Text>
			) : null}
			<Scroll style={{ flex: 1 }}>
				{/* One swatch a row: the color's text has room to be read. The
				    right padding keeps the floating scroll bar off the cards. */}
				<View style={{ gap: 10, paddingRight: 10 }}>
					{history().map((swatch) => (
						<SwatchCard swatch={swatch} />
					))}
				</View>
				{history().length === 0 ? (
					<Text style={{ padding: 24, fontSize: 12, color: tone().muted }}>
						❄❄❄❄❄白茫茫一片真干净❄❄❄❄❄
					</Text>
				) : null}
			</Scroll>
		</View>
	);
}

/** The group chips: one per group, a checked one joins, an unchecked one
 * leaves, and the + makes a new one. The card's foot and the add dialog's
 * groups use it, with their own checked test and testIDs. */
function GroupChips(props: {
	/** Whether the chip of `name` is checked: the swatch's own groups, or
	 * the dialog's list of names. Read here, so the chips follow the
	 * groups' changes. */
	isChecked: (name: string) => boolean;
	/** Joins or leaves `name`: what a press of its chip does. */
	toggle: (name: string) => void;
	/** The testID prefix of the chips, so the card and dialog are told
	 * apart. */
	what: string;
	/** The + field's testID. */
	fieldId: string;
	/** The + button's testID: the card's own, the dialog's. */
	newId: string;
	/** Makes the typed group and joins it: what the +'s Enter does. */
	make: (name: string) => void;
	/** Whether the row's top border shows: the card's foot, not the dialog's. */
	bordered?: boolean;
}) {
	const creating = signal(false);
	const newName = signal("");
	return (
		<View
			style={{
				flexDirection: "row",
				flexWrap: "wrap",
				alignItems: "center",
				gap: 6,
				...(props.bordered
					? { paddingTop: 10, borderTopWidth: 1, borderColor: tone().border }
					: {}),
			}}
		>
			{groups().map((g) => {
				const inGroup = props.isChecked(g.name);
				return (
					<View
						testID={`${props.what}-chip-${g.name}`}
						onPress={() => props.toggle(g.name)}
						// The checked state is a state, not a mark: the accent
						// ground says it — no check drawn, the chip keeps its
						// size and its name keeps its place.
						role="checkbox"
						accessibilityState={{ checked: inGroup }}
						accessibilityLabel={g.name}
						style={{
							alignItems: "center",
							justifyContent: "center",
							height: 26,
							paddingHorizontal: 9,
							borderRadius: 13,
							backgroundColor: inGroup ? ACCENT : tone().tabIdle,
						}}
					>
						<Text
							style={{
								fontSize: 12,
								color: inGroup ? tone().onAccent : tone().tabIdleInk,
							}}
						>
							{g.name}
						</Text>
					</View>
				);
			})}
			{creating() ? (
				<Input
					testID={props.fieldId}
					autoFocus
					placeholder={tr("分组名称")}
					style={fontStyle({
						...FIELD_STYLE,
						height: 26,
						width: 200,
						fontSize: 12,
					})}
					onChange={(e) => newName.set(e.value)}
					onSubmit={(e) => {
						const name = e.text.trim();
						creating.set(false);
						newName.set("");
						if (!name) return;
						props.make(name);
					}}
					onBlur={() => {
						creating.set(false);
						newName.set("");
					}}
				/>
			) : (
				<View
					testID={props.newId}
					onPress={() => creating.set(true)}
					style={{
						width: 26,
						height: 26,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: 13,
						borderWidth: 1,
						borderColor: tone().fieldBorder,
					}}
				>
					<Text style={{ fontSize: 14, color: tone().muted }}>+</Text>
				</View>
			)}
		</View>
	);
}

/** The group chips of one swatch, at the card's foot: checked joins it,
 * unchecked leaves it, and the + makes a new one in it. */
function GroupBar(props: { swatch: Swatch }) {
	const s = props.swatch;
	return (
		<GroupChips
			// One stable prefix for every card's chips: a card's own chip is
			// reached by scoping, and the dialog tells itself apart below.
			what="swatch"
			fieldId="new-field"
			newId="new-group"
			bordered
			isChecked={(name) => {
				const g = groups().find((x) => x.name === name);
				return g ? s.groupIds.includes(g.id) : false;
			}}
			toggle={(name) => {
				const g = groups().find((x) => x.name === name);
				if (!g) return;
				act(() =>
					s.groupIds.includes(g.id)
						? Swatches.removeSwatchGroup(s.id, g.id)
						: Swatches.setSwatchGroup(s.id, g.id),
				);
			}}
			make={(name) =>
				act(() => {
					const found = groups().find((g) => g.name === name);
					const id = found ? found.id : Swatches.createGroup(name).id;
					Swatches.setSwatchGroup(s.id, id);
				})
			}
		/>
	);
}

/** A prompt asking for one line of text, shown over the window. */
let prompt: {
	title: string;
	what: string;
	then: (text: string) => void;
} | null = null;
const promptShown = signal(false);

function askForText(title: string, what: string, then: (text: string) => void) {
	prompt = { title, what, then };
	promptShown.set(true);
}

/** The color of a swatch's name text, under its color's block: the body text
 * on the card, so it follows the theme. */
function nameColor(_swatch: Swatch): string {
	return tone().body;
}

/** The color of a swatch's color value, on its color's block: dark or light
 * by how bright the color is. The "Copied" line takes this same color at the
 * moment of the copy, read from here and nowhere else. */
function valueColor(swatch: Swatch): string {
	return readableOn(swatch.hex);
}

/** The swatch the pointer is over: its delete button shows then. */
const hovered = signal<number | null>(null);

/** The swatch whose copy just succeeded, with when, and the color its name
 * had at that moment: "Copied" shows on it in that color for two seconds. */
const copied = signal<{ id: number; at: number; color: string } | null>(null);

/** The pending copy of a single press, waiting out a possible double press. */
let copyTimer: ReturnType<typeof setTimeout> | null = null;

/// Shows "Copied" on `id` for two seconds in `color` (the name's color when
/// the copy happened), the newest copy winning.
function showCopied(id: number, color: string) {
	const at = Date.now();
	copied.set({ id, at, color });
	setTimeout(() => {
		// A later copy on the same swatch keeps its own message.
		if (copied()?.at === at) copied.set(null);
	}, 2000);
}

/** One swatch: its color and name; double-click renames it in place,
 * right-click opens what can be done with it, and the delete button shows
 * while the pointer is over it. */
function SwatchCard(props: { swatch: Swatch }) {
	const s = props.swatch;
	const draft = signal(s.name ?? "");
	const isRenaming = () => renaming() === s.id;
	const commit = () => {
		renaming.set(null);
		if (draft() !== (s.name ?? ""))
			act(() => Swatches.renameSwatch(s.id, draft()));
	};
	const copy = (format: string = settings().colorFormat) => {
		const text = formatColor(s.hex, format as any);
		Clipboard.writeText(text)
			// The value's color is read now, when the copy is made, and the
			// message keeps it: a later change does not repaint a message
			// already shown.
			.then(() => showCopied(s.id, valueColor(s)))
			.catch((error) =>
				showToast(tr("已复制: {error}", { error }), 4000),
			);
	};
	return (
		<View
			testID="swatch"
			onMouseEnter={() => hovered.set(s.id)}
			onMouseLeave={() => {
				if (hovered() === s.id) hovered.set(null);
			}}
			onPress={(e) => {
				// The press's swatch is the one the keyboard acts on.
				selected.set(s.id);
				// One press copies the color, in the default format; two rename
				// it. The copy waits a double press's time, so a double press
				// never copies first: its first press is cancelled here.
				if (e.clickCount === 2) {
					if (copyTimer !== null) {
						clearTimeout(copyTimer);
						copyTimer = null;
					}
					renaming.set(s.id);
				} else if (e.clickCount === 1) {
					if (copyTimer !== null) clearTimeout(copyTimer);
					copyTimer = setTimeout(() => {
						copyTimer = null;
						copy();
					}, 300);
				}
			}}
			style={{
				borderRadius: 12,
				backgroundColor: tone().card,
			}}
		>
			<View
				style={{
					height: 96,
					borderTopLeftRadius: 12,
					borderTopRightRadius: 12,
					backgroundColor: rgb(s.hex),
					justifyContent: "flex-end",
					padding: 10,
				}}
			>
				<Text
					style={{
						// The color's value leads: bigger than the name.
						fontSize: 16,
						fontWeight: "500",
						color: valueColor(s),
						fontFamily: "monospace",
					}}
				>
					{formatColor(s.hex, settings().colorFormat as ColorFormat)}
				</Text>
				{/* At the top left: a copy's "Copied" for two seconds, one line of
            text in the color the value had when it was copied, with no
            background of its own. */}
				{copied()?.id === s.id ? (
					<Text
						testID="copied"
						style={{
							position: "absolute",
							bottom: 10,
							right: 10,
							fontSize: 14,
							color: copied()?.color ?? tone().body,
						}}
					>
						已复制
					</Text>
				) : null}
				{/* Over the color, at its top right, only under the pointer. */}
				{hovered() === s.id ? (
					<View
						onPress={() => act(() => removeSwatch(s.id))}
						style={{
							position: "absolute",
							top: 8,
							right: 8,
							width: 24,
							height: 24,
							alignItems: "center",
							justifyContent: "center",
							borderRadius: 12,
							backgroundColor: "rgba(0, 0, 0, 0.45)",
						}}
					>
						<Text style={{ fontSize: 14, color: "#ffffff" }}>×</Text>
					</View>
				) : null}
			</View>
			<View style={{ padding: 10, gap: 3 }}>
				{isRenaming() ? (
					<Input
						testID="rename-field"
						defaultValue={s.name ?? ""}
						placeholder={tr("名称")}
						autoFocus
						// The old name is selected: typing replaces it.
						selectTextOnFocus
						style={fontStyle({ ...FIELD_STYLE, height: 32 })}
						onChange={(e) => draft.set(e.value)}
						onSubmit={commit}
						onBlur={commit}
					/>
				) : (
					// The name comes after the value.
					<Text style={{ fontSize: 14, color: nameColor(s) }}>
						{s.name ?? "Unnamed"}
					</Text>
				)}
				<Text style={{ fontSize: 12, color: tone().faint }}>
					{when(s.pickedAt)}
				</Text>
				{/* The swatch's own groups, at its foot: checked joins, unchecked
				    leaves, and the last one makes a new group in it. */}
				<GroupBar swatch={s} />
			</View>
		</View>
	);
}

/** A labeled switch: the whole row toggles it. The row hears the press, so
 * the switch's own state never swallows it. */
function Toggle(props: {
	title: string;
	detail: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
	/** The row's own name, for the tests: the title is the text on screen,
	 * which the app's language may change. */
	testID?: string;
}) {
	return (
		<View
			testID={props.testID}
			onPress={() => props.onChange(!props.checked)}
			role="switch"
			accessibilityState={{ checked: props.checked }}
			accessibilityLabel={props.title}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 16,
				padding: 14,
				borderRadius: 12,
				backgroundColor: tone().card,
			}}
		>
			<View style={{ flex: 1 }}>
				<Text style={{ fontSize: 14, color: tone().body }}>{props.title}</Text>
				<Text style={{ fontSize: 12, color: tone().muted }}>{props.detail}</Text>
			</View>
			<View
				style={{
					width: 38,
					height: 22,
					borderRadius: 11,
					padding: 2,
					justifyContent: "center",
					backgroundColor: props.checked ? ACCENT : tone().fieldBorder,
				}}
			>
				<View
					style={{
						width: 18,
						height: 18,
						borderRadius: 9,
						backgroundColor: "#ffffff",
						marginLeft: props.checked ? 16 : 0,
					}}
				/>
			</View>
		</View>
	);
}

/** The settings: shortcut, default format, interface font, tray, launch at login. */
/** What the system says when it refuses to open the app at login, in words
 * the screen shows: a development build cannot register itself, a packaged
 * app can, and the system may refuse for its own reasons. */
function launchAtLoginRefusal(error: unknown): string {
	const e = error as { code?: string; message?: string } | null;
	const text = `${e?.code ?? ""} ${e?.message ?? ""} ${String(error)}`;
	if (text.includes("ERR_FEATURE_UNAVAILABLE_ON_PLATFORM"))
		return tr("应用未安装，不支持添加启动项");
	if (text.includes("ERR_ACCESS_DENIED")) return tr("拒绝访问启动项");
	if (text.includes("EACCES")) return tr("拒绝修改启动项");
	if (text.includes("ENAMETOOLONG")) return tr("启动项名称太长了");
	if (text.includes("EINVAL")) return tr("无法命名启动项");
	return tr("设置启动项失败: {code}", { code: e?.code ?? String(error) });
}

function SettingsTab() {
	const save = (patch: Partial<Settings>) => {
		const next = { ...settings(), ...patch };
		settings.set(next);
		act(() => {
			Swatches.saveSettings(next);
		});
	};
	/** Turns opening at login on or off, as the system has it: the system's
	 * own setting stands, so what it says afterwards is what the screen
	 * shows, and what the app keeps. A refusal is told to the user instead
	 * of being swallowed, which would leave the switch saying something the
	 * system does not do. */
	const setOpenAtLogin = async (enabled: boolean) => {
		let refusal: string | null = null;
		try {
			await Application.setLaunchAtLogin(enabled);
		} catch (error) {
			refusal = launchAtLoginRefusal(error);
		}
		const actual = await readLaunchAtLogin();
		save({ launchAtLogin: actual });
		// After the save, which clears the notice of what it did.
		if (refusal) notice.set(refusal);
	};
	// The screen asks the system when it shows its setting: the user may
	// have changed it in the system's own settings.
	effect(() => {
		readLaunchAtLogin();
	});

	// While the window shortcut is being recorded, Escape turns it off. It
	// is bound in the keymap, so the key is taken even when the field does
	// not hold the focus.
	effect(() => {
		if (!recordingWindow()) return;
		const unbind = keymap.bind("escape", () => {
			recordingWindow.set(false);
			registerWindowShortcut("")
				.then((taken) => {
					if (!taken) return;
					save({ windowShortcut: "" });
					showToast(tr("快捷键取消录制"));
				})
				.catch(() => {});
		});
		return unbind;
	});

	// The settings show what a newer version changes, when there is one: the
	// check is the app's own, so the notes are at hand without the prompt.
	effect(() => {
		checkForUpdate()
			.then((update) => {
				updateNotes.set(update?.notes ?? "");
			})
			.catch(() => {
				// No source, no network, no signature: the settings say
				// nothing about updates, and the prompt says why.
				updateNotes.set("");
			});
	});
	return (
			<View style={{ flex: 1, padding: 24, gap: 18 }}>
				<Text style={{ fontSize: 16, fontWeight: "600", color: tone().ink }}>
					设置
				</Text>
				{notice() ? (
					<Text testID="notice" style={{ fontSize: 12, color: tone().danger }}>
						{notice()}
					</Text>
				) : null}
			{/* The rows scroll: the window keeps one fixed size, and nine
			    settings plus the update notes outrun its height, so the last
			    ones were cut off with no way to reach them. The heading and
			    a notice stay put above; the right padding keeps the floating
			    scrollbar off the rows. */}
			<Scroll style={{ flex: 1 }}>
				<View style={{ gap: 18, paddingRight: 10, paddingBottom: 12 }}>
			{/* The language, first: it is the one setting the whole screen
			    speaks by. auto follows the system (Chinese where the system
			    prefers it, English wherever it does not); the two named
			    choices show in their own tongue, as language pickers do. */}
			<Row testID="row-language" title="语言" detail="界面文字的语言">
				<View
					style={{
						flexDirection: "row",
						gap: 4,
						backgroundColor: tone().tabIdle,
						borderRadius: 10,
						padding: 3,
					}}
				>
					{(["auto", "zh", "en"] as const).map((value) => {
						const on = settings().language === value;
						return (
							<View
								testID={`language-${value}`}
								onPress={() => save({ language: value })}
								role="radio"
								accessibilityState={{ checked: on }}
								accessibilityLabel={
									value === "auto"
										? tr("跟随系统")
										: value === "zh"
											? "中文"
											: "English"
								}
								style={{
									height: 26,
									paddingHorizontal: 10,
									justifyContent: "center",
									borderRadius: 8,
									backgroundColor: on ? ACCENT : "transparent",
								}}
							>
								<Text
									style={{
										fontSize: 12,
										color: on
											? tone().onAccent
											: tone().body,
									}}
								>
									{value === "auto"
										? tr("跟随系统")
										: value === "zh"
											? "中文"
											: "English"}
								</Text>
							</View>
						);
					})}
				</View>
			</Row>
			{/* The appearance, beside the language: how bright the screens are,
			    following the system or chosen, and every tone() read on every
			    screen follows it at once. */}
			<Row testID="row-theme" title="主题" detail="界面颜色的明暗">
				<View
					style={{
						flexDirection: "row",
						gap: 4,
						backgroundColor: tone().tabIdle,
						borderRadius: 10,
						padding: 3,
					}}
				>
					{(["system", "light", "dark"] as const).map((value) => {
						const on = settings().theme === value;
						const label =
							value === "system"
								? tr("跟随系统")
								: value === "light"
									? tr("浅色")
									: tr("深色");
						return (
							<View
								testID={`theme-${value}`}
								onPress={() => save({ theme: value })}
								role="radio"
								accessibilityState={{ checked: on }}
								accessibilityLabel={label}
								style={{
									height: 26,
									paddingHorizontal: 10,
									justifyContent: "center",
									borderRadius: 8,
									backgroundColor: on ? ACCENT : "transparent",
								}}
							>
								<Text
									style={{
										fontSize: 12,
										color: on ? tone().onAccent : tone().body,
									}}
								>
									{label}
								</Text>
							</View>
						);
					})}
				</View>
			</Row>
			<Row
				testID="row-picker-shortcut"
				title="屏幕取色"
				detail="绑定全局取色快捷键"
			>
				<View
					ref={(node) => shortcutField.set(node)}
					focusable
					onPress={() => {
						recorded.set("");
						recording.set(true);
						shortcutField()?.focus();
					}}
					// Leaving the field stops the recording, keeping the shortcut.
					onBlur={() => recording.set(false)}
					// Records while it is: every key goes to the app, not the system.
					captureKeys={recording() ? "all" : "none"}
					onKeyDown={(e) => {
						if (!recording()) return;
						// The key's name is spelled as the platform spells it.
						if (e.key.toLowerCase() === "escape") {
							recording.set(false);
							return;
						}
						const key = e.key.toLowerCase();
						const parts: string[] = [];
						if (e.modifiers.control) parts.push("ctrl");
						if (e.modifiers.alt) parts.push("alt");
						if (e.modifiers.shift) parts.push("shift");
						if (e.modifiers.platform) parts.push("mod");
						// A modifier alone is not a keystroke yet: it is shown as held.
						if (["control", "alt", "shift", "meta"].includes(key)) {
							recorded.set(parts.join("+"));
							return;
						}
						parts.push(key);
						const keystroke = parts.join("+");
						// Every key shows as it is typed, valid or not.
						recorded.set(keystroke);
						if (validShortcut(keystroke) !== keystroke) return;
						recording.set(false);
						// Applied at once, and only kept when the system takes it.
						registerShortcut(keystroke)
							.then((taken) => {
								if (!taken) {
									showToast(tr("{shortcut} 已被占用", { shortcut: keystroke.toUpperCase() }));
									return;
								}
								save({ pickerShortcut: keystroke });
							})
							.catch(() => {
								showToast(tr("{shortcut} 已被占用", { shortcut: keystroke.toUpperCase() }));
							});
					}}
					style={{
						...FIELD_STYLE,
						width: 160,
						justifyContent: "center",
						borderColor: recording() ? ACCENT : tone().fieldBorder,
					}}
				>
					<Text
						style={{
							fontSize: 13,
							color: recording() ? ACCENT : FIELD_STYLE.color,
							textAlign: "center",
						}}
					>
						{recording()
							? recorded()
								? `${recorded().split("+").join("+").toUpperCase()}+…`
								: "录制按键..."
							: settings().pickerShortcut.toUpperCase()}
					</Text>
				</View>
			</Row>
			<Row
				testID="row-window-shortcut"
				title="打开 CoolPick"
				detail="打开主窗口"
			>
				<View
					testID="window-shortcut"
					ref={(node) => windowShortcutField.set(node)}
					focusable
					onPress={() => {
						recordedWindow.set("");
						recordingWindow.set(true);
						windowShortcutField()?.focus();
					}}
					// Leaving the field stops the recording, keeping the shortcut.
					onBlur={() => recordingWindow.set(false)}
					// Records while it is: every key goes to the app, not the system.
					captureKeys={recordingWindow() ? "all" : "none"}
					onKeyDown={(e) => {
						if (!recordingWindow()) return;
						const key = e.key.toLowerCase();
						const parts: string[] = [];
						if (e.modifiers.control) parts.push("ctrl");
						if (e.modifiers.alt) parts.push("alt");
						if (e.modifiers.shift) parts.push("shift");
						if (e.modifiers.platform) parts.push("mod");
						// A modifier alone is not a keystroke yet: it is shown as held.
						if (["control", "alt", "shift", "meta"].includes(key)) {
							recordedWindow.set(parts.join("+"));
							return;
						}
						parts.push(key);
						const keystroke = parts.join("+");
						// Every key shows as it is typed, valid or not.
						recordedWindow.set(keystroke);
						if (validWindowShortcut(keystroke) !== keystroke) return;
						recordingWindow.set(false);
						// Applied at once, and only kept when the system takes it.
						registerWindowShortcut(keystroke)
							.then((taken) => {
								if (!taken) {
									showToast(tr("{shortcut} 已被占用", { shortcut: keystroke.toUpperCase() }));
									return;
								}
								save({ windowShortcut: keystroke });
							})
							.catch(() => {
								showToast(tr("{shortcut} 已被占用", { shortcut: keystroke.toUpperCase() }));
							});
					}}
					style={{
						...FIELD_STYLE,
						width: 160,
						justifyContent: "center",
						borderColor: recordingWindow() ? ACCENT : tone().fieldBorder,
					}}
				>
					<Text
						style={{
							fontSize: 13,
							color: recordingWindow() ? ACCENT : FIELD_STYLE.color,
							textAlign: "center",
						}}
					>
						{recordingWindow()
							? recordedWindow()
								? `${recordedWindow().split("+").join("+").toUpperCase()}+…`
								: "录制按键…"
							: settings().windowShortcut
								? settings().windowShortcut.toUpperCase()
								: "无"}
					</Text>
				</View>
			</Row>
			<Row testID="row-interface-font" title="界面字体" detail="文本显示的字体">
				<Select
					testID="interface-font"
					items={[
						{ value: "", title: tr("系统默认") },
						...fontFamilies().map((f) => ({ value: f, title: f })),
					]}
					value={settings().fontFamily ?? ""}
					onChange={(e) => {
						if (e.value === undefined) return;
						save({ fontFamily: e.value || null });
					}}
					itemClass="rounded-md px-3 py-2 text-[13px] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 selected:bg-indigo-50 selected:text-indigo-600"
					itemStyle={fontStyle({ textAlign: "center" })}
					listClass="p-1"
					popupStyle={{
						borderRadius: 10,
						backgroundColor: tone().card,
						boxShadow: "0 10px 28px rgba(0, 0, 0, 0.18)",
					}}
					trigger={
						<View
							style={{
								...FIELD_STYLE,
								width: 240,
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								gap: 6,
								cursor: "pointer",
							}}
							hoverStyle={{ borderColor: ACCENT }}
						>
							<Text
								adjustsFontSizeToFit
								minimumFontScale={0.6}
								style={{
									numberOfLines: 1,
									fontSize: 14,
									// A long font's name is longer than the field: the text
									// shrinks into the room it has (the font's size down to
									// a limit), and is cut with an ellipsis when even that
									// is too long. Without the shrink, the text's box grows
									// with its words and spills out of the field.
									flexShrink: 1,
									minWidth: 0,
									textOverflow: "ellipsis",
									color: FIELD_STYLE.color,
									textAlign: "center",
								}}
							>
								{settings().fontFamily ?? "系统默认"}
							</Text>
							<Canvas
								style={{ width: 10, height: 6, marginTop: 2 }}
								draw={(cx) => {
									cx.clearRect(0, 0, 10, 6);
									cx.strokeStyle = FIELD_STYLE.color;
									cx.lineWidth = 1.5;
									cx.lineCap = "round";
									cx.lineJoin = "round";
									cx.beginPath();
									cx.moveTo(1, 1);
									cx.lineTo(5, 5);
									cx.lineTo(9, 1);
									cx.stroke();
								}}
							/>
						</View>
					}
				/>
			</Row>
			<Toggle
				testID="toggle-tray"
				title="关闭到托盘"
				detail="保持后台静默运行"
				checked={settings().tray}
				onChange={(checked) => save({ tray: checked })}
			/>
			<Toggle
				testID="toggle-launch"
				title="开机启动"
				detail="开机后立即运行"
				checked={launchAtLogin() ?? settings().launchAtLogin}
				onChange={(checked) => setOpenAtLogin(checked)}
			/>
			<Row testID="row-check-updates" title="检查更新" detail={updateDetail()}>
				<View
					testID="check-updates"
					focusable
					onPress={() => {
						// The prompt is NSH's own: it shows the version, its
						// notes, and the buttons to skip it, to install it, or
						// to install it as the app quits.
						promptForUpdate().catch(() => {});
					}}
					style={{
						...FIELD_STYLE,
						width: 120,
						justifyContent: "center",
					}}
				>
					<Text
						style={{
							fontSize: 13,
							color: FIELD_STYLE.color,
							textAlign: "center",
						}}
					>
						立即检查
					</Text>
				</View>
			</Row>
			{updateNotes() ? (
				// What the newer version changes, as the release wrote it.
				// The TextView is what NSH's update prompt renders the notes
				// with, and the app has to have it for that prompt to show.
				<TextView
					testID="update-notes"
					markdown={updateNotes()}
					style={{
						padding: 12,
						borderRadius: 12,
						backgroundColor: tone().card,
					}}
				/>
			) : null}
				</View>
			</Scroll>
		</View>
	);
}

/** What the update line says: the version the app was packaged with, when it
 * was packaged (a development run has none). */
function updateDetail() {
	const version = shellInfo().version;
	return version ? `Version ${version}` : "查找最新版本";
}

/** A settings line: what it is, and the control. */
function Row(props: {
	title: string;
	detail: string;
	children?: any;
	/** The row's own name, for the tests: the title is the text on screen,
	 * which the app's language may change. */
	testID?: string;
}) {
	return (
		<View
			testID={props.testID}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 14,
				padding: 14,
				borderRadius: 12,
				backgroundColor: tone().card,
			}}
		>
			<View style={{ flex: 1 }}>
				<Text style={{ fontSize: 15, color: tone().ink }}>{props.title}</Text>
				<Text style={{ fontSize: 12, color: tone().muted }}>{props.detail}</Text>
			</View>
			{props.children}
		</View>
	);
}

/** The one-field prompt, shown over the window while `promptShown` is set. */
function TextPrompt() {
	const p = prompt;
	const draft = signal("");
	const close = () => {
		promptShown.set(false);
		prompt = null;
	};
	const confirm = () => {
		close();
		p?.then(draft());
	};
	if (!p) return null;
	return (
		<View
			style={{
				position: "absolute",
				top: 0,
				left: 0,
				right: 0,
				bottom: 0,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: tone().scrim,
			}}
		>
			<View
				style={{
					width: 320,
					gap: 12,
					padding: 18,
					borderRadius: 14,
					backgroundColor: tone().card,
					boxShadow: "0 12px 32px rgba(0, 0, 0, 0.25)",
				}}
			>
				<Text style={{ fontSize: 14, fontWeight: "600", color: tone().ink }}>
					{p.title}
				</Text>
				<Input
					testID="prompt-field"
					placeholder={p.what}
					autoFocus
					style={fontStyle(FIELD_STYLE)}
					onChange={(e) => draft.set(e.value)}
					onSubmit={confirm}
				/>
				<View
					style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}
				>
					<View onPress={close} style={{ padding: 8 }}>
						<Text style={{ fontSize: 14, color: tone().muted }}>取消</Text>
					</View>
					<View
						onPress={confirm}
						style={{
							paddingHorizontal: 14,
							paddingVertical: 8,
							borderRadius: 8,
							backgroundColor: ACCENT,
						}}
					>
						<Text style={{ fontSize: 14, color: tone().onAccent }}>确认</Text>
					</View>
				</View>
			</View>
		</View>
	);
}

/** Adds a swatch by hand: its color (required, in any of the app's formats),
 * an optional name and the groups it joins. */
function AddDialog() {
	const value = signal("");
	const alias = signal("");
	/** The groups the new swatch joins, by name: the same chips the card's
	 * group bar shows, and the new one's name when it is being typed. */
	const groupNames = signal<string[]>([]);
	const error = signal<string | null>(null);
	const close = () => {
		adding.set(false);
		value.set("");
		alias.set("");
		groupNames.set([]);
		error.set(null);
	};
	const add = () => {
		const text = value().trim();
		if (!text) {
			// The key, not the words: the error line renders through Text, so
			// it speaks by itself, and follows the language even if it changes
			// while the dialog is open.
			error.set("必须填写颜色");
			return;
		}
		const hex = parseColor(text);
		if (!hex) {
			error.set(
				tr("“{value}” 不是颜色：可用 #RGB、#RRGGBB、rgb()、hsl()、hsv() 或 cmyk()。", {
					value: text,
				}),
			);
			return;
		}
		try {
			const id = Swatches.addPick(hex, null, null);
			const name = alias().trim();
			if (name) Swatches.renameSwatch(id, name);
			// The groups the chips marked, one per chip: a typed one is made
			// first when it is not there yet.
			for (const chosen of groupNames()) {
				const found = groups().find((g) => g.name === chosen);
				if (found) {
					Swatches.setSwatchGroup(id, found.id);
				} else {
					Swatches.createGroup(chosen);
					Swatches.setSwatchGroup(
						id,
						groups().find((g) => g.name === chosen)!.id,
					);
				}
			}
			close();
			reload();
		} catch (e) {
			error.set(`${e}`);
		}
	};
	/** Joins `name` to the chips, or leaves it: what a press of a chip does. */
	const toggleGroup = (name: string) => {
		const kept = groupNames().filter((n) => n !== name);
		groupNames.set(groupNames().includes(name) ? kept : [...kept, name]);
	};
	/** Makes the typed group and joins it to the chips: the chip bar's +,
	 * as the card's makes it at once, so the chip shows checked. */
	const makeGroup = (name: string) => {
		const trimmed = name.trim();
		if (!trimmed) return;
		// The group is made now, as the card's bar makes it, so the chip
		// the + field replaces shows checked at once.
		if (!groups().some((g) => g.name === trimmed)) {
			try {
				Swatches.createGroup(trimmed);
				reload();
			} catch (e) {
				error.set(`${e}`);
				return;
			}
		}
		const all = groupNames();
		groupNames.set(all.includes(trimmed) ? all : [...all, trimmed]);
	};
	if (!adding()) return null;
	return (
		<View
			style={{
				position: "absolute",
				top: 0,
				left: 0,
				right: 0,
				bottom: 0,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: tone().scrim,
			}}
		>
			<View
				style={{
					width: 360,
					gap: 12,
					padding: 18,
					borderRadius: 14,
					backgroundColor: tone().card,
					boxShadow: "0 12px 32px rgba(0, 0, 0, 0.25)",
				}}
			>
				<Text style={{ fontSize: 14, fontWeight: "600", color: tone().ink }}>
					添加色板
				</Text>
				<RequiredField
					label="颜色*"
					hint={tr("支持格式: {formats}", {
						formats: FORMATS.map((f) => f.title).join("/"),
					})}
				>
					<Input
						testID="add-color"
						placeholder={exampleOf(settings().colorFormat as ColorFormat)}
						autoFocus
						style={fontStyle(FIELD_STYLE)}
						onChange={(e) => value.set(e.value)}
						onSubmit={add}
					/>
				</RequiredField>
				<Field label="别名" hint="支持搜索（可选）">
					<Input
						testID="add-name"
						placeholder={tr("颜色别名")}
						style={fontStyle(FIELD_STYLE)}
						onChange={(e) => alias.set(e.value)}
						onSubmit={add}
					/>
				</Field>
				<Field label="分组" hint="快速添加到分组">
					<GroupChips
						what="add-group"
						fieldId="add-group-field"
						newId="add-group-new"
						isChecked={(name) => groupNames().includes(name)}
						toggle={toggleGroup}
						make={makeGroup}
					/>
				</Field>
				{error() ? (
					<Text testID="add-error" style={{ fontSize: 12, color: tone().danger }}>
						{error()}
					</Text>
				) : null}
				<View
					style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}
				>
					<View onPress={close} style={{ padding: 8 }}>
						<Text style={{ fontSize: 14, color: tone().muted }}>取消</Text>
					</View>
					<View
						testID="add-confirm"
						onPress={add}
						style={{
							paddingHorizontal: 14,
							paddingVertical: 8,
							borderRadius: 8,
							backgroundColor: ACCENT,
						}}
					>
					<Text
						style={{
							fontSize: 14,
							color: tone().onAccent,
						}}
					>
						确认
						</Text>
					</View>
				</View>
			</View>
		</View>
	);
}

/** A labeled control with a quiet hint under it. */
function Field(props: { label: string; hint: string; children?: any }) {
	return (
		<View style={{ gap: 4 }}>
			<Text style={{ fontSize: 14, color: tone().body }}>{props.label}</Text>
			{props.children}
			<Text style={{ fontSize: 12, color: tone().faint }}>{props.hint}</Text>
		</View>
	);
}

function RequiredField(props: { label: string; hint: string; children?: any }) {
	return (
		<View style={{ gap: 4 }}>
			<Text style={{ fontSize: 14, color: tone().required }}>{props.label}</Text>
			{props.children}
			<Text style={{ fontSize: 12, color: tone().faint }}>{props.hint}</Text>
		</View>
	);
}

void keymap;
