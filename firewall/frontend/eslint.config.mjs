import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';

// Raw HTML is how text from a rule or an address would run as script (DOM-based XSS, spec 47 C).
const RAW_HTML_MESSAGE =
  'Raw HTML can run injected script. Show the value as text in JSX, for example <p>{value}</p>.';

/** Where the name sits in `a.name` or `{ name: v }`, in `a['name']`, and in ``a[`name`]``. */
const NAME_PATHS = ['name', 'value', 'quasis.0.value.cooked'];
const HTML_SINKS = '/^(innerHTML|outerHTML|insertAdjacentHTML)$/';
const WRITES = '/^(write|writeln)$/';

const RAW_HTML_SELECTORS = [
  "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  ...NAME_PATHS.flatMap(path => [
    // The same prop as a key of an object that is spread into an element.
    `Property[key.${path}='dangerouslySetInnerHTML']`,
    // A key of an object that `Object.assign` can copy onto an element.
    `Property[key.${path}=${HTML_SINKS}]`,
    `MemberExpression[property.${path}=${HTML_SINKS}]`,
    `MemberExpression[object.name='document'][property.${path}=${WRITES}]`,
    // `window.document.write`, `window['document'].write` and `el.ownerDocument.write`.
    ...NAME_PATHS.map(
      owner =>
        `MemberExpression[object.property.${owner}=/^(document|ownerDocument)$/][property.${path}=${WRITES}]`
    ),
  ]),
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'error',
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        ...RAW_HTML_SELECTORS.map(selector => ({ selector, message: RAW_HTML_MESSAGE })),
      ],
    },
  },
  // Last: turns off the rules that Prettier already decides.
  prettier,
  globalIgnores(['.next/**', 'coverage/**', 'next-env.d.ts']),
]);

export default eslintConfig;
