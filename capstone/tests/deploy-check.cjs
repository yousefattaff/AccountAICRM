'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { checkDeployment, parseEnvFile } = require('../scripts/deploy-check.cjs');

let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('PASS ' + name);
}

const repoRoot = path.resolve(__dirname, '../..');

test('repo deployment assets and LF entrypoint pass cleanly', () => {
  const report = checkDeployment({ rootDir: repoRoot });
  assert.equal(report.result, 'PASS', report.errors.join('; '));
  assert.equal(report.errors.length, 0);
  assert.ok(report.checks.includes('entrypoint:lf-only'));
  assert.ok(report.checks.includes('workflows:11-present'));
});

test('parseEnvFile parses quoted values and ignores comments', () => {
  const parsed = parseEnvFile(
    '# comment\nSUPABASE_URL="https://abc.supabase.co"\nN8N_BLOCK_ENV_ACCESS_IN_NODE=false\n'
  );
  assert.equal(parsed.SUPABASE_URL, 'https://abc.supabase.co');
  assert.equal(parsed.N8N_BLOCK_ENV_ACCESS_IN_NODE, 'false');
});

test('env validation catches trailing slash, weak encryption key, and non-https cloud webhook', () => {
  const bad = checkDeployment({
    rootDir: repoRoot,
    cloud: true,
    env: {
      N8N_ENCRYPTION_KEY: 'short',
      SUPABASE_URL: 'https://demo.supabase.co/',
      N8N_BLOCK_ENV_ACCESS_IN_NODE: 'true',
      ICP_FOLDER_ID: 'folder_123',
      PUSHOVER_USER_KEY: 'user_123',
      FIRECRAWL_MCP_URL: 'https://mcp.firecrawl.dev/mcp',
      WEBHOOK_URL: 'http://localhost:5678',
      DB_TYPE: 'sqlite',
    },
  });
  assert.equal(bad.result, 'FAIL');
  assert.ok(bad.errors.some((e) => e.includes('N8N_ENCRYPTION_KEY')));
  assert.ok(bad.errors.some((e) => e.includes('SUPABASE_URL')));
  assert.ok(bad.errors.some((e) => e.includes('N8N_BLOCK_ENV_ACCESS_IN_NODE')));
  assert.ok(bad.errors.some((e) => e.includes('WEBHOOK_URL')));
  assert.ok(bad.errors.some((e) => e.includes('DB_TYPE')));
});

test('env validation passes on complete cloud configuration', () => {
  const ok = checkDeployment({
    rootDir: repoRoot,
    cloud: true,
    env: {
      N8N_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef',
      SUPABASE_URL: 'https://demo.supabase.co',
      N8N_BLOCK_ENV_ACCESS_IN_NODE: 'false',
      ICP_FOLDER_ID: 'folder_123',
      PUSHOVER_USER_KEY: 'user_123',
      FIRECRAWL_MCP_URL: 'https://mcp.firecrawl.dev/mcp',
      WEBHOOK_URL: 'https://accountai.onrender.com',
      DB_TYPE: 'postgresdb',
      DB_POSTGRESDB_HOST: 'aws-0-eu-central-1.pooler.supabase.com',
      DB_POSTGRESDB_PASSWORD: 'super-strong-password',
    },
  });
  assert.equal(ok.result, 'PASS', ok.errors.join('; '));
});

console.log(`${count} deploy-check tests passed.`);
