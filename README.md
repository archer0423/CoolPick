# CoolPick

A screen color picker for Windows, macOS and Linux, built with
[Native Shell](https://nsh.dev) (NSH) and Rust: the UI is TSX, the screen
capture and the swatch library are Rust.

## What it does

- **Pick a color from anywhere on the screen.** A global shortcut
  (`alt+c` by default) opens a full-screen overlay: a magnified grid follows
  the pointer, with the color's `#RRGGBB`, `rgb()` and `hsl()` values. Click
  to pick, `Ctrl+C` copies, `Esc` cancels.
- **A swatch history, kept in SQLite.** Every pick is recorded and kept.
  Each swatch can be given a name (its alias) and moved into a group.
- **Groups, without a limit.** Named groups collect swatches; deleting a
  group keeps its swatches, ungrouped. The history is searched by color or
  name and filtered by group.
- **Tray icon and launch at login**, each switched on or off in Settings.
  Launch at login is the system's own setting (a `Run` entry on Windows, a
  login item on macOS, an autostart entry on Linux): it works in the
  packaged app, which a development build cannot register.
- **A shortcut that shows the app's window** (off by default), recorded in
  Settings like the picker's: it brings the main window back, opening it
  again if it was closed.
- **The display format on a tab row.** Under the search box, one tab per
  format (HEX, RGB, HSL, HSV, CMYK): pressing one switches every swatch's
  value at once, and keeps the choice. What a copy writes follows the tab.
- **The same group list everywhere.** The add dialog's "Groups" is the same
  chips as a card's foot — a chip joins or leaves the group, the `+` makes a
  new one — so a color is added to its groups the same way a picked one is.
- **An interface font from the system.** Settings' "Interface font" lists
  the families installed on the system (DirectWrite on Windows, Fontconfig
  on Linux, CoreText on macOS) and switches every text of the app to the
  chosen one, at once, without leaving the screen; "System default" gives
  the platform's own back.

## Where things live

```text
App.tsx                 the entry: windows, tray, global shortcut, quit mode
src/App.tsx             the main window: swatches, groups, settings
src/Picker.tsx          the full-screen picker: magnifier, values, keys
src/picker-state.ts     what the main window and the picker share
src/app-text.tsx        the app's Text, with the interface font applied
src/theme.ts            the look, and the color conversions
ext/coolpick-native/
├── Cargo.toml          nsh-core, rusqlite (bundled), windows / xcap
└── src/
    ├── lib.rs          what TSX imports: Screen, Swatches and Fonts
    ├── capture.rs      the screen's pixels, per platform
    ├── fonts.rs        the system's font families, per platform
    └── library.rs      history, groups and settings in SQLite
```

`GroupChips` in `src/App.tsx` is one component for the group lists: the
card's foot and the add dialog's "Groups" pass their own checked test,
join/leave and testIDs.

The data is `coolpick.db` in the platform's per-user data directory
(`%APPDATA%\CoolPick` on Windows, `~/Library/Application Support/CoolPick` on
macOS, `$XDG_DATA_HOME/CoolPick` on Linux).

## Building

Needs Rust with the MSVC toolchain, Visual Studio Build Tools (C++ workload),
and the `nsh` CLI (`irm https://nsh.dev/install.ps1 | iex` on Windows).

```powershell
nsh run          # build and open the app
nsh check        # type-check the TSX against the Rust crate's declarations
nsh test         # the headless UI tests of App.test.tsx
nsh package      # an installable app
```

The Rust tests run in the crate:

```powershell
cd ext/coolpick-native; cargo test
```

## Updates

The app updates itself, from the GitHub Releases of the repository in
`nsh.json`'s `"updater"`. It looks for a newer version when it starts,
quietly: nothing shows when it is up to date, when the check fails, or when
the user skipped that version — and once the user chose "install updates
automatically" in the prompt, the update downloads and installs as the app
quits, without a word. Settings' "Check for Updates" and the tray's
"Check for Updates…" ask the same question out loud.

The prompt is NSH's own window. It renders the release notes with `TextView`,
so the app has to use that component — it does, in Settings, where the notes
of the newer version are shown.

Publishing a release is one command:

```powershell
.\scripts\release.ps1 -Version 1.1.0
```

It takes the repository from the git remote, writes the version and the
source into `nsh.json`, packs the app for Windows, writes the signed update
manifest (`latest.json` and `latest.json.sig`) with `nsh update-manifest`,
and uploads the archive and the manifest as a GitHub Release with `gh`. The
manifest is signed with `keys/update.secret` (kept out of the repository);
its public half is in `nsh.json`, so the app trusts no other manifest.

`nsh.json`'s app id is still a placeholder (`com.example.coolpick`): give
the app an id under a domain you own before releasing it, as apps with one
id share their data.

## Known limits

- The picker's overlay is drawn over the screen; the pixels are captured
  before it opens, so the overlay is never sampled.
- On macOS the first run asks for Screen Recording permission, and on Linux
  Wayland capture goes through the desktop's portal.
