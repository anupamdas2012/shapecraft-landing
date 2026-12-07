# Interactive guided tour

`/tour/` is a separate, action-driven walkthrough. `/flow/` and its assets stay
unchanged. The tour uses the existing site's dark styling and the app's workspace
layout, with numbered instructions and highlights on the relevant controls.

Eight steps cover the initial request, clarification, refinement, clearance,
storage correction, an annotated request, measured dimensions, and a compacted
base. Visitors send the actual saved prompts, inspect recorded images, attach
the recorded annotation, and compare before/after generations. The short replay
uses activity labels from the captures. No inference or CAD execution runs.
Skipped generations are explained in the workspace; the full build is linked.

JSON and every screenshot/reference are fetched in the browser from the live
`https://data.shapecraft.ai/api/v1/demos/mip-driver-stand` API. Prompts are readonly
so each one matches its recorded response. Only the tour instructions and step
selection are editorial content. There are no bundled conversation/image data
or API keys. This page has its own controller so the existing Flow stays intact.

`tests/tour.mjs` tests the full interaction against that real API. Set `TOUR_URL`,
`TOUR_OUTPUT`, and optionally `PLAYWRIGHT_MODULE` to run locally or in production.
The existing `tests/flow.mjs` is the regression check for the original page.
