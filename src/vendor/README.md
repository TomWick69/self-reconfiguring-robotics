# Bundled dependencies

- `three.js` is the minified browser bundle of the parts of Three.js 0.174.0 that the pages use. See [the MIT license](three-LICENSE.txt). The entry module `entry.mjs` lists the exports for the local Kit namespace.
- `inter.woff2` is the Latin variable-weight Inter face from `@fontsource-variable/inter` 5.2.5, file `files/inter-latin-wght-normal.woff2`. See [the SIL Open Font License](inter-LICENSE.txt).
- All robot, terrain and interface geometry is generated locally. Both license notices are copied into each standalone page by `build.js`.

The normal build uses the checked-in renderer. To regenerate it, run `npm ci`, `npm run build:renderer` and `npm run build` in the repository root. The pinned Three.js and esbuild versions are in package-lock.json.
