# AltFlow website

The official website for AltFlow, an alternate spam helper for Geometry Dash.
Tagline: "Click in sync."

The site is a static page built with Vite, plain HTML, CSS and JavaScript. It
has no framework, database or backend. Fonts come from Google Fonts.

## Run locally

```sh
bun install
bun run dev
```

Vite prints the local URL and binds to `0.0.0.0`, so it also works in a Freebuff
Cloud preview.

## Build and publish

```sh
bun run build
bun run preview
```

The build writes `dist/`. For Freebuff Sites, publish with `deploy.json`; its
`worker/index.js` serves `dist/` through the `ASSETS` binding. Any static host
can serve `dist/` directly.

## Test

```sh
bun run test
```

Flies the level hundreds of times and checks that uneven spam crashes in the
tunnels and that the same spam gets through with AltFlow. Run it after a change
to the level, the physics or the port of the mod.

## Project layout

- `index.html` — the words of the page.
- `src/main.js` — the playable level at the top, keys, pause menu, install tabs.
- `src/assist.js` — AltFlow itself, ported from `src/assist.hpp`,
  `src/wave_assist.hpp`, `src/ship_assist.hpp`, `src/input_logic.hpp` and
  `src/main.cpp` of the mod. When the mod changes how it takes over, clicks,
  steers, ships or hands back, change it here too. The defaults of `mod.json`
  are here as well.
- `src/physics.js` — how the player moves, 240 ticks a second. The cube comes
  from afterflow.org. The wave is exact, ship and swing are close to the
  game but not a copy.
- `src/flight.js` — one player with AltFlow on it, and the uneven hand that
  plays the demo.
- `src/level.js` — the level.
- `src/labs.js` — the drawings in How it works, Speeds and Wave.
- `src/panel.js` — the panel, rebuilt from `src/panel.cpp` of the mod,
  including the Stats page.
- `src/app.js` — settings, theme and log that all of these share.
- `src/art.js`, `src/gd.js` — draw with the game art in `public/gd/`, taken over
  from afterflow.org.
- `src/style.css` — styles. The colours are the ones of the mod's panel.
- `test/` — the level test.
- `worker/index.js`, `deploy.json` — Freebuff Sites entrypoint and config.

## Source on GitHub

The repository [WooHoooh/altflow-site](https://github.com/WooHoooh/altflow-site)
keeps the built website at its root and the full source in `source/`. A GitHub
Actions workflow builds `source/` and publishes the result to the root after a
change to `source/` lands on `main`.

## Content to keep current

- Download links always point at the latest GitHub release and the page reads
  its version number from GitHub. `v2.15.0` in `index.html` and `src/app.js` is
  only shown when GitHub cannot be reached. Check it when a new release is out.
- The game and Geode versions are in the install section of `index.html`.
- The file names must stay `lumin.altflow.geode` and
  `lumin.altflow-2.2081.geode`.
