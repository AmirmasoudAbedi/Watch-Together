# Watch Together

A minimal, static watch room for YouTube and direct MP4/WebM/MKV links. Ably Pub/Sub carries playback snapshots and Presence tracks connected participants. The room creator controls playback. No database or custom server is required.

## Setup

1. Install Node.js 22.18 or newer.
2. Create an Ably app and an API key with publish, subscribe, and presence capabilities for the `watch:*` channels.
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_ABLY_KEY` to the key.
4. Run `npm install`, then `npm run dev`. Open http://localhost:3000.

Create a room, copy its link, and open it in another browser or device. The host loads a video URL and controls playback with the play/pause and ±10 second buttons, the progress bar, or by clicking the video. Everyone has their own volume and fullscreen controls. Keyboard shortcuts: Space/K play-pause, ←/→ or J/L skip 10 seconds, F fullscreen, M mute. Guests follow the host automatically. Browsers may require a click on **Enable playback** before allowing sound.

For a phone on the same Wi-Fi, open the app on the PC using its LAN address, such as `http://192.168.1.20:3000`, then create a room and copy the link. A `localhost` link points to the device opening it. Find the PC's Wi-Fi IPv4 address with `ipconfig` on Windows. The development server listens on all interfaces by default. If local access is unavailable, use the HTTPS Netlify deployment instead.

For a more reliable phone test, stop the development server with Ctrl+C, run `npm run build`, then `npm run preview`. Open the Wi-Fi address on both devices and create a new room there. The preview serves the exported site without Next.js's development WebSocket. Set `NEXT_PUBLIC_ABLY_KEY` in `.env.local` before building. Rebuild after changing it or the app code.

## Netlify

Connect the repository to Netlify. Set `NEXT_PUBLIC_ABLY_KEY` in the site's environment variables before building. The included `netlify.toml` sets the build command to `npm run build` and the publish directory to `out`. Public variables are embedded at build time, so rebuild after changing them.

For a local production build, run `npm run build` and serve the `out` directory with a static file server. Room links use a query parameter, so no rewrite rules are needed.

## Browser key and deployment limits

This serverless MVP uses an Ably API key directly in the browser. **Anyone visiting the site can read and use that key.** Use a dedicated key with capabilities limited to the room channels. Monitor usage and rotate the key if needed. For a public production service, Ably recommends short-lived tokens issued by a trusted authentication service. That requires an external token issuer and is outside this static-only setup.

## Behavior and limits

- Supported YouTube links include watch, shorts, live, embed, and youtu.be URLs. Some videos disallow embedding. Direct links must have an MP4, WebM, or MKV pathname and be playable by the browser. MKV support depends on the browser and the codecs inside the file. The app does not convert video. HTTPS hosting requires HTTPS video links.
- The host sends updates on actions and a snapshot every three seconds. Guests request state on joining and periodically, correcting playback drift. Clock differences, buffering, and browser autoplay restrictions can affect precision.
- The creator's tab retains its host role in session storage. Keep it open. If the host disconnects, guests wait for it to reconnect. Reloading the host page resets its video state.
- Room IDs are unguessable, but this MVP has no authenticated host enforcement or persistent room storage. Clients with access to the key can publish messages.

Run `npm run typecheck` for TypeScript validation and `npm test` for video parsing and playback state tests.
