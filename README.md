# CoolPick

一款 Linux / macOS / Windows 屏幕取色器，使用
[Native Shell](https://nsh.dev)（NSH）与 Rust 构建：界面是 TSX，屏幕截图与
色板库是 Rust。

## 功能

- **在屏幕任意位置取色。** 全局快捷键（默认 `alt+c`）打开全屏覆盖层：放大镜
  网格跟随鼠标指针，指针旁的面板显示颜色的 `#RRGGBB` 与指针坐标。面板默认在
  指针右下方，靠近屏幕边缘时自动换到另一侧。点击或 `Enter` 取色并关闭窗口；
  `C` 存入色板库并复制到剪贴板、窗口保留，可以连续取色；`Esc` 或右键放弃。
- **保存在 SQLite 里的色板历史。** 每次取色都会被记录，同一个颜色只存一条：
  重复取到会把那条移到最前，名称与分组保持不变。每条色板可命名（别名）、归组，
  并记着取色的位置。
- **色板卡片。** 单击按当前格式复制色值，双击就地改名，指针悬停处出现删除；
  色值以大号字体压在色块上，颜色名与取色时间排在下面。键盘可走遍整个网格：
  方向键移动焦点，`Enter` 复制，`R` 改名，`Delete` 删除。
- **不限数量的分组。** 命名分组收藏色板；删除分组时色板保留，只是不再分组。
  右键分组可新建、重命名、删除，双击分组名就地改名。历史可按颜色或名称搜索，
  并按分组筛选——正筛选着某个分组时取到的颜色会自动加进该分组。
- **托盘图标与开机启动**，各自在设置里开关。托盘图标点击显示或隐藏主窗口，
  菜单里还能直接取色、检查更新与退出。关掉「关闭到托盘」后没有托盘可回，
  最后一个窗口关闭即完全退出应用。开机启动用的是系统的设置
  （Windows 的 `Run` 项、macOS 的登录项、Linux 的自启动项）：只有打包后的应用
  才能注册，开发版不行——所以开关读回的是系统实际的状态。
- **唤出主窗口的快捷键**（默认关闭），在设置里像取色快捷键一样录制，录制中按
  `Esc` 取消：它把主窗口带回来，窗口关掉了就重新打开。
- **标签栏切换显示格式。** 搜索框下方一个格式一个标签（HEX、RGB、HSL、HSV、
  CMYK）：按下即同时切换所有色板的显示值，并记住选择。点击色板复制的内容跟随
  当前标签；取色器复制的总是 HEX。
- **各处一致的分组芯片。** 添加对话框的「分组」与色板卡片底部是同一组芯片
  ——芯片加入或退出分组，`+` 新建分组——所以手动添加颜色与取色后归组的方式
  完全相同。
- **可选的界面字体。** 设置的「界面字体」列出系统已安装的字族（Windows 用
  DirectWrite，Linux 用 Fontconfig，macOS 用 CoreText），选中后整个应用的文字
  立即切换，无需离开当前页面；「系统默认」恢复平台自带的字体。
- **中英文界面。** 应用的文本走共享 `Text`，按当前语言翻译：默认「跟随系统」，
  系统首选中文即说中文、其余一律按英文环境；设置页的「语言」可直接选中文或
  English，选中即生效、无需重启，托盘菜单、提示与错误文案一并跟上。
- **浅色与深色主题。** 界面的全部颜色来自 `theme.ts` 的一套响应式色板：设置页
  的「主题」默认「跟随系统」（系统处于深色外观即用深色），也可直接选浅色或
  深色，选中即整套界面换装。色板自身的颜色不随主题变——色块上的文字按亮度
  取黑或白，深浅两种主题下都看得清；侧栏图标的描边与强调色也会在深色下换成
  更鲜亮的一套。

## 目录结构

```text
App.tsx                 入口：窗口、托盘、全局快捷键、退出模式
App.test.tsx            主窗口的无头界面测试（nsh test）
src/App.tsx             主窗口：色板、分组、设置
src/Picker.tsx          全屏取色器：放大镜、HEX、指针坐标
src/picker-state.ts     主窗口与取色器共享的状态
src/i18n.ts             双语层：中文原文作键、英文词典与语言判定
src/library-state.ts    色板、分组、设置与快捷键注册的共享状态
src/panel-placement.ts  取色面板在指针旁的摆放（含边缘换边）
src/app-text.tsx        应用的 Text，套用界面字体
src/theme.ts            外观与颜色换算
ext/coolpick-native/
├── Cargo.toml          nsh-core、rusqlite（bundled）、windows / xcap
└── src/
    ├── lib.rs          TSX 导入的东西：Screen、Swatches 和 Fonts
    ├── capture.rs      屏幕像素，按平台
    ├── fonts.rs        系统字族，按平台
    └── library.rs      SQLite 里的历史、分组与设置
```

`src/App.tsx` 里的 `GroupChips` 是一个组件管所有分组列表：卡片底部和添加对话框
的「分组」各自传入自己的选中判断、加入/退出与 testID。

数据是 `coolpick.db`，放在系统的用户数据目录里，目录名取自 `nsh.json` 的应用
id（`coolpick.archer0423.io.github`）：Windows 上是
`%APPDATA%\coolpick.archer0423.io.github\coolpick.db`，macOS 与 Linux 上在各自
的 Application Support / `$XDG_DATA_HOME` 下同样的 id 目录里。

## 构建

需要带 MSVC 工具链的 Rust、Visual Studio Build Tools（C++ 工作负载）以及
`nsh` 命令行（Windows 上 `irm https://nsh.dev/install.ps1 | iex`）。

```powershell
nsh run          # 构建并打开应用
nsh check        # 用 Rust crate 的声明对 TSX 做类型检查
nsh test         # 跑 App.test.tsx 的无头界面测试
nsh package      # 打一个可安装的应用
```

Rust 测试在 crate 里跑：

```powershell
cd ext/coolpick-native; cargo test
```

## 更新

应用会自我更新，来源是 `nsh.json` 的 `"updater"` 所指仓库的 GitHub Releases。
启动时它会安静地检查新版本：已是最新、检查失败、或用户跳过了该版本时都不显示
任何东西；用户在提示里选过「自动安装更新」后，更新会在应用退出时下载并安装，
不再打扰。设置里的「检查更新」和托盘的「检查更新…」则是主动询问同一个问题，
并把结果说出来。

更新提示是 NSH 自带的窗口。它用 `TextView` 渲染更新说明，所以应用必须用到这个
组件——设置页正是这样做的，在那里展示新版本的更新说明。

发布只需要一条命令，按变更的性质选 `major` / `minor` / `patch`：

```powershell
.\scripts\release.ps1 patch            # 修复：1.1.0 -> 1.1.1
.\scripts\release.ps1 minor            # 新功能：1.1.0 -> 1.2.0
.\scripts\release.ps1 major            # 破坏性变更：1.1.0 -> 2.0.0
```

新版本号从 `nsh.json` 的当前版本算出（大版本进位并把小版本、修复版本归零，
小版本进位并把修复版本归零，否则修复版本 +1），tag 用 `v<版本>`。发布前脚本会
先在 `CHANGES.md` 里找该版本的 `# CoolPick <版本>` 段落并打印出来请你确认——
段落不存在或为空就直接中止，此时先补 CHANGES 再重跑，仓库不会被改动（连
build 号都不会消耗）。确认后它把版本号与源码写进 `nsh.json`，为 Windows 打包，
用 `nsh update-manifest` 生成并签名更新清单（`latest.json` 与
`latest.json.sig`），再用 `gh` 把压缩包与清单作为 GitHub Release 上传。清单由
`keys/update.secret` 签名（不入库），公钥在 `nsh.json` 里，所以应用不会信任
其他任何清单。加 `-Draft` 先建草稿，加 `-DryRun` 只核对与预览。

## 已知限制

- 取色覆盖层画在屏幕之上；像素在它打开之前就已捕获，因此覆盖层永远不会被采样
  到。
- macOS 上首次运行会请求「屏幕录制」权限，Linux 的 Wayland 下截图走桌面的
  portal。
