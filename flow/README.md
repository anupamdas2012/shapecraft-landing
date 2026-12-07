# Flow

The page recreates the current ShapeCraft workspace layout in the landing site's
dark colors. Navigation uses recorded generations; it never submits a prompt or
executes CAD.

Every visit fetches `https://data.shapecraft.ai/api/v1/demos/mip-driver-stand`.
Model screenshots and annotations also come directly from the returned API URLs.
There is no static dataset, embedded API key, or fallback fixture. The browser
removes the model screenshot's flat light backdrop for the dark viewport. The
model itself and camera view are unchanged. All conversation text is rendered
as text nodes with limited Markdown support.

The API is public during development. The generic dataset endpoints are public
too. See https://data.shapecraft.ai/api-guide.md for the agent-readable contract.

The demo selects recorded versions for project
`25a4de8ccad7e4d267ff02f3576060ef00c08f5127b64c526b74da198b148de9`.
The API implementation and selected record metadata live in the brep-test repo
under `data-app/public-demo.mjs` and `data-app/demo-selection.mjs`. That selection
makes the 15-step walkthrough stable while still reading the actual captures
from the API's storage on request. Titles are short editorial labels; prompts,
responses, timings, activity labels, and images come from the captures.

Run `tests/flow.mjs` with Playwright installed. `FLOW_URL` can point at a local
HTTP server or production; both exercise the real deployed Data API.
