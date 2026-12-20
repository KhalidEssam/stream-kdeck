import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';

const { vars } = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8'));
Object.assign(process.env, vars);

// OpenNext copies Next's package junctions as symlinks, which require extra
// privileges on Windows. Preserve directory junctions in the build instead.
if (process.platform === 'win32') {
  const symlink = fs.symlinkSync;
  fs.symlinkSync = (target, dest, type) => symlink(target, dest,
    type ?? (fs.statSync(target).isDirectory() ? 'junction' : 'file'));
  syncBuiltinESMExports();
}

const cli = new URL('dist/cli/index.js', import.meta.resolve('@opennextjs/cloudflare/package.json'));
process.argv.splice(1, 1, fileURLToPath(cli), 'build');
await import(cli.href);

// OpenNext embeds every local dotenv file. Only use Worker bindings at runtime.
fs.writeFileSync('.open-next/cloudflare/next-env.mjs',
  'export const production = {}, development = {}, test = {};\n');
