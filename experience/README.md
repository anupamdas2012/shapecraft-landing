# Animated build experience

`/experience/` is the third version. The existing `/flow/` and `/tour/` files are
unchanged. It uses the same live, public Data API and all 15 recorded generations.
Prompts, responses, screenshots, and annotations are fetched at runtime. No model
images or conversation records are bundled with the website.

The **same composer element** shrinks into the floating agent, follows extracted
image contours, and returns to the composer. Anime.js 5.0.0 coordinates a 7-second
timeline of object-property tweens. Canvas 2D renders the contour trail, particle
convergence, surface reveal, and ground grid. Source pixels determine particle
positions/colors and edge paths. Full-resolution gradient suppression and
subpixel localization align the trace to the recorded image; simplification is
bounded to 0.45 source pixels. Sharp corners remain sharp. Each disconnected edge
starts a new stroke, including the bright tail, so pen-up travel never draws
across the model. The stroke has no blur or freehand wobble. Device pixel ratio is capped at 2; particle draw
counts are capped at 2,400 on desktop and 1,100 on mobile. There is no idle canvas
animation loop. Playback pauses when the document is hidden.

These drawing paths and particles are presentation effects. They are **not** CAD
geometry or recorded tool actions. The completed surface is the recorded image;
no inference, CAD execution, telemetry upload, or fabricated generation occurs.
The interface labels the experience as a recorded replay. Image backgrounds are
removed only for display against the dark stage.

Pause/resume, skip, replay, generation navigation, inspection, annotations,
conversation history, API/image retries, and reduced-motion preferences are
supported. Navigation cancels any prior timeline and ignores stale responses.

`tests/experience.mjs` exercises the real API, animation state, identical paused
frames, all generations, mobile layout, reduced motion, errors and cancellation.
Set `EXPERIENCE_URL`, `EXPERIENCE_OUTPUT`, and optionally `PLAYWRIGHT_MODULE`.
Set `EXPERIENCE_SITE_DIR` to route site files from a local checkout without a
server. API/image requests stay live. `node tests/contours.mjs` checks alignment
to known straight and curved boundaries, corners, and pen-up rendering.

Anime.js is vendored from the MIT-licensed npm package `animejs@5.0.0`:
https://registry.npmjs.org/animejs/-/animejs-5.0.0.tgz
The original license is included at `vendor/LICENSE-anime.md`.
Timeline API: https://animejs.com/documentation/timeline/
