# TabManager

A Chromium-browser extension to save sets of tabs, edit and reorder them, and reopen them as a tab group.

## Install

1. Download or clone this repository.
2. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`).
3. Turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder.
4. Pin TabManager from the puzzle-piece menu.

Keep the folder in place. After changing the code, click reload on the extensions page.

## Use

- **Save:** click the icon, pick **This tab**, **This group** or choose tabs, then a new or existing group. A URL already in the group is skipped.
- **Open:** click a group in the popup (you are asked to confirm above 30 tabs).
- **Edit:** click **Edit groups**. Changes save automatically. Drag the handle or use the arrows to reorder tabs, and use the group arrows to reorder groups.
- **Back up:** **Export** writes a JSON file. **Import** adds its groups to yours, skipping any you already have.
- **Shortcut:** assign one at `brave://extensions/shortcuts`.

## Privacy

Everything stays in your browser's local extension storage. TabManager makes no network requests and has no access to page contents. Incognito tabs are never offered for saving.

## Limits

- Data is local to one browser profile and is not synced.
- `javascript:` and `data:` URLs are not opened. Some internal pages and `file:` URLs may be refused by the browser.

## License

TabManager is released under the [MIT License](LICENSE).