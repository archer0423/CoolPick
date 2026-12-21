# CoolPick

一款 Linux / macOS / Windows 屏幕取色器，使用
[Native Shell](https://nsh.dev)（NSH）与 Rust 构建：界面是 TSX，屏幕截图与
色板库是 Rust。

## 功能

- **在屏幕任意位置取色。** 全局快捷键（默认 `alt+c`）打开全屏覆盖层：放大镜
  网格跟随鼠标指针，指针旁的面板显示颜色的 `#RRGGBB` 与指针坐标。面板默认在
  指针右下方，靠近屏幕边缘时自动换到另一侧。点击取色即关闭窗口，`C` 则把颜色
  存入色板库并复制到剪贴板、窗口保留，可以连续取色，`Esc` 或右键取消。
- **保存在 SQLite 里的色板历史。** 每次取色都会被记录并保留，每个色板可以命名
  （别名）并归入分组。
- **不限数量的分组。** 命名分组收藏色板；删除分组时色板保留，只是不再分组。
  历史可按颜色或名称搜索，并按分组筛选。
- **托盘图标与开机启动**，各自在设置里开关。关掉「关闭到托盘」后没有托盘可回，
  最后一个窗口关闭即完全退出应用。开机启动用的是系统的设置
  （Windows 的 `Run` 项、macOS 的登录项、Linux 的自启动项）：只有打包后的应用
  才能注册，开发版不行。
- **唤出主窗口的快捷键**（默认关闭），在设置里像取色快捷键一样录制：它把主窗口
  带回来，窗口关掉了就重新打开。
- **标签栏切换显示格式。** 搜索框下方一个格式一个标签（HEX、RGB、HSL、HSV、
  CMYK）：按下即同时切换所有色板的显示值，并记住选择。复制的内容跟随当前标签。
- **各处一致的分组芯片。** 添加对话框的「分组」与色板卡片底部是同一组芯片
  ——芯片加入或退出分组，`+` 新建分组——所以手动添加颜色与取色后归组的方式
  完全相同。
- **可选的界面字体。** 设置的「界面字体」列出系统已安装的字族（Windows 用
  DirectWrite，Linux 用 Fontconfig，macOS 用 CoreText），选中后整个应用的文字
  立即切换，无需离开当前页面；「系统默认」恢复平台自带的字体。

## 目录结构

```text
App.tsx                 入口：窗口、托盘、全局快捷键、退出模式
src/App.tsx             主窗口：色板、分组、设置
src/Picker.tsx          全屏取色器：放大镜、HEX、指针坐标
src/picker-state.ts     主窗口与取色器共享的状态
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

发布只需要一条命令：

```powershell
.\scripts\release.ps1 -Version 1.1.0
```

它从 git remote 取出仓库地址，把版本号与源码写进 `nsh.json`，为 Windows 打包，
用 `nsh update-manifest` 生成并签名更新清单（`latest.json` 与
`latest.json.sig`），再用 `gh` 把压缩包与清单作为 GitHub Release 上传。清单由
`keys/update.secret` 签名（不入库），公钥在 `nsh.json` 里，所以应用不会信任
其他任何清单。

## 已知限制

- 取色覆盖层画在屏幕之上；像素在它打开之前就已捕获，因此覆盖层永远不会被采样
  到。
- macOS 上首次运行会请求「屏幕录制」权限，Linux 的 Wayland 下截图走桌面的
  portal。
