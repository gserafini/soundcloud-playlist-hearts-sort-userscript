# SoundCloud Playlist Hearts & Sort

A small Tampermonkey userscript by [Gabriel Serafini](https://github.com/gserafini) that makes browsing big SoundCloud playlists of DJ sets and mixes much easier.

SoundCloud's track-level like button normally appears on hover. This script puts a heart at the front of every track title so you can see your favorites at a glance. A red heart means you've liked the track. Click any heart to use SoundCloud's own like/unlike action.

It also adds four sort buttons above the playlist.

- **Original order** — the playlist creator's sequence, and the default every time you open a playlist.
- **Most played** — highest play count first.
- **Most liked** — highest like count first.
- **Duration** — longest tracks first (↓). Click again for shortest tracks first (↑).

Sorting includes the entire playlist, even when SoundCloud loads its tracks in batches. Long playlists may take a few seconds to load. Exact counts or formatted track durations are shown next to tracks in the sorted views. Tracks with unavailable values go at the bottom in either direction.

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/) for your browser if you don't have it already.
2. **[Install SoundCloud Playlist Hearts & Sort](https://raw.githubusercontent.com/gserafini/soundcloud-playlist-hearts-sort-userscript/main/soundcloud-playlist.user.js).**
3. Confirm the installation in Tampermonkey. If prompted, allow userscripts in your browser's extension details.
4. Open or refresh a SoundCloud playlist, such as [Muloka's Burning Man 2026 collection](https://soundcloud.com/muloka/sets/burning-man-2026).

Tested in Brave and Chromium. The script has no runtime dependencies, requests no special userscript privileges, and uses the GitHub raw URL for updates.

The script is also available from [Greasy Fork](https://greasyfork.org/scripts/611922-soundcloud-playlist-hearts-sort) and [OpenUserJS](https://openuserjs.org/scripts/gserafini/SoundCloud_Playlist_Hearts_Sort). Both listings receive their script source from this repository.

## How it works

The script uses track data SoundCloud already loads and keeps engagement counts and durations in memory. It loads remaining rows through SoundCloud's own scrolling and lazy-loading behavior. It does not transmit account data or send its own API requests. Hearts reflect the site's native like state, and clicks use the existing SoundCloud controls.

Sorting changes the displayed list in your browser. The playlist's saved order and SoundCloud's automatic playback queue follow the creator's sequence.

## Development

The single `soundcloud-playlist.user.js` file runs directly in Tampermonkey. No build step is required.

Develop on `main`. A small GitHub workflow fast-forwards the `master` mirror when `main` changes, allowing the OpenUserJS webhook to publish updates. Leave the mirror branch to the workflow.

The browser tests use a simulated SoundCloud playlist to verify like state, full lazy loading, exact count and duration sorting with stable ties, missing values and both duration directions, and restoration of the original order. Run them with Node.js and npm.

```sh
npm ci
npx playwright install chromium
npm test
```

If needed, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a compatible Chromium executable. The tests launch with Chromium's sandbox enabled.

SoundCloud can change its page markup. If the script stops working, please [open an issue](https://github.com/gserafini/soundcloud-playlist-hearts-sort-userscript/issues).

## License

[MIT](LICENSE)
