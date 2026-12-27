# To try on a Mac

The macOS side of `bloodtype.os` was written without a Mac: it compiles for `aarch64-apple-darwin` and
its pure parts are tested on Linux. On a Mac it has so far been seen to build, open, draw and list the
apps with their icons; the rest has only been read through. Try each line once and strike it off.

Build the probe, one command for each thing (the terminal it runs from is what macOS asks about, so
grant the permissions to that terminal):

```sh
blood build bloodtype.os.probe.main -o /tmp/probe
```

First of all, that it links: the build names several frameworks and one undocumented symbol
(`_AXUIElementGetWindow`).

## Apps and files

- With favorites pinned, summon the launcher and hold ⌘. Check the lower-right badges,
  click a favorite and try ⌘1. With no favorites check that ⌘1 runs nothing. Try Ctrl-N,
  ↓ and typing during the opening motion, then Esc twice. Check for a blurred rectangle
  below the pill on the desktop.

- `/tmp/probe apps`: every app once, with localised names and bundle ids; Finder and Settings are there.
- `/tmp/probe icon /Applications/Safari.app`: finds a picture. In the app, colours and edges look right.
- `/tmp/probe launch /System/Applications/TextEdit.app ~/some.txt`, `open https://…`, `reveal ~/some.txt`.
- `/tmp/probe path`: the same `PATH` as a new terminal window.
- `/tmp/probe find notes`: under a second; nothing from `~/Library`. `complete ~/Do`, `info ~/Documents`.
- `/tmp/probe finder` with files selected: macOS asks once to control Finder, then lists them.
- `/tmp/probe trash ~/junk.txt`: Finder's Put Back works.
- `/tmp/probe facts PATH`: `system` for `/System/Applications/Chess.app`, `locked` for a file locked in Get
  Info. `instances /Applications/X.app` lists a running app, menu bar ones too. `show-info PATH` opens Get Info.
- The open dialog (`Files.pick`) needs the app's own loop, so only the app can show it: it comes up in
  front of the launcher, the app still draws behind it, Cancel gives nothing. The launcher stays, and
  typing goes to it at once when the dialog closes.
- The app's own icon is clear, not static, in System Settings > Privacy & Security > Input Monitoring.

## Shortcuts, pasting, clipboard

- `/tmp/probe hotkeys cmd+alt+j f5 cmd+space`: presses of the first two arrive from any app; ⌘Space is
  refused while Spotlight has it, with the words about System Settings, and works once Spotlight's is
  unticked.
- `/tmp/probe front`, `running`, `activate PID`, `quit PID`.
- Accessibility: `trusted` says false, `access` opens the page; after granting, `trusted` says true.
- `/tmp/probe paste PID hello` types into TextEdit; `sleep 3; /tmp/probe expand 4 hello` with the caret
  after four characters replaces them, and the clipboard has what it had.
- `sleep 3; /tmp/probe selected` with text selected.
- `/tmp/probe watch-clip 30`: text, Finder files and a screenshot (⌃⇧⌘4) each show once; a password
  copied from a password manager doesn't.
- `copy-image FILE.png`, `save-image OUT.png`, `copy-files A B` then paste in Finder.
- Copy a screenshot and a Finder selection, restart, then use Clipboard History (⇧⌘V)
  to paste the image into Notes and the files into a different Finder folder. Move one
  source file and check that Paste reports the missing file and Copy Paths still works.
- `Login`: only from the app bundle (`login on` from the probe says `NeedsApp`). On, off, and turned off
  in System Settings → Login Items.

## Windows and menus

- `/tmp/probe windows`, `screens` (with two displays of different heights: `visible` leaves out the menu
  bar and Dock on each), `left-half PID`, `fullscreen PID` twice.
- A window with a smallest size (System Settings) ends up inside the screen.
- `/tmp/probe menus PID` lists shortcuts as the menus draw them; `menu PID File "New Window"` runs one.

- Window Management: halves, quarters, thirds, next display and the resize commands land where they say, the
  same command again cycles, and Restore puts the window back. Try one app that resists (Terminal snaps to
  whole characters).

## The window in front, as context

`sleep 3; probe window` (`libs/os/probe`) prints what is read from the app you switch to, and how long it took.

- Mail, Notes, TextEdit: title, text in reading order, the selection, the field you type in.
- Safari, Chrome, Firefox: `url` is the page's address and `text` the page, not the tabs and toolbar.
  Chrome may take up to two seconds the first time; its windows still animate and tile afterwards.
- Slack, VS Code (Electron): text comes, also the first time.
- A password field on a web page and in a native app: its contents appear nowhere. 1Password is refused.
- Ask About This Window from the launcher and from a hotkey: a chip named after the window, a click on it
  opens the text, ⌫ removes it, nothing is sent before ↵.
- Demo Draft a Reply (`scripts/build-app.sh --install --demos`) with a hotkey: the reply lands in the app you were in.
- Without Accessibility: it says so and System Settings opens at the list.

## System actions

- `/tmp/probe system lock` locks at once with no permission. It calls a private function through
  `osascript`'s JavaScript; if it falls back to ⌃⌘Q, macOS asks about System Events.
- `system toggle-dark-mode`, `toggle-hidden-files`, `show-desktop`, `volume-up`, `toggle-mute`,
  `empty-trash` (also when empty), `eject-all`, `sleep-displays`, `screen-saver`; last `sleep`.

## Typing, the Hyper key, changes

- `/tmp/probe typing ';sig'`: says so when `;sig` is typed in any app; a click in between forgets it;
  accents and emoji don't break it. Typing never lags.
