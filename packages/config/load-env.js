const fs = require('node:fs');
const path = require('node:path');

/**
 * Walks upward from startDir to locate the monorepo root containing pnpm-workspace.yaml.
 */
function findRepoRoot(startDir) {
  let current = path.resolve(startDir || process.cwd());
  while (true) {
    if (fs.existsSync(path.join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function unescapeDoubleQuoted(raw) {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function parseEnvContent(content) {
  const result = {};
  const cleaned = content.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) {
      continue;
    }

    const key = match[1];
    let rawValue = match[2].trim();

    if (
      (rawValue.startsWith('"') && rawValue.endsWith('"') && rawValue.length >= 2) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'") && rawValue.length >= 2)
    ) {
      const quote = rawValue[0];
      const inner = rawValue.slice(1, -1);
      result[key] = quote === '"' ? unescapeDoubleQuoted(inner) : inner;
    } else {
      rawValue = rawValue.replace(/\s+#.*$/, '').trim();
      result[key] = rawValue;
    }
  }

  return result;
}

/**
 * Loads app-local and monorepo-root .env files into process.env without
 * overriding variables already defined in the process environment.
 */
function loadRootEnv(options = {}) {
  const isTestEnv =
    process.env.NODE_ENV === 'test' ||
    Boolean(process.env.JEST_WORKER_ID) ||
    Boolean(process.env.VITEST);

  if (isTestEnv && !options.force) {
    return [];
  }

  const appDir = path.resolve(options.appDir || process.cwd());
  const repoRoot = findRepoRoot(appDir);
  const candidates = [];

  candidates.push(path.join(appDir, '.env.local'));
  candidates.push(path.join(appDir, '.env'));

  if (repoRoot && repoRoot !== appDir) {
    candidates.push(path.join(repoRoot, '.env.local'));
    candidates.push(path.join(repoRoot, '.env'));
  }

  const loaded = [];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) {
      continue;
    }
    const parsed = parseEnvContent(fs.readFileSync(filePath, 'utf8'));
    for (const [key, value] of Object.entries(parsed)) {
      if (options.override || process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    loaded.push(filePath);
  }

  return loaded;
}

module.exports = {
  findRepoRoot,
  loadRootEnv,
};
