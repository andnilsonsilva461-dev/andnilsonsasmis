// Vercel's Node loader rejects require('jose') in jwks-rsa. Bundle the
// installed ESM dependency into its CommonJS consumer for this build only.
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const auth = createRequire(require.resolve('firebase-admin/auth'));
const dir = dirname(auth.resolve('jwks-rsa'));
for (const file of ['utils.js', 'integrations/passport.js']) {
  const filename = join(dir, file);
  const contents = await readFile(filename, 'utf8');
  if (!/require\(['"]jose['"]\)/.test(contents)) continue;
  const { outputFiles } = await build({
    entryPoints: [filename],
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    plugins: [{
      name: 'preserve-jwks-imports',
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ importer, path }) => {
          if (importer === filename && path !== 'jose') return { path, external: true };
        });
      },
    }],
    write: false,
  });
  await writeFile(filename, outputFiles[0].contents);
}
