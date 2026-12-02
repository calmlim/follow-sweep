# FollowSweep

![FollowSweep brand artwork](public/images/followsweep-sweep.webp)

FollowSweep is a Chrome and Firefox extension for cleaning up your X followers and following lists. Set your own rules, preview which accounts match, and pause long cleanups to continue later.

关注清理助手支持按规则整理 X 的粉丝和关注列表，可以先试运行，也可以暂停后继续清理。

## Features

- **Adjustable rules** – Configure thresholds for followers, following count, post count, username patterns, bio text, and more.
- **Dry run** – Preview which accounts would be removed without making changes.
- **Pause and resume** – Save progress locally by list owner, list type, and run mode. Reopen the same list to resume with the saved rules. The extension scrolls through the list and skips accounts already processed for that task.
- **Choose a starting point** – Start at the top to save a checkpoint, or start from the first visible account for a run without a checkpoint.
- **Blacklisted countries** – Optionally exclude accounts by location.
- **Popup and side panel** – Use the header button to switch views. The toolbar icon remembers your choice.
- **Chrome and Firefox** – Build for either browser from the same codebase.
- **Localized interface** – The extension follows your browser’s display language. English and Simplified Chinese are available, with English as the fallback.

The cleanup scripts still use English labels on X for some actions. Keep X’s display language set to English when running a cleanup.

## Installation

1. **Prerequisites:** Node.js 22 and [Yarn](https://yarnpkg.com/). A [.nvmrc](.nvmrc) file is included for Node version management.
2. **Install and build:**
   ```bash
   yarn install
   yarn build:chrome   # or yarn build:firefox
   ```
3. **Load the extension:**
   - **Chrome:** Open `chrome://extensions`, enable "Developer mode", click "Load unpacked", and select the `dist_chrome` folder.
   - **Firefox:** Open `about:debugging`, click "This Firefox", "Load Temporary Add-on", and select the manifest inside the `dist_firefox` folder.

## Development

- **Chrome:** `yarn dev` or `yarn dev:chrome` – runs the extension with hot reload.
- **Firefox:** `yarn dev:firefox` – runs the extension with hot reload for Firefox.

For more on contributing and conventions, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Project structure

- `src/pages/background` – Service worker (background script).
- `src/pages/content` – Content scripts that run on X (twitter.com / x.com).
- `src/pages/options` – Options page for settings and rules.
- `src/pages/popup` – Extension popup UI.
- `src/data` – Shared data (e.g. country lists).
- `src/types` – TypeScript types for the extension.

## License

This project is licensed under the MIT License – see [LICENSE](LICENSE).

## Acknowledgments

FollowSweep is based on [X Bot Remover](https://github.com/vanrohan/xbotremover) by [vanrohan](https://github.com/vanrohan). The original project uses [vite-web-extension](https://github.com/JohnBra/vite-web-extension) by [JohnBra](https://github.com/JohnBra) (MIT).

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.
