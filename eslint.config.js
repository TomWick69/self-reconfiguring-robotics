module.exports = [
  { ignores: ['**/vendor/**', '_site/**', '**/tmp/**'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      globals: Object.fromEntries(
        (
          'require module process __dirname __filename Buffer console exports global performance structuredClone ' +
          'window document CSS history HTMLElement URLSearchParams localStorage location getComputedStyle matchMedia innerWidth innerHeight ' +
          'requestAnimationFrame cancelAnimationFrame setTimeout clearTimeout Blob URL Worker self ' +
          'Option ResizeObserver IntersectionObserver devicePixelRatio TextEncoder TextDecoder navigator ' +
          'VideoEncoder VideoFrame MediaRecorder ' +
          'Kit MorphKernel __BENCHMARK__'
        )
          .split(' ')
          .map((name) => [name, 'readonly']),
      ),
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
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
