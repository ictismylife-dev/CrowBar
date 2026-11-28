import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/client.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
}).outputText
  .replace("import { createClient } from '@neon/neon-js';", 'const createClient = (options) => options;')
  .replaceAll('import.meta.env', 'globalThis.testConnectionEnv');
let moduleId = 0;

async function loadClient() {
  return import(`data:text/javascript,${encodeURIComponent(compiled)}#${moduleId++}`);
}

test('browser connection validates, persists, and overrides deployment URLs', async () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
  globalThis.testConnectionEnv = {
    VITE_NEON_AUTH_URL: 'https://deployment.example/auth',
    VITE_NEON_DATA_API_URL: 'https://deployment.example/rest/v1'
  };
  try {
    const deployment = await loadClient();
    assert.equal(deployment.connectionConfig.authUrl, 'https://deployment.example/auth');
    assert.throws(() => deployment.saveConnection({
      authUrl: 'https://user:password@example.com/auth',
      dataApiUrl: 'https://example.com/rest/v1'
    }), /without credentials/);
    assert.throws(() => deployment.saveConnection({
      authUrl: 'postgres://example.com/database',
      dataApiUrl: 'https://example.com/rest/v1'
    }), /HTTPS/);
    assert.equal(values.size, 0);

    deployment.saveConnection({
      authUrl: 'https://browser.example/auth',
      dataApiUrl: 'https://browser.example/rest/v1'
    });
    const browser = await loadClient();
    assert.equal(browser.connectionConfig.authUrl, 'https://browser.example/auth');
    assert.equal(browser.neon.dataApi.url, 'https://browser.example/rest/v1');

    globalThis.testConnectionEnv.VITE_NEON_DATA_API_URL = '';
    assert.throws(() => browser.useDeploymentConnection(), /Both deployment service URLs/);
    assert.equal(values.has('crowbar:connection'), true);
    globalThis.testConnectionEnv.VITE_NEON_DATA_API_URL = 'https://deployment.example/rest/v1';
    globalThis.localStorage.removeItem = () => { throw new Error('Storage unavailable'); };
    assert.throws(() => browser.useDeploymentConnection(), /Storage unavailable/);
    assert.equal(values.has('crowbar:connection'), true);
    globalThis.localStorage.removeItem = (key) => values.delete(key);
    browser.useDeploymentConnection();
    assert.equal(values.has('crowbar:connection'), false);
    assert.equal((await loadClient()).connectionConfig.authUrl, 'https://deployment.example/auth');

    values.set('crowbar:connection', '{broken');
    const corrupt = await loadClient();
    assert.equal(corrupt.neon, null);
    assert.match(corrupt.connectionError, /Unable to read the saved connection/);
    assert.equal(corrupt.hasBrowserConnection, true);

    values.set('crowbar:theme', 'light');
    values.set('crowbar:dashboard:test', 'snapshot');
    globalThis.localStorage.removeItem = () => { throw new Error('Storage unavailable'); };
    assert.throws(() => corrupt.resetBrowserConnection(), /Storage unavailable/);
    assert.equal(values.get('crowbar:connection'), '{broken');
    globalThis.localStorage.removeItem = (key) => values.delete(key);
    corrupt.resetBrowserConnection();
    assert.equal(values.has('crowbar:connection'), false);
    assert.equal(values.get('crowbar:theme'), 'light');
    assert.equal(values.get('crowbar:dashboard:test'), 'snapshot');

    globalThis.localStorage.setItem = () => { throw new Error('Storage unavailable'); };
    assert.throws(() => deployment.saveConnection({
      authUrl: 'https://browser.example/auth',
      dataApiUrl: 'https://browser.example/rest/v1'
    }), /Storage unavailable/);
  } finally {
    delete globalThis.localStorage;
    delete globalThis.testConnectionEnv;
  }
});
