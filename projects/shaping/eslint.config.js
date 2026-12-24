// The rules of the whole repository, plus the browser features that only this project uses.
module.exports = [
  ...require('../../eslint.config.js'),
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      globals: Object.fromEntries(
        'Kit ShapeKernel Image FileReader ImageData DOMParser createImageBitmap OffscreenCanvas'
          .split(' ')
          .map((name) => [name, 'readonly']),
      ),
    },
  },
];
