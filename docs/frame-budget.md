# Web viewer frame budget

The map requests a frame on input, a live message, a camera cue or return to view. Replay and movement use the display clock. A stationary pointer retains control of the camera without requesting frames. While a live drive is pinned, the timeline can still advance once a second. A periodic full paint renews the visible-view receipt. An invisible or inert frame stops the map clock while leaving the event stream connected.

## Reproduce

Use Node 22+, Python 3, `npm ci --ignore-scripts` and the absolute path to a Chromium executable in `CHROME`. Use the same browser version, hardware and power settings throughout. From this checkout on macOS, prepare a directory containing the five viewer scripts from the previous revision.

```sh
export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
previous=$(mktemp -d)
for file in app director request-motion map-motion timeline; do
  git show "465e988:agentwayz/page/$file.js" > "$previous/$file.js" || exit 1
done
BASELINE_DIR="$previous" npm run test:frames
npm run test:frames
```

The harness launches a private local server and a fresh 1100 × 780 headless browser. Both arms intercept the same five script requests. The rest of the viewer, server, engine and input sequence are identical. A clean build of the native window is outside this test. No user map is opened. Alternate run order and compare medians.

## Read the measurements

- `cpu` is CPU time summed over browser processes present at both ends of each phase, divided by elapsed wall time. A logical core is 100%. The process breakdown in `parts` separates rendering, browser, networking and GPU. The CLI and server are outside those totals.
- `raf` counts calls to the map's own frame callback. `frames` counts engine work and can increment multiple times during one paint. Neither measures displayed frames.
- A synthetic visibility change tests the cancellation path even while the browser is willing to draw. The current version also goes through real iframe hiding, inert mode, a CLI update during suspension and restoration. This does not measure a physically minimized desktop window.
- The regression checks cover activity and sleep, camera movement, updated data, stationary contact, replay and errors. CPU varies with the host, so use the reported values for comparisons. A separate virtual display test in `npm test` feeds the scheduling code 120 callbacks per second.
