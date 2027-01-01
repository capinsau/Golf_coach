# Golf swing coach

Swing tracker, positions and measurements, coaching, and saved swings. Runs entirely in the browser; the video never leaves the device.

- `app/index.html`, `app/app.js`: the page, playback, tracking and drawing
- `app/tracking.js`: pure functions (pose lookup, frame rate, tracking quality)
- `app/swing.js`: pure functions that find setup, top, impact and finish, and measure them
- `app/coach.js`: coaching rules, limits and drills (general guides, not reviewed by an instructor)
- `app/ball.js`: finds the ball (there at the top, gone after impact) and the picture where it leaves
- `app/flight.js`: follows the ball after it is hit
- `app/ball-tracking/`: "Ball tracking (only)", shown inside the app (`#ball`) in its own frame so its video stays apart from the swing. It draws the trace and makes a video to download
- `app/lib/mp4-muxer.js`: mp4-muxer 5.2.2 (MIT), writes the downloaded video file
- `app/figure.js`: the 3D figure (picture gives across and up, the tracker gives only depth)
- `app/compare.js`: lines two swings up in time and size, for playing them side by side
- `app/history.js`: what a saved swing holds, how two are compared, backup format
- `app/lib/`: MediaPipe Tasks Vision (Apache 2.0) and its pose models (`full`, `heavy`)
- `app/manifest.webmanifest`, `app/sw.js`, `app/icons/`: let phones install it and open it offline
- `android/`: the Android app. It shows the website full screen in the phone's browser engine, so site updates reach it without a new build. Build with `GOLF_KEY=/path/key.properties gradle -p android assembleRelease` (or `bundleRelease` for the Play Store). The signing key is not in this repository; updates must be signed with the same one
- `app/.well-known/assetlinks.json`: proves to Android that the app and the site belong together. It holds the key's public fingerprint; add Google's too if the app goes on the Play Store
- `wrangler.jsonc`: Cloudflare settings; every push to `main` redeploys once the repository is connected there
- `npm test`: unit tests

"Show me on the video" replays the swing and stops, zoomed in, at each thing to work on. The hand-room check (down the line) compares the gap from the back knee to the hands at setup and impact.

The casting check (face-on only) asks the golfer to mark the club shaft on two or three frames.

Saved swings live in the browser's IndexedDB, with a JSON backup file. Videos are kept only if asked, with their tracking, and are not in the backup. There is no in-app recording: browsers cannot film at 240 frames a second.
