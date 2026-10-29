# Framework ASCII sculptures

The landing page server-renders an accessible canvas shell. On mount, it paints
the committed initial ASCII view after font readiness, then loads a single
Three.js renderer only when visible rotation is needed. It downloads
three small, self-contained GLBs rather than animation frame sequences.

## Models

Run in an isolated Blender process (not an existing interactive scene):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python website/scripts/generate-framework-models.py
```

Editable sources are in `artwork/framework-models/`; delivered models are in
`static/models/framework/`. Source logos supply the TS outlines and Svelte
ribbon. React uses three shallow tilted elliptical tubes and a spherical nucleus. Neutral
matte materials, bevels, geometry lettering, and open channels provide depth.
The normalized, named roots face +Z with +Y up after glTF export. Models carry
positions, normals, semantic part IDs, and embedded materials; no textures,
cameras, lights, animation tracks, or external resources are exported. The
combined model payload target is 500 KB. Inspect delivered geometry and views
after regenerating, including side angles and the initial ASCII view.

## Initial ASCII artwork

Start the website and run `bun run --cwd website ascii:generate`. The default
server is `http://localhost:5174`; pass `--url http://localhost:PORT` to change it.
Generation uses installed Playwright Chromium and the same model renderer,
initial pose, lighting, and converter as live playback. It records browser,
platform, font, and DPR provenance. Production builds require neither Blender
nor a browser. Commit the generated JSON alongside its inputs.

`bun run --cwd website ascii:check` validates fingerprints without rendering.
The inputs include model files, SVG sources, authoring and rendering code,
settings, dependency manifest, and bundled font. Fallback font rasterization can
vary by platform, so review all three regenerated logos at their display size.

## Playback and conversion

Output uses 64 rows with columns derived from measured font proportions. The
palette contains spaces, dots, bullets, square symbols, and full-cell blocks.
Every visible glyph is black; fixed 4×4 ordered dithering expresses lighting
through measured glyph density. Alpha preserves the background and highlights
are not color-keyed away. Ordinary image conversion still supports source and
grayscale colors, plus monochrome ink and optional ordered dithering.

Initial, live, scramble, and static failure views all paint converted glyphs on
the same canvas at up to DPR 2. There is no HTML character grid or canvas/text
handoff. With JavaScript disabled, the accessible canvas shell reserves the
graphic space; visual artwork requires mounting the component. Live conversion reuses its atlas and
pixel buffers; density-only dithering samples each cell on a 4×4 grid. Rendering is serialized and
limited to 24 frames per second, skips unchanged poses, and uses 1.25° angle
steps. Idle yaw rotates at about 30° per second, preserving its previous speed. Desktop dragging controls yaw and
pitch; touch horizontal dragging controls yaw while vertical swipes scroll the
page. Arrow keys rotate/tilt by 15° and Home resets. Fast drag release adds bounded, exponentially decaying momentum toward the idle
spin; logo switching stays paused until it settles. New gestures, cancellation,
visibility changes, and reduced motion stop coasting. Ordinary interaction
delays idle resumption by one second. Initial and reset poses are upright,
with zero pitch. Hidden/offscreen views stop work;
reduced motion permits manual rotation without automatic playback. WebGL or
loading failures paint the current model's static initial view on the same canvas.
If 2D canvas itself is unavailable, only the accessible description remains.
