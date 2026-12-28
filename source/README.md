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

## Project layout

- `index.html` — all page content: navigation, hero, How it works, Features,
  Showcase, Download and footer.
- `src/style.css` — design tokens and styles for every section.
- `src/main.js` — mobile menu, scrollspy and the Showcase tabs.
- `src/signal-field.js` — the animated dot-grid background and motion toggle.
- `public/` — logo, favicon and the Showcase screenshots in `public/showcase/`.
- `worker/index.js`, `deploy.json` — Freebuff Sites entrypoint and config.

## Source on GitHub

The repository [WooHoooh/altflow-site](https://github.com/WooHoooh/altflow-site)
keeps the built website at its root and the full source in `source/`. A GitHub
Actions workflow builds `source/` and publishes the result to the root after a
change to `source/` lands on `main`.

## Content to keep current

- Version: `v2.14.7`.
- Packages: `lumin.altflow.geode` for Geometry Dash 2.2091 (Geode 6.x) and
  `lumin.altflow-2.2081.geode` for Geometry Dash 2.2081 (Geode 5.x), both on
  the [AltFlow GitHub releases](https://github.com/WooHoooh/alt-flow/releases).
- Download links, file sizes, the release date and the version number appear in
  `index.html`. Update them there when a new release is published.
