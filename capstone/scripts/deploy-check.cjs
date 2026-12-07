/* Preflight deployment and environment readiness validator (zero extra dependencies). */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REQUIRED_FILES = [
  'deploy/Dockerfile',
  'deploy/entrypoint.sh',
  'deploy/n8n-supabase-init.sql',
  'deploy/Caddyfile',
  'docker-compose.yml',
  'render.yaml',
  'railway.json',
  '.env.example',
  'DEPLOY.md',
  'capstone/supabase-schema.sql',
  'workflows/02-product-rag-ingest.json',
];

function parseEnvFile(content) {
  const env = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function isPlaceholder(val) {
  if (!val) return true;
  const lower = val.toLowerCase();
  return (
    lower.includes('replace-with') ||
    lower.includes('your_project') ||
    lower.includes('your-supabase') ||
    lower === 'changeme'
  );
}

function checkDeployment({ rootDir, env = null, cloud = false } = {}) {
  const repoRoot = path.resolve(rootDir || path.resolve(__dirname, '../..'));
  const errors = [];
  const warnings = [];
  const checks = [];

  for (const rel of REQUIRED_FILES) {
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required deployment file: ${rel}`);
    } else {
      checks.push(`file:${rel}`);
    }
  }

  const entrypointPath = path.join(repoRoot, 'deploy/entrypoint.sh');
  if (fs.existsSync(entrypointPath)) {
    const rawEntry = fs.readFileSync(entrypointPath, 'utf8');
    if (rawEntry.includes('\r')) {
      errors.push('deploy/entrypoint.sh contains CRLF (\\r) line endings; Linux containers require LF.');
    } else {
      checks.push('entrypoint:lf-only');
    }
  }

  const railwayPath = path.join(repoRoot, 'railway.json');
  if (fs.existsSync(railwayPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(railwayPath, 'utf8'));
      if (!parsed.build?.dockerfilePath) {
        errors.push('railway.json missing build.dockerfilePath');
      } else {
        checks.push('railway:valid-json');
      }
    } catch (err) {
      errors.push(`railway.json invalid JSON: ${err.message}`);
    }
  }

  const workflowDir = path.join(repoRoot, 'capstone/workflows');
  const workflowFiles = fs.existsSync(workflowDir)
    ? fs.readdirSync(workflowDir).filter((f) => f.endsWith('.json')).sort()
    : [];
  if (workflowFiles.length !== 11) {
    errors.push(`Expected 11 capstone workflow JSONs, found ${workflowFiles.length}`);
  } else {
    checks.push('workflows:11-present');
  }

  if (env !== null) {
    const encKey = (env.N8N_ENCRYPTION_KEY || '').trim();
    if (!encKey || encKey.length < 16 || isPlaceholder(encKey)) {
      errors.push('N8N_ENCRYPTION_KEY must be a non-placeholder secret of at least 16 characters.');
    }

    const supaUrl = (env.SUPABASE_URL || '').trim();
    if (!supaUrl.startsWith('https://') || supaUrl.endsWith('/') || isPlaceholder(supaUrl)) {
      errors.push('SUPABASE_URL must start with https://, have no trailing slash, and not be a placeholder.');
    }

    if ((env.N8N_BLOCK_ENV_ACCESS_IN_NODE || '').trim() !== 'false') {
      errors.push('N8N_BLOCK_ENV_ACCESS_IN_NODE must be set to false so workflows can read $env.');
    }

    for (const key of ['ICP_FOLDER_ID', 'PUSHOVER_USER_KEY', 'FIRECRAWL_MCP_URL']) {
      const val = (env[key] || '').trim();
      if (!val || isPlaceholder(val)) {
        errors.push(`Missing or placeholder required env var: ${key}`);
      }
    }

    if (cloud) {
      const webhookUrl = (env.WEBHOOK_URL || '').trim();
      if (!webhookUrl.startsWith('https://') || webhookUrl.endsWith('/')) {
        errors.push('In --cloud mode, WEBHOOK_URL must start with https:// with no trailing slash.');
      }
      if ((env.DB_TYPE || '').trim() !== 'postgresdb') {
        errors.push('In --cloud mode, DB_TYPE must be postgresdb (Supabase Postgres).');
      }
      if (!env.DB_POSTGRESDB_HOST || isPlaceholder(env.DB_POSTGRESDB_HOST)) {
        errors.push('In --cloud mode, DB_POSTGRESDB_HOST must be set.');
      }
      if (!env.DB_POSTGRESDB_PASSWORD || isPlaceholder(env.DB_POSTGRESDB_PASSWORD)) {
        errors.push('In --cloud mode, DB_POSTGRESDB_PASSWORD must be set.');
      }
    }
  } else {
    warnings.push('No --env file supplied; checked repo deployment assets only.');
  }

  return {
    result: errors.length ? 'FAIL' : 'PASS',
    checks,
    warnings,
    errors,
  };
}

function main(argv = process.argv.slice(2)) {
  let envPath = null;
  let cloud = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--env' && argv[i + 1]) {
      envPath = argv[++i];
    } else if (argv[i] === '--cloud') {
      cloud = true;
    } else if (argv[i] === '--check-env') {
      envPath = '.env';
    }
  }

  let env = null;
  if (envPath !== null) {
    const resolvedEnv = path.resolve(process.cwd(), envPath);
    if (!fs.existsSync(resolvedEnv)) {
      console.error(`Environment file not found: ${resolvedEnv}`);
      process.exitCode = 1;
      return;
    }
    env = parseEnvFile(fs.readFileSync(resolvedEnv, 'utf8'));
  }

  const report = checkDeployment({ env, cloud });
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.result === 'PASS' ? 0 : 1;
}

if (require.main === module) {
  main();
}

module.exports = { checkDeployment, parseEnvFile };
