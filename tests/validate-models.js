'use strict';
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const { validateBytes } = require('gltf-validator');
const files = process.argv.slice(2);
if (!files.length)
  for (const key of ['compass', 'cradle', 'saddle', 'switchback'])
    files.push('output/models/' + key + '.glb');
async function validate() {
  for (const file of files) {
    const data = fs.readFileSync(file);
    const result = await validateBytes(data, { uri: file });
    assert.equal(result.issues.numErrors + result.issues.numWarnings, 0, JSON.stringify(result.issues));
    assert(!result.issues.messages.some((item) => item.code === 'ACCESSOR_INDEX_TRIANGLE_DEGENERATE'));
    console.log(file + ' · ' + data.length + ' bytes validated');
  }
}
validate().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
