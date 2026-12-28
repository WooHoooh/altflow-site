# altflow-site

Official AltFlow website: https://altflowgd.pages.dev/

The files at the root of this repository are the built website. Cloudflare
Pages serves them directly from `main`, so do not edit them by hand.

## Source code

The full source code is in [`source/`](source/):

- `source/index.html` — the words of the page
- `source/src/` — the playable level, the port of the mod, the panel and styles
- `source/public/` — logo, favicon, share image and game art
- [`source/README.md`](source/README.md) — what each file does

To run and build the site locally:

```sh
cd source
bun install
bun run dev     # local preview
bun run build   # writes source/dist/
```

## Contributing

Open a pull request that edits files in `source/` only. Do not commit
`source/dist/`.

After a pull request is merged to `main`, the **Build site from source**
GitHub Actions workflow builds `source/` and copies the result to the root
of `main`. Cloudflare Pages then deploys the new root.
