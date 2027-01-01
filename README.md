# Watch Together

A small, cozy watch room for watching a video in sync with other people.

One person creates a room and shares the link. The host loads a YouTube video or a direct MP4, WebM, or MKV link and controls playback — play, pause, skip, seek — and everyone else in the room follows automatically. Each person keeps their own volume and fullscreen.

There is no database and no custom server. The site is a static Next.js export, and [Ably](https://ably.com) Pub/Sub carries the playback state between browsers in real time.

**Live demo:** https://amirmasoudabedi.github.io/Watch-Together/

## Features

- Create a room with one click and share it with a link — no accounts, no sign-up
- YouTube links: `watch`, `shorts`, `live`, `embed`, and `youtu.be` URLs
- Direct video file links: MP4, WebM, and MKV
- Host-controlled playback that guests follow automatically, with drift correction
- A simple control bar under the video:
  - Play / pause
  - Skip back / forward 10 seconds
  - Progress bar with elapsed and total time (`m:ss`, or `h:mm:ss` for long videos)
  - Volume slider and mute, remembered between visits
  - Fullscreen
- Click the video itself to play or pause (host)
- Keyboard shortcuts (see below)
- Live connection status, participant avatars with a host badge, and optional display names
- Floating emoji reactions everyone in the room can send
- Simple room chat with join/leave notes — nothing is stored, messages live only while you're in the room
- Playlist: anyone can suggest a video, the host accepts or denies it, then plays from the queue (auto-plays the next one when a video ends); YouTube items show their real title and thumbnail
- Two fullscreen modes: with controls and chat, or video only (nothing else on screen)
- Ambient glow around the screen that matches the video's colors (sampled live for file videos, from the thumbnail for YouTube)
- Chat typing indicator ("Sara is typing…")
- Co-hosts: the host can make other people co-hosts from the people row — they get full playback and playlist control beside the main host
- Installable PWA: add it to your home screen / desktop and it opens like an app (an **Install app** button appears in the header when your browser supports it)
- Warm, dark "cozy cinema" interface with [Feather icons](https://feathericons.com)
- Fully static: deploy it to GitHub Pages, Netlify, or any static host

## How to use

### As the host

1. Open the site and click **Create room**.
2. Click **Copy link** and send the room link to whoever you want to watch with.
3. Paste a YouTube or direct video URL into the **Video URL** field and click **Load**.
4. Press play. Guests follow your playback automatically.
5. Keep your tab open — you are the host, and the room follows your player. Reloading the page resets the video state.

### As a guest

1. Open the room link you received, or paste it (or just the room ID) into **Join a room** on the home page.
2. Wait for the host to load a video. Playback then follows the host.
3. Your volume, mute, and fullscreen are yours — they don't affect anyone else.
4. Set your name in the **Your name** field so others see who you are, use the reaction buttons under the video to float an emoji over the screen for everyone, and chat in the panel next to the video.
5. If your browser blocks sound from starting automatically, click **Enable playback** once.

### Controls

| Control | Who | What it does |
| --- | --- | --- |
| Play / pause button | Host | Starts or pauses the video for everyone |
| Skip −10s / +10s | Host | Jumps back or forward 10 seconds for everyone |
| Progress bar | Host | Drag to seek; the seek is sent when you release |
| Click on the video | Host | Play / pause (or enables playback if the browser blocked it) |
| Volume slider / mute | Everyone | Your own volume only; saved in your browser |
| Fullscreen | Everyone | Fullscreen with the control bar included |

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` or `K` | Play / pause (host) |
| `←` or `J` | Back 10 seconds (host) |
| `→` or `L` | Forward 10 seconds (host) |
| `F` | Fullscreen with controls and chat |
| `Shift+F` | Video-only fullscreen |
| `M` | Mute / unmute |

Shortcuts are ignored while you are typing in a text field.

## Supported video links

**YouTube** — any of these shapes, with a valid 11-character video ID:

```text
https://www.youtube.com/watch?v=VIDEO_ID
https://youtu.be/VIDEO_ID
https://www.youtube.com/shorts/VIDEO_ID
https://www.youtube.com/live/VIDEO_ID
https://www.youtube.com/embed/VIDEO_ID
```

Some videos have embedding disabled by their owner; those cannot play here.

**Direct files** — an `http(s)` URL whose path ends in `.mp4`, `.webm`, or `.mkv` (query strings are fine, so signed links work):

```text
https://example.com/movie.mp4
https://example.com/movie.webm?token=...
https://example.com/movie.mkv
```

The file must be playable by the browser as-is. The app does not convert or re-encode video, and MKV support depends on the browser and the codecs inside the file. If the site is served over HTTPS, the video link must be HTTPS too, or the browser will block it as mixed content.

## Run it locally

### Requirements

- Node.js 22.18 or newer
- A free [Ably](https://ably.com) account and app

### Setup

1. In Ably, create an app and an API key with **publish**, **subscribe**, and **presence** capabilities, restricted to the `watch:*` channels.
2. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/AmirmasoudAbedi/Watch-Together.git
   cd Watch-Together
   npm install
   ```

3. Copy `.env.example` to `.env.local` and put your key in it:

   ```bash
   cp .env.example .env.local
   ```

   ```text
   NEXT_PUBLIC_ABLY_KEY=your-ably-api-key
   ```

4. Start the dev server and open http://localhost:3000

   ```bash
   npm run dev
   ```

5. Create a room, copy its link, and open it in another browser or device to test the sync.

> The key is a public browser key (see [Security model](#security-model)). Use a dedicated key limited to `watch:*` channels — never a root key with full account access.

### Test on a phone over Wi-Fi

A `localhost` link only works on the device that created it. To test with a phone on the same Wi-Fi:

1. Find your PC's Wi-Fi IPv4 address (`ipconfig` on Windows, e.g. `192.168.1.20`).
2. On the PC, open the app through that address: `http://192.168.1.20:3000`
3. Create the room there and copy the link — it will contain the LAN address, so the phone can open it.

For a more reliable phone test, serve the production build instead of the dev server (no Next.js development WebSocket in the way):

```bash
npm run build
npm run preview
```

Then open the Wi-Fi address on both devices and create a new room there. Set `NEXT_PUBLIC_ABLY_KEY` in `.env.local` before building, and rebuild after changing it or the app code.

## Deploy

The app builds to a fully static site in the `out` directory:

```bash
npm run build
```

Room links use a query parameter (`?room=...`), so no rewrite rules are needed on any static host.

### GitHub Pages

This repository deploys automatically with GitHub Actions (`.github/workflows/deploy.yml`) on every push to `main`.

To set up your own copy:

1. In your repository, go to **Settings → Secrets and variables → Actions** and add a secret named `NEXT_PUBLIC_ABLY_KEY` with your Ably key.
2. Go to **Settings → Pages** and set the source to **GitHub Actions**.
3. Push to `main`. The workflow builds the site and deploys it.

The workflow builds with `NEXT_PUBLIC_BASE_PATH=/Watch-Together` because GitHub Pages serves project sites from a subpath. If you rename the repository, update that value in `.github/workflows/deploy.yml` to match the new name. If you deploy to a root domain instead, leave the base path empty.

### Netlify

Connect the repository to Netlify and set `NEXT_PUBLIC_ABLY_KEY` in the site's environment variables before building. The included `netlify.toml` already sets the build command (`npm run build`) and publish directory (`out`).

### Anywhere else

Run `npm run build` and serve the `out` directory with any static file server or host. Remember that `NEXT_PUBLIC_*` variables are embedded at build time, so rebuild after changing them.

## How it works

```text
Host browser ──publish playback snapshot──▶ Ably channel "watch:<room-id>" ──▶ Guest browsers
Guest browser ──request state─────────────▶ Ably channel "watch:<room-id>" ──▶ Host replies with snapshot
```

- **Rooms** are identified by an unguessable UUID in the URL query string (`?room=<uuid>`). There is no room list and nothing is stored anywhere — a room exists only while people are connected to its Ably channel.
- **Host role:** when you create a room, your tab remembers that it is the host in `sessionStorage`. Your presence entry on the channel is marked as host, and guests only accept playback state from the host's connection.
- **Sync:** the host publishes a playback snapshot — video source, playing or paused, position, timestamp, and a revision number — on every action (load, play, pause, skip, seek) and again every 3 seconds. Guests also request the current state when they join and every 3 seconds, and the host replies directly to them.
- **Drift correction:** a guest compares its own player position with where the host's snapshot says it should be (extrapolating from the snapshot timestamp, capped at 10 seconds to tolerate clock differences). If they differ by more than 0.8 seconds, or the play state differs, the guest seeks and plays/pauses to match. Snapshots with an older revision than the last one applied are ignored.
- **Presence:** Ably Presence tracks who is in the room, which powers the participant count and tells guests who the host is. If the host disconnects, guests wait; when a host reconnects, they pick the state back up.
- **Players:** YouTube videos play through the YouTube IFrame API; direct files play through a native `<video>` element. Both sit behind one small interface (`read`, `apply`, `setVolume`), so the sync logic doesn't care which kind of video is loaded.

### Project structure

```text
app/
  page.tsx      Home screen: create a room or join with a link/ID
  room.tsx      The room: Ably connection, presence, sync, and controls
  player.tsx    YouTube IFrame + native <video> behind one interface
  icons.tsx     Inline Feather icons (no icon dependency)
  globals.css   All styling, cozy cinema theme
  layout.tsx    Page shell and metadata
lib/
  video.ts      Video URL parsing, snapshot validation, position math
  id.ts         UUID generation (with a fallback for LAN HTTP)
tests/
  id.test.mjs     Room ID generation tests
  video.test.mjs  URL parsing and playback state tests
.github/workflows/deploy.yml   GitHub Pages deployment
netlify.toml                   Netlify build settings
```

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_ABLY_KEY` | Yes | Ably API key used by the browser to connect. Without it, rooms show "Add an Ably key to connect." |
| `NEXT_PUBLIC_BASE_PATH` | No | Subpath the site is served from (e.g. `/Watch-Together` on GitHub Pages). Leave empty for a root domain. |

Both are read at build time because the site is static.

## Security model

This is a serverless MVP, and its trade-offs are deliberate but worth understanding:

- **The Ably key is public.** It ships in the browser bundle, so anyone visiting the site can read and use it. Use a dedicated key restricted to publish/subscribe/presence on `watch:*` channels, monitor usage in Ably, and rotate the key if it is abused. For a public production service, Ably recommends short-lived tokens issued by a trusted authentication server — that needs a backend, which this static-only setup intentionally avoids.
- **Host control is not authenticated.** The host flag lives in the creator's tab, and guests trust the presence entry marked as host. Anyone with the room link and the public key could technically publish messages or claim to be host. The unguessable room ID is the main protection, so treat room links like passwords and don't post them publicly.
- **Nothing is stored.** No accounts, no database, no history. When everyone leaves, the room is gone.

## Behavior and limits

- The host tab must stay open. If the host disconnects, guests wait for it to reconnect; reloading the host page resets its video state.
- Sync is close, not frame-perfect. Clock differences, buffering, and browser autoplay rules all affect precision. The 0.8-second drift threshold keeps corrections from feeling jumpy.
- Browsers may block autoplay with sound; guests may need one click on **Enable playback**.
- YouTube videos with embedding disabled cannot play. Direct files must be in a format and codec the browser supports; MKV is the most hit-or-miss.
- HTTPS pages require HTTPS video links.
- Fullscreen uses the browser's fullscreen API; a few mobile browsers (notably iPhone Safari) restrict element fullscreen.

## Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| "Add an Ably key to connect." | `NEXT_PUBLIC_ABLY_KEY` was not set when the site was built. Set it and rebuild/redeploy. |
| "Waiting for the host to connect." | The host tab is closed, disconnected, or was reloaded. Ask the host to reopen the room link from the tab that created it. |
| "Connection lost" | Network or Ably connection dropped. Click **Reconnect** in the room header. |
| The copied link opens `localhost` on another device | Create the room from your LAN address or the deployed site, not `localhost` (see [phone testing](#test-on-a-phone-over-wi-fi)). |
| "This YouTube video cannot be played here." | The video's owner disabled embedding, or the video is private/removed. Try another video. |
| "This video could not be loaded." | The direct link is wrong, expired, blocked by CORS/hotlink protection, or an `http://` link on an HTTPS page. |
| "This MKV could not be played." | Your browser doesn't support the codecs inside the file. Try an MP4 version. |
| Guest hears no sound | Click **Enable playback**, and check the volume slider/mute in the control bar. |
| Deploy shows an old version | Static hosts and browsers cache. Hard-refresh the page; on GitHub Actions, also reload the run page — it is not always realtime. |

## Development

```bash
npm run dev        # development server on http://localhost:3000
npm run build      # static production build into out/
npm run preview    # serve the production build on port 3000
npm run typecheck  # TypeScript validation
npm test           # unit tests (Node's built-in test runner)
```

The tests cover room ID generation, video URL parsing, and playback snapshot validation. The sync logic itself is exercised by opening a room in two browsers.

Built with Next.js, React, and TypeScript. Icons are [Feather](https://feathericons.com) (MIT), inlined as SVG so there is no icon dependency.

## License

[MIT](LICENSE) © Amirmasoud Abedi
