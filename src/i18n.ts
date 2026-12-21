// The app's two languages. The screens are written in Chinese: those source
// strings are the keys, and EN holds the English for them. The shared Text
// translates its own strings, so static text needs nothing at the call
// sites; what a call site builds (interpolated messages, menu labels, an
// input's placeholder) asks tr() itself. A string EN does not know shows
// its source in either language: right in Chinese, and a visible gap in
// English that the tests are meant to catch.

import { localeSettings } from "nsh";
import { settings } from "./library-state";

/** The two languages the app speaks. */
export type Lang = "zh" | "en";

/** The language the system asks for: the first preferred language the app
 * speaks decides, and any system that speaks neither counts as English. */
function systemLang(): Lang {
	for (const tag of localeSettings().languages) {
		const l = tag.toLowerCase();
		if (l.startsWith("zh")) return "zh";
		if (l.startsWith("en")) return "en";
	}
	return "en";
}

/** The language text shows in. A read inside the rendered text, so a change
 * of the setting or of the system's languages redraws what it covers. */
export function lang(): Lang {
	const choice = settings().language;
	if (choice === "zh" || choice === "en") return choice;
	return systemLang();
}

/** `source`'s text in the language of the moment: its English when EN knows
 * it, the Chinese source otherwise; `{name}` markers filled from `params`. */
export function tr(source: string, params?: Record<string, string | number>): string {
	let text = lang() === "en" ? (EN[source] ?? source) : source;
	if (params) {
		for (const [name, value] of Object.entries(params)) {
			text = text.split(`{${name}}`).join(String(value));
		}
	}
	return text;
}

/** The English of the screens' Chinese. Keys are the source strings, with
 * `{name}` markers where a call site interpolates. */
const EN: Record<string, string> = {
	// The sidebar and the two tabs.
	色板: "Swatches",
	全部: "All",
	未分组: "Ungrouped",
	分组: "Groups",
	设置: "Settings",
	// The swatch screen.
	搜索: "Search",
	添加: "Add",
	"❄❄❄❄❄白茫茫一片真干净❄❄❄❄❄": "❄❄❄❄❄ Nothing picked yet ❄❄❄❄❄",
	已复制: "Copied",
	"已复制: {error}": "Copied: {error}",
	// The add dialog and the prompts.
	添加色板: "Add a swatch",
	"颜色*": "Color*",
	"支持格式: {formats}": "Formats: {formats}",
	别名: "Alias",
	名称: "Name",
	"支持搜索（可选）": "Searched among names (optional)",
	颜色别名: "The color's alias",
	快速添加到分组: "Joins the groups you pick",
	分组名称: "Group name",
	取消: "Cancel",
	确认: "Confirm",
	// A group's menu and its names.
	新建: "New",
	重命名: "Rename",
	删除: "Delete",
	未命名: "Unnamed",
	// The settings, row by row.
	语言: "Language",
	界面文字的语言: "The language the app's text is in",
	跟随系统: "Follow the system",
	主题: "Theme",
	界面颜色的明暗: "How light or dark the screens are",
	浅色: "Light",
	深色: "Dark",
	屏幕取色: "Color picker",
	绑定全局取色快捷键: "The keystroke that opens the picker",
	"打开 CoolPick": "Show CoolPick",
	打开主窗口: "Brings the main window back",
	"录制按键...": "Press keys...",
	"录制按键…": "Press keys...",
	无: "Off",
	界面字体: "Interface font",
	文本显示的字体: "The font every text uses",
	系统默认: "System default",
	关闭到托盘: "Close to tray",
	保持后台静默运行: "Stay running quietly in the background",
	开机启动: "Launch at login",
	开机后立即运行: "Open the app when you log in",
	检查更新: "Check for updates",
	查找最新版本: "Looks for the newest version",
	立即检查: "Check now",
	// What the app says out loud.
	必须填写颜色: "A color is required.",
	"“{value}” 不是颜色：可用 #RGB、#RRGGBB、rgb()、hsl()、hsv() 或 cmyk()。":
		"“{value}” is not a color: give #RGB, #RRGGBB, rgb(), hsl(), hsv() or cmyk().",
	快捷键取消录制: "The shortcut's recording was cancelled",
	"{shortcut} 已被占用": "{shortcut} is held by another app",
	"应用未安装，不支持添加启动项": "The app is not installed: it cannot add a login item",
	拒绝访问启动项: "The login item was denied access",
	拒绝修改启动项: "The login item could not be changed",
	启动项名称太长了: "The login item's name is too long",
	无法命名启动项: "The login item could not be named",
	"设置启动项失败: {code}": "The login item failed: {code}",
	// The tray, where it is spoken.
	取色: "Pick Color",
	"显示 CoolPick": "Show CoolPick",
	"检查更新…": "Check for Updates…",
	退出: "Quit",
};
