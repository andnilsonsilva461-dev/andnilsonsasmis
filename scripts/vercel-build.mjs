// Vercel's Node loader rejects require('jose') in jwks-rsa. Bundle the
// installed ESM dependency into its CommonJS consumer for this build only.
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const auth = createRequire(require.resolve('firebase-admin/auth'));
const dir = dirname(auth.resolve('jwks-rsa'));
const filename = join(dir, 'utils.js');
const contents = await readFile(filename, 'utf8');
if (/require\(['"]jose['"]\)/.test(contents)) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: dir, sourcefile: 'utils.js' },
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    external: ['./errors/*'],
    write: false,
  });
  await writeFile(filename, outputFiles[0].contents);
}
