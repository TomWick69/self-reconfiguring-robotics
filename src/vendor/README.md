# Bundled dependencies

- `three.js` is the minified browser bundle of Three.js 0.174.0, including RoundedBoxGeometry and mergeGeometries. See [the MIT license](three-LICENSE.txt). The entry module lists the exports for the local Kit namespace.
- `inter.woff2` is the Latin variable-weight Inter face from `@fontsource-variable/inter` 5.2.5, file `files/inter-latin-wght-normal.woff2`. See [the SIL Open Font License](inter-LICENSE.txt).
- All robot, terrain and interface geometry is generated locally. Both license notices are copied into each standalone page by `build.js`.

The normal build uses the checked-in files. To regenerate the renderer, copy `entry.mjs` into a scratch directory and run the following there.

```sh
npm install --no-save three@0.174.0 esbuild@0.25.5
npx esbuild entry.mjs --bundle --minify --global-name=Kit --outfile=three.js
```

Copy the resulting `three.js` into this folder and run `node build.js` from the repository root.
