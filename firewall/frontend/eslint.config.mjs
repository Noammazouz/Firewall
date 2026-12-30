import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';

// Raw HTML is how text from a rule or an address would run as script (DOM-based XSS, spec 47 C).
const RAW_HTML_MESSAGE =
  'Raw HTML can run injected script. Show the value as text in JSX, for example <p>{value}</p>.';

/** Each as `a.name`, and as `a['name']`. */
const RAW_HTML_SELECTORS = [
  "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  // The same prop as a key of an object that is spread into an element.
  "Property[key.name='dangerouslySetInnerHTML']",
  "Property[key.value='dangerouslySetInnerHTML']",
  ...['name', 'value'].flatMap(key => [
    `MemberExpression[property.${key}=/^(innerHTML|outerHTML|insertAdjacentHTML)$/]`,
    // `document.write`, and `window.document.write`.
    `MemberExpression[object.name='document'][property.${key}=/^(write|writeln)$/]`,
    `MemberExpression[object.property.name='document'][property.${key}=/^(write|writeln)$/]`,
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
