# TV News Streams

Watch 4 live news channels simultaneously: Fox News, CNN, Newsmax, and NBC (NY).

## Features

- **2x2 Grid View** — All 4 streams playing at once
- **Focus Mode** — Click the expand button to make one stream full-size with the other 3 in a sidebar (like YouTube's recommendation layout)
- **Click-to-Audio** — Click any stream to hear its audio; only one plays sound at a time
- **Auto-Audio on Focus** — Focusing a stream automatically switches audio to it
- **Keyboard Shortcuts** — Keys 1-4 to switch audio, Escape to exit focus mode, double-click to toggle focus

## Setup

Requires [Node.js](https://nodejs.org/).

```bash
node tv-server.js
```

Then open [http://localhost:3456](http://localhost:3456) in your browser.

## How It Works

- `tv-server.js` — Local proxy server that fetches HLS playlists from tvpass.org, rewrites segment URLs to point at the CDN, and adds CORS headers
- `tv-streams.html` — Frontend player using [hls.js](https://github.com/video-dev/hls.js/) with grid/focus layout and click-to-unmute
