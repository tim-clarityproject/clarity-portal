// B369 (cycle 30): the React hooks rules, as the lint the build list runs (oxlint, .oxlintrc.json) already has them:
// rules-of-hooks an error, exhaustive-deps a warning. eslint-plugin-react-hooks isn't one of the portal's packages, so
// the rules join only where it is installed; tests/performance/rules-of-hooks.test.mjs holds the line either way.
let reactHooks = null;
try {
  reactHooks = (await import('eslint-plugin-react-hooks')).default;
} catch {
  reactHooks = null;
}

export default [
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2021,
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        console: 'readonly',
        window: 'readonly',
        document: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        fetch: 'readonly',
        alert: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        React: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        URL: 'readonly',
        navigator: 'readonly',
        // Standard browser features the app uses (they were missing, so
        // ESLint reported them as undefined).
        ResizeObserver: 'readonly',
        URLSearchParams: 'readonly',
        performance: 'readonly',
        getComputedStyle: 'readonly',
        crypto: 'readonly',
        CustomEvent: 'readonly',
        CSS: 'readonly',
        Element: 'readonly',
        queueMicrotask: 'readonly',
      },
    },
    ...(reactHooks ? { plugins: { 'react-hooks': reactHooks } } : {}),
    rules: {
      'no-undef': 'error',
      ...(reactHooks ? { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' } : {}),
    },
  },
];
