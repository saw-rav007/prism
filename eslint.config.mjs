import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';
import security from 'eslint-plugin-security';

export default defineConfig(
  globalIgnores([
    '.next/',
    '.data/',
    'coverage/',
    'playwright-report/',
    'test-results/',
    'next-env.d.ts',
  ]),
  nextVitals,
  nextTypeScript,
  security.configs.recommended,
  {
    rules: { 'security/detect-object-injection': 'off' },
  },
);
