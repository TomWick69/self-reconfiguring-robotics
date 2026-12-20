module.exports = [
  { ignores: ['src/vendor/**'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    rules: {
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-dupe-else-if': 'error',
      'no-constant-binary-expression': 'error',
      'no-fallthrough': 'error',
      'no-self-assign': 'error',
      'no-unsafe-finally': 'error',
      'no-unsafe-negation': 'error',
      'no-redeclare': 'error',
      'no-undef-init': 'error',
    },
  },
];
