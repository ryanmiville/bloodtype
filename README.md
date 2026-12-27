# Blood Type

> [!CAUTION]
> **This is experimental personal software.** I build it for myself. You are free to use it, but I make no guarantees or promises about anything: it may break or change at any time, and there may be no support or fixes. Use it at your own risk.

A fast keyboard launcher for macOS, in the spirit of Raycast, written in [Blood](https://github.com/anomalyco/blood) and extended with JavaScript plugins that run on [Psychoscript](https://github.com/anomalyco/psychoscript).

Press **⌥Space** to summon Blood Type. On macOS the search bar opens with up to four favorites beside it. Hold **⌘** to see their shortcuts, or press **⌘1** through **⌘4** directly. **Tab** opens Quick AI.

Type to search or press **↓** or **Ctrl-N** to browse. **↵** runs the selected row and **⌘K** lists its actions. Hold **⌘** in the list to see **⌘1** through **⌘9** beside the first nine results. **Esc** clears the search and folds the list back into the bar in compact mode. Press it again to dismiss.

To open directly into the full list, turn off **Settings → General → Start with compact search** or run `bloodtype window compact off`.

It finds apps, files and commands, answers math, units, dates and currencies as you type, and comes with plugins for clipboard history, emoji, snippets, quicklinks, window management, your calendar, system actions and the pages of System Settings. Quick AI answers through your own [OpenCode](https://opencode.ai), and can use the launcher itself. The tools of your MCP servers there run from the launcher too, with no model (**Search MCP Tools**, or `@linear`). An answer that used them can be kept as a command (⌘K → **Save as Command**), which can have the model answer again from fresh data.

In **Search MCP Tools**, pick a tool and press **⇧⌘P** to pin it as a command. Find it by name in root search, press **Tab** to fill its required arguments and **Return** to run it. For example, pin Platelet’s **Append To Note** and type the text right beside the search. The server uses the open note when you leave the optional note name out.

Up to three required text, number or choice fields fit inline. For structured inputs or more fields, the command opens a form. To supply optional values, open the original tool in **Search MCP Tools**. **Pin with These Values** on a result keeps those values for next time.

## Clipboard History

Press **⇧⌘V** to search text, images and Finder selections. **⌘P** filters by type, including links, email addresses and colors. **Return** pastes the selection, **⌘C** copies it and **⌘Y** opens Quick Look for images and files.

Screenshots and copied pictures are saved locally as PNGs up to 32 MiB each. Unpinned images share 256 MiB. On a Mac, **⇧⌘T** copies text from a saved image. Turn on **Search text in images** in the plugin’s preferences to index words from newly copied pictures on this Mac.

Copying files or folders in Finder keeps the first 32 paths together, including any image files. If a file moves, **Copy Path** still gives you its old location. Deleting the entry leaves the originals alone.

## Install on a Mac

You need Apple Silicon and macOS 26 or later. With [Homebrew](https://brew.sh):

```sh
brew install --cask ryanmiville/tap/blood-type
```

That puts `Blood Type.app` in `/Applications` and the `bloodtype` command on your `PATH`. Open the app once to start it. To update, run `brew update && brew upgrade --cask blood-type`; to remove it, `brew uninstall --cask blood-type` (with `--zap`, your settings go too).

### Or build it from source

This also needs the Xcode Command Line Tools (`xcode-select --install`).

```sh
# Blood, once
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh --version 0.0.19
export PATH="$HOME/.blood/bin:$PATH"

# Blood Type
git clone https://github.com/ryanmiville/bloodtype
cd bloodtype
scripts/build-app.sh --install
```

That builds `Blood Type.app`, puts it in `/Applications`, links the `bloodtype` command and opens the app. To update, run `git pull && scripts/build-app.sh --install`. Add `--demos` to include the demo plugins. Keep one copy or the other: before switching to Homebrew, quit Blood Type and delete the app and the `bloodtype` link. Your settings stay.

### Permissions

macOS asks for Accessibility and Input Monitoring when something first needs them: pasting, text expansion, window management, the Hyper Key. Grant them to **Blood Type**. When upgrading from an ad hoc build to the first signed Homebrew release, you may need to remove Blood Type from those lists in System Settings and add it again. Later signed upgrades should keep your grants. Avoid running `scripts/clear-permissions.sh` after upgrades: it resets every grant.

`scripts/release.sh` checks the bundle ID and signing certificate for both local and GitHub builds. On a new release Mac, import the original backup with `scripts/signing-cert.sh import <bloodtype-signing.p12>`. Keep that backup and its password safe: GitHub's `BLOODTYPE_SIGN_P12` (base64) and `BLOODTYPE_SIGN_P12_PASSWORD` secrets cannot be downloaded. This self-signed certificate provides a stable identity without Apple notarization. Local `scripts/build-app.sh --install` builds without a certificate still sign ad hoc and clear permissions.

Some of the macOS side has not been tried on a Mac yet: [`docs/mac-check.md`](docs/mac-check.md) lists what.

## Drive it from the command line

Every launcher action is also a command:

```sh
bloodtype open term          # summon the launcher with "term" typed
bloodtype search slack       # rank as one keystroke does, without opening it
bloodtype run app:com.apple.Safari
bloodtype hotkeys bind plugin:emoji.search cmd+ctrl+space
bloodtype --json status      # any command answers JSON with --json
```

All of them: [`docs/cli.md`](docs/cli.md) or `bloodtype help`.

## Write a plugin

A plugin is a folder with a `plugin.toml` and some JavaScript. Yours go in `~/Library/Application Support/Blood Type/plugins/<id>/`, and **Reload Plugins** picks up edits. Or ask Quick AI to write one.

Start with [writing a plugin](docs/writing-a-plugin.md); the [API reference](docs/api.md) has every service. [`plugins/quicklinks`](plugins/quicklinks) is a small, complete example.

## Make it look different

Settings → Appearance has the built-in themes and an editor. A theme is a TOML file of colours, shapes and type, and can put WGSL shaders and effects on any part of the window: [`docs/themes.md`](docs/themes.md).

## Work on it

```sh
scripts/deps.sh                                  # Blood's own packages, into pkg/
blood check app
blood test libs/launcher                         # or any other package
blood build bloodtype.main -o build/bloodtype
build/bloodtype --resources resources            # run it
build/bloodtype --resources resources --snap out.png --scene open   # draw it into a file
```

[`AGENTS.md`](AGENTS.md) has the rules and [`ARCHITECTURE.md`](ARCHITECTURE.md) where code goes. Run `scripts/guardrails.sh` before pushing. It also builds and runs on Linux, which is how it is developed without a Mac at hand: that needs Clang 19 (`BLOOD_CC=clang-19`), a Vulkan driver, wgpu-native, and the Wayland, XCB and HarfBuzz development packages.

## License

[MIT](LICENSE). What others made is under licences as free, kept beside it:

- [`libs/search/readings.blood`](libs/search/ANY-ASCII-LICENSE) holds [any_ascii](https://github.com/anyascii/anyascii)'s table of how other scripts read in Latin letters (ISC).
- [`looks/fx`](looks/fx/LICENSE) holds rune-fx's shaders, and [`libs/fx`](libs/fx) its other half (MIT).
- File search ([`libs/os/files.blood`](libs/os/NANOLIGHT-LICENSE), [`libs/launcher/lookup.blood`](libs/launcher/lookup.blood)) follows [Nanolight](https://github.com/justrach/nanolight) (MIT).
- Icons are [Lucide](https://lucide.dev) ([ISC](resources/lucide/LICENSE), some MIT from Feather), fonts are under the [SIL Open Font License](resources/fonts), the marks of Google's apps ([`resources/brands`](resources/brands)) are from [Simple Icons](https://simpleicons.org) (CC0; the trademarks are Google's), and emoji data under the [Unicode License](plugins/emoji/UNICODE-LICENSE.txt).