- `/tmp/probe grants`, then `hyper caps-lock escape 60` (it ends itself after 60 seconds): Caps Lock+J
  reaches an app as ⌃⌥⇧⌘J, a tap is Escape, Caps Lock's light stays off, and
  `hidutil property --get UserKeyMapping` is as before once it ends. Again with `left-control nothing 60`.
- Kill the probe while it runs: Caps Lock is F18 until the next start clears it. A normal quit of the app
  gives it back.
- `/tmp/probe changes system` (lock, sleep, start and quit an app), `changes power` (pull the plug),
  `changes network` (Wi-Fi off).
- `/tmp/probe folders ~/some/folder 30`, then save, rename and delete files in it: each path is said once.
- With the launcher hidden for ten minutes, a shortcut still answers at once (`stay_responsive`).

## Calendar and camera

These work only from the app bundle, whose `Info.plist` must have `NSCalendarsFullAccessUsageDescription`,
`NSCalendarsUsageDescription`, `NSCameraUsageDescription` and `NSAppleEventsUsageDescription`.

- Calendar: the question comes once; the events match Calendar's, repeating and all-day ones too; an
  edit in Calendar shows by itself; the attendees' answers and the account are right.
- Camera: the question comes once; the preview starts with video, not black; another camera can be picked;
  the light goes out when the preview closes; a photo has the right colours and way round.

## The app itself

`scripts/build-app.sh --install` makes and opens `Blood Type.app`.

- It builds, signs and opens; no Dock icon, not even for a moment, and no Blood Type menu
  bar; fonts, icons and plugins are there (they come from the bundle's `Resources`).
- `scripts/clear-permissions.sh`: Blood Type is gone from the Input Monitoring list, not just off.
- A bare `bloodtype` in a terminal opens the app and returns, and Accessibility names Blood Type,
  not the terminal. `bloodtype status` answers.
- ⌥Space opens and closes the panel. While another app holds it, `bloodtype hotkeys list` says so.
- With two displays, the panel opens on the one the mouse is on, a little above the middle, or where it was
  last dropped there; over full-screen apps too. It never shows on the other display first, and is sharp on both
  when one is Retina and the other isn't.
- Settings → General → Show on: "Screen with active window" follows the window in front, wherever the mouse is, and
  goes by the mouse with only the desktop in front; "Main screen" is the one with the menu bar in System Settings →
  Displays. `sleep 3; /tmp/probe front-window` prints that window's place and how long finding it took.
- Escape, a click elsewhere and the hotkey each close it, and typing goes on in the app it came from. The
  same the first time after opening Blood Type from Finder, when Blood Type itself is the app in front.
- ⌘Q, ⌘W, ⌘H and ⌘M in the launcher don't quit, close or hide anything. ⌘A, ⌘C, ⌘X, ⌘V and ⌘Z work in its
  fields, and an input method (Japanese, or ⌥E then E) composes in place.
- ⌘, opens Settings in front with the keyboard, a Dock icon and a menu bar. Clicking another app leaves it
  open; ⌘, again brings it forward. Closing it takes the Dock icon away and gives the keyboard back, and
  the launcher still opens on every Space and over full-screen apps after that.
- With Settings open, ⌘Q quits Blood Type, as does Quit in the Dock's menu. Logging out isn't held up by it.
- Emoji & Symbols: ❤️ ☺️ ☝️ ©️ 1️⃣ are in colour (they came out grey), and symbols such as → ⌘ are still plain text.
- ↵ on something that pastes (a snippet, an emoji): it lands in the app behind. Without Accessibility it is
  copied, the HUD says so, and System Settings opens at the list.
- Dragging the search bar shows dashed guides on that screen; near one the panel snaps and the line
  turns solid. Escape puts it back.
- Open Camera: the panel stays while macOS asks, and has the keyboard again after Allow and after Don't Allow
  (`tccutil reset Camera app.bloodtype.BloodType` makes it ask again); ⌘⇧S lists the cameras; ↵ puts a photo in Pictures; the light goes out when the
  view closes, when Blood Type quits, and when it closes while the camera is still starting.
- Uninstall Application (⌘K on an app, try it on one you can spare): the list has its files with sizes and
  icons, an App Store app is locked and says why, a click checks and unchecks. After the question a
  running app quits, everything checked is in the Trash with Put Back, and the app leaves the list. A folder's
  size agrees with Finder's Get Info.
- System Settings pages: `scripts/check-settings-pages.sh` opens each one and asks whether it was right. Take
  the wrong ones out of `plugins/system-settings/pages.js`. ⌘K on an app → Notification Settings opens that
  app's page under Notifications (the script tries Notes).
- Save Diagnostic Capture shows its file in Finder.
- On macOS 15 it crashed as it drew its first picture (`scripts/smoke-app.sh`, December 23, 2026): macOS threw an
  exception on a worker's call. The same build is fine on 26, so 26 is what the README and the cask ask for.

- `bloodtype preview` from the installed app prints four PNG paths in a few seconds, with no Dock icon, window
  or question from macOS; asking Quick AI to make a small plugin with a view has it look at the picture.

## Theme shaders and effects

- Dead Air: the tape effect and red glow, in the launcher and Settings.
- A theme with its own `.wgsl` file, and one with a shader on `search`, `picked` or `bar` alone.
- The window's corners and shadow stay as they are with a shader on.

## MCP servers' icons

- `@` in the launcher, against the real OpenCode: Gmail and Google Calendar have their marks, a server at a
  website of its own has that site's icon a moment later, and one that runs on the Mac keeps the `@`. So far
  only seen with a stand-in for OpenCode and a stand-in website.
