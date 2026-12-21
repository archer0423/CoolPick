// The app's entry: its windows, the tray icon, the global shortcut and what
// starts with the system. The screens live in src/.

import { effect, keymap, mount, setColorScheme } from "nsh";
import { Application, GlobalShortcut, Tray, Window } from "nsh/desktop";
import { setLocale } from "nsh/i18n";
import { promptForUpdate } from "nsh/updater";
import { App as Main } from "./src/App";
import trayIcon from "./assets/icon.png";
import { tr } from "./src/i18n";
import { pickerShortcut, settings, windowShortcut } from "./src/library-state";
import { Picker } from "./src/Picker";
import {
	closePicker,
	mainOpen,
	openPicker,
	OVERLAY,
	picking,
	showMainWindow,
} from "./src/picker-state";

/** Registers `keystroke` for `onPress`: an invalid one is left unregistered,
 * without stopping the app. */
function bindShortcut(keystroke: string, onPress: () => void) {
	try {
		GlobalShortcut.register(keystroke, onPress).then((taken) => {
			if (!taken)
				console.warn(`the shortcut ${keystroke} is held by another app`);
		});
	} catch (error) {
		console.warn(`${keystroke} is not a keystroke: ${error}`);
	}
}

/** Re-registers both global shortcuts: the picker's, and the window's when it
 * is set. The registered side is what the app binds. */
function bindShortcuts(pickerKeystroke: string, windowKeystroke: string) {
	GlobalShortcut.unregisterAll();
	// The picker's, then the window's, when it is set: the window's shows the
	// main window, one to open it.
	bindShortcut(pickerKeystroke, openPicker);
	if (windowKeystroke) {
		bindShortcut(windowKeystroke, showMainWindow);
	}
}

function Root() {
	// The app looks for a newer version when it starts, quietly: nothing shows
	// when it is up to date, when the check fails, or when the user skipped
	// that version. The user who chose "install updates automatically" gets
	// the update installed as the app quits, without a word.
	effect(() => {
		promptForUpdate({ quiet: true }).catch(() => {});
	});

	// Escape gives the pick up. It is bound here, in the app's root, so it
	// reaches the overlay's window too: a binding made inside a window
	// fires in that window only, and the picker is a window of its own.
	// The binding is made in an effect: one made while the component renders
	// goes away with the component, and the root renders again whenever the
	// overlay opens or closes.
	effect(() => {
		const unbind = keymap.bind(
			"escape",
			() => {
				if (!picking()) return;
				closePicker();
			},
			// The key goes on after the handler runs: the views that take
			// Escape themselves (the shortcut recorders) still hear it.
			{ scope: "app", passThrough: true },
		);
		return unbind;
	});

	// The registered shortcut changes with the setting, and with a keystroke the
	// settings screen registers at once: re-bound here either way.
	effect(() => {
		const pickerKeystroke = pickerShortcut();
		const windowKeystroke = windowShortcut();
		bindShortcuts(pickerKeystroke, windowKeystroke);
		return () => GlobalShortcut.unregisterAll();
	});

	// The tray icon, with the menu that opens the app and the picker. The
	// tray's fate also decides how the app ends without a window: with no
	// tray to come back to, closing the last window must end the app rather
	// than leave a headless process with no way into it. The mode is read as
	// the last window closes, so it moves with the setting, never after.
	effect(() => {
		if (!settings().tray) {
			Tray.set(null);
			Application.setQuitMode("lastWindowClosed");
			return;
		}
		Application.setQuitMode("explicit");
		Tray.set({
			tooltip: "CoolPick",
			icon: trayIcon,
			// A click on the icon shows the app, or hides it when it is in front.
			onClick: () => {
				const win = Window.get("main");
				const shown = win?.state()?.visible ?? false;
				const focused = win?.state()?.focused ?? false;
				if (shown && focused) win?.hide();
				else showMainWindow();
			},
			menu: [
				{
					label: tr("取色"),
					onSelect: openPicker,
				},
				{
					label: tr("显示 CoolPick"),
					onSelect: showMainWindow,
				},
				{
					label: tr("检查更新…"),
					onSelect: () => {
						// Not quiet: the user hears whether there is a newer
						// version, or why there is not.
						promptForUpdate().catch(() => {});
					},
				},
				{ type: "separator" },
				{ label: tr("退出"), onSelect: () => Application.quit() },
			],
		});
		return () => Tray.set(null);
	});

	// The language NSH's own windows speak (the update prompt among them),
	// mirrored from the app's: a named choice sets it, auto leaves NSH to
	// follow the system, which the app's text does the same way.
	effect(() => {
		const choice = settings().language;
		setLocale(choice === "zh" ? "zh-CN" : choice === "en" ? "en" : null);
	});

	// The appearance the app wears: system follows the machine's light and
	// dark, the two named choices override it at once — colorScheme() and
	// every tone() read then repaint the screens.
	effect(() => {
		const t = settings().theme;
		setColorScheme(t === "light" || t === "dark" ? t : "system");
	});

	return (
		<>
			<Window
				id="main"
				title="CoolPick"
				// A fixed window: one size, which the user cannot change.
				defaultSize={{ width: 800, height: 640 }}
				minSize={{ width: 800, height: 640 }}
				maxSize={{ width: 800, height: 640 }}
				resizable={false}
				maximizable={false}
				open={mainOpen()}
				onOpenChange={({ open }) => mainOpen.set(open)}
			>
				<Main />
			</Window>
			<Window
				id={OVERLAY}
				kind="overlay"
				title={tr("取色")}
				defaultSize={{ width: 1280, height: 800 }}
				defaultMode="fullScreen"
				// An overlay takes no pointer and no focus by default: this one
				// follows the pointer and takes the keys that pick and cancel.
				pointerEvents="auto"
				focusable
				activate
				open={picking()}
				onOpenChange={({ open }) => {
					if (!open) closePicker();
				}}
			>
				<Picker />
			</Window>
		</>
	);
}

mount(() => Root());
