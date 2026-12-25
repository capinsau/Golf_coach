# Golf swing coach

Stages 1 and 2: swing tracker, positions and measurements. Runs entirely in the browser; the video never leaves the device.

- `app/index.html`, `app/app.js`: the page, playback, tracking and drawing
- `app/tracking.js`: pure functions (pose lookup, frame rate, tracking quality)
- `app/swing.js`: pure functions that find setup, top, impact and finish, and measure them
- `app/lib/`: MediaPipe Tasks Vision (Apache 2.0) and its pose models (`full`, `heavy`)
- `npm test`: unit tests

Next: 3) coaching, 4) progress.
