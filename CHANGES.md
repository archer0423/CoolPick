# CoolPick 1.0.0

The first release of CoolPick, a screen color picker built with
[Native Shell](https://nsh.dev) and Rust.

## What it does

- Pick a color from anywhere on the screen with a global shortcut (`alt+c` by
  default): a full-screen overlay follows the pointer with a magnified grid
  and the color's values. Click to pick, `C` copies, `Esc` or the right
  button gives the pick up.
- A swatch history in SQLite, with names and groups.
- A tray icon, launch at login, and a shortcut that brings the window back.
- HEX, RGB, HSL, HSV and CMYK display formats, an interface font from the
  system, and updates from inside the app.

# CoolPick 1.1.0

## 新增与改进

- **取色与连续取色分开**：点击取色后立即关闭窗口；`C` 把颜色存入色板库并
  复制到剪贴板，窗口保留，可以连续取色。
- **界面中文化**：主窗口、取色覆盖层与设置的文案改为中文。
- **取色面板重做**：面板跟随鼠标指针，默认在指针右下方，靠近屏幕边缘时
  自动向左或向上换边。内容精简为放大镜、指针坐标与 HEX 色值：坐标是一条
  白底横条，色值一条以取到的颜色为底，文字按压到的颜色取黑或白。
- **放大镜更干净**：中心像素的描边改为单层 1px，并按底色明暗取黑或白，
  任何颜色上都看得清。
- **设置页微调**：样式调整；「已复制」提示移到色卡右下角。

## 修复

- **更新源指向的 GitHub 仓库名修正为 `archer0423/CoolPick`**。

# CoolPick 1.1.1

## 修复

- **关掉「关闭到托盘」后关窗留下无入口的后台进程**：退出模式原先无条件设为
  `explicit`，托盘关闭时窗口一关进程仍在，却没有任何入口能再回到应用。现退出
  模式跟随该设置：托盘开着仍是显式退出，关掉后最后一个窗口关闭即完全退出程序
  （取色覆盖层也计入，取完色同样如此）。
- **高 DPI 下取色错位**：截屏缓冲的每一行是物理像素，采样时却按显示器的逻辑点
  宽步进——非 100% 缩放下放大镜与 HEX 都会取到偏移后的颜色，200% 时右、下半区
  更是取不到像素而显示为黑。现按缓冲自身的物理行宽索引，越界检查也改用真实
  缓冲长度。
- **退出的分组重启后复活**：旧版每块色板单分组的 `swatches.group_id` 列，其回填
  语句跟着建表每次启动都执行；退出分组只删连接表、不清旧列，重启便把退出的
  分组又灌了回来。现以数据库版本号守卫，回填只执行一次并随即清空旧列，分组
  关系此后只由连接表决定。

# CoolPick 1.2.0

## 新增

- **中英文界面与语言切换**：界面全部文本（含托盘菜单、快捷键提示与错误文案）
  随语言切换。默认「跟随系统」：系统首选语言是中文就说中文，其余一律按英文
  环境；设置页新增「语言」，可显式选中文或 English，选中即全窗口生效。
  顺带修掉几处汉化遗漏：托盘菜单此前只有英文、设置页标题是英文 Settings、
  添加色板的报错是英文。

# CoolPick 1.3.0

## 新增

- **浅色/深色主题与主题切换**：界面颜色改为一套响应式色板，随主题整套换装。
  设置页新增「主题」：默认「跟随系统」（系统深色外观即用深色），可显式选
  浅色或深色，选中即时生效。主窗口、对话框、更新说明、取色面板的坐标条
  都跟着变；色板自身的颜色不受主题影响，色块上的文字始终按亮度取黑或白。
  侧栏的设置与应用图标在深色模式下换用浅描边变体（绿色填充同步提亮）。

# CoolPick 1.3.1

## 修复

- **设置页底部被截断**：设置行没有滚动容器，固定窗口下超出高度的最后几行
  （「关闭到托盘」以下）看不到也够不着。现标题固定在顶部，全部设置行与更新
  说明装入滚动区，可以一路翻到底。
- **选中分组后芯片文字整体偏右**：对勾原先以「✓ 」拼进芯片文字，许多界面字体
  没有这个字形，渲染成只占宽的空白，把分组名顶向右。现改为纯状态表达——勾选
  只换背景为强调色（青绿），不加任何对勾：芯片尺寸稳定，名字位置不变，屏幕
  阅读器与测试按 checkbox 状态而非文本判断。

# CoolPick 1.4.0

## 变更

- **品牌形象换新**：应用与取色入口图标换成变色龙。系统图标（托盘、窗口、打包
  产物，`icon.png` / `icon@x2.png`）用带浅绿圆角底板的 `chameleon_appicon`；
  主窗口侧栏的取色按钮用透明底的 `chameleon_mascot`——配色在深浅两种面板上
  都清晰，该按钮不再需要深色描边变体（`icon-dark.svg` 移除）。设置按钮的
  滑杆图标保持原样，其深浅主题变体（`setting-dark.svg`）不变。
