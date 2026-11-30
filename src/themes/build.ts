import { writeFile } from 'node:fs/promises';
import { compileThemes } from './compiler.ts';
import fernAndFlint from './fern-and-flint.json' with { type: 'json' };
import nocturne from './nocturne.json' with { type: 'json' };
import paloma from './paloma.json' with { type: 'json' };

// The output path is fixed relative to this build script.
// eslint-disable-next-line security/detect-non-literal-fs-filename
await writeFile(
  new URL('../styles/themes.css', import.meta.url),
  compileThemes({ 'fern-and-flint': fernAndFlint, nocturne, paloma }),
);
