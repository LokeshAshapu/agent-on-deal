const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { findRepoRoot, loadRootEnv } = require('./load-env');

const [, , command, ...args] = process.argv;
if (!command) {
  console.error('Usage: node run-with-env.js <command> [...args]');
  process.exit(1);
}

loadRootEnv({ appDir: process.cwd() });

const binPaths = [path.join(process.cwd(), 'node_modules', '.bin')];
const repoRoot = findRepoRoot(process.cwd());
if (repoRoot) {
  binPaths.push(path.join(repoRoot, 'node_modules', '.bin'));
}
process.env.PATH = `${binPaths.join(path.delimiter)}${path.delimiter}${process.env.PATH || ''}`;

const result = spawnSync(command, args, {
  stdio: 'inherit',
  env: process.env,
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 0);
