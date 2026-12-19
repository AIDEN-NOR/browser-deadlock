# visuals/sky/ — Living Night Skyline

## Files
- `night-sky.js` — the module. Instantiate once (`new window.CAVisuals.NightSky()`); call
  `update(dt, rain01)` then `render(rendererFacade, game)` per frame. Cosmetic only.
- `night-sky-preview.html` — standalone dev preview: open via a local http server from the repo
  root (`python3 -m http.server`) and visit `/visuals/sky/night-sky-preview.html`. Uses a
  lightweight WebGL harness that implements the same draw contract (`drawTRS`/`drawBeam` +
  `projectToScreen`) as `engine3d`, driving the real module. Weather/quality/camera selectors and
  a time-rewind button for capturing the spawn composition.

## Integration (game.js)
- Constructor: `this.nightSky = new window.CAVisuals.NightSky()` (after atmosphere).
- `update(dt)` and the menu cosmetic tick: `setQuality(...)`, `setWeather(weather.currentName)`,
  `update(dt, weather.state.rainRate)`.
- `renderWorld3D(r)`: `this.nightSky?.render(r, this)` placed immediately after the static moon
  draws and before the backdrop — so clouds occlude the halo and the airship is depth-tested
  against the skyline (rooftop occlusion).

## Behavior notes
- Airship route (x=-14, y=38, z 40→150) is calibrated against the real spawn camera
  (58° FOV, slight downward pitch): on-screen at t=0 from the spawn street at ≈(1100,150) px,
  ≈417 px from the crosshair; above the 30 m roofline; still visible from mid-lane later in the
  drift (top of frame).
- Searchlight sweep endpoint is clamped to ≥ 25.5 m world Y (sky only, never reaches the street)
  and is skipped when it would project within ~0.3 NDC of the crosshair.
- Weather: clouds darken (shade ×0.55) and densify (alpha ×1.5) with rain; halo/moon/lamps dim
  with rain. Clear weather adds silver cloud rims.
- Quality: `low` renders half the cloud slots, drops the extra side puffs and halo passes.
