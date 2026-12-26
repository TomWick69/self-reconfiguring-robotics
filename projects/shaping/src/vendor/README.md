# Bundled dependencies

- `three.js` is the minified browser bundle of the parts of Three.js 0.174.0 that the pages use. See [the MIT license](three-LICENSE.txt). The entry module `entry.mjs` lists the exports for the local Kit namespace.
- `inter.woff2` is the Latin variable-weight Inter face from `@fontsource-variable/inter` 5.2.5, file `files/inter-latin-wght-normal.woff2`. See [the SIL Open Font License](inter-LICENSE.txt).
- `silhouettes.js` holds the outlines of 423 pictures as polygons on a sheet of 90 by 90 points. `research/library.py` drew them from Microsoft's Fluent Emoji (`@iconify-json/fluent-emoji-flat` 1.2.6, [MIT license](fluent-emoji-LICENSE.txt)) and added words from the English emoji annotations of the Unicode CLDR (`cldr-annotations-full` 49.1.0, [Unicode license](unicode-LICENSE.txt)). `research/library.txt` says which pictures, under which names.
- `hues.js` holds the colors of the same 423 pictures, as a coarse sheet of up to 18 by 18 fields and up to eight colors for each one. `research/hues.py` took them from the same set of pictures.
- All other robot, terrain and interface geometry is generated locally. `build.js` copies the four license notices into the standalone page.

The normal build uses the checked-in renderer. To regenerate it, run `npm ci`, `npm run build:renderer` and `npm run build` in the repository root. The pinned Three.js and esbuild versions are in package-lock.json.
