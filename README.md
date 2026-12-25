# Golf swing coach

Stages 1 to 3: swing tracker, positions and measurements, coaching. Runs entirely in the browser; the video never leaves the device.

- `app/index.html`, `app/app.js`: the page, playback, tracking and drawing
- `app/tracking.js`: pure functions (pose lookup, frame rate, tracking quality)
- `app/swing.js`: pure functions that find setup, top, impact and finish, and measure them
- `app/coach.js`: coaching rules, limits and drills (general guides, not reviewed by an instructor)
- `app/lib/`: MediaPipe Tasks Vision (Apache 2.0) and its pose models (`full`, `heavy`)
- `npm test`: unit tests

The casting check (face-on only) asks the golfer to mark the club shaft on two or three frames.

Next: 4) progress.
