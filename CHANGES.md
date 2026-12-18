# CoolPick 1.0.0

The first release of CoolPick, a screen color picker built with
[Native Shell](https://nsh.dev) and Rust.

## What it does

- Pick a color from anywhere on the screen with a global shortcut (`alt+c` by
  default): a full-screen overlay follows the pointer with a magnified grid
  and the color's values. Click to pick, `Ctrl+C` copies, `Esc` or the right
  button gives the pick up.
- A swatch history in SQLite, with names and groups.
- A tray icon, launch at login, and a shortcut that brings the window back.
- HEX, RGB, HSL, HSV and CMYK display formats, an interface font from the
  system, and updates from inside the app.
