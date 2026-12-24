'use strict';
// Checks 3D files with the official glTF validator: node tests/validate-models.js file.glb ...
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const { validateBytes } = require('gltf-validator');
const files = process.argv.slice(2);
async function validate() {
  if (!files.length) console.log('Nothing to check. Give the names of .glb files.');
  for (const file of files) {
    const data = fs.readFileSync(file),
      { issues } = await validateBytes(data, { uri: file });
    assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues));
    assert(!issues.messages.some(({ code }) => code === 'ACCESSOR_INDEX_TRIANGLE_DEGENERATE'));
    console.log(file + ' · ' + data.length + ' bytes validated');
  }
}
validate().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
