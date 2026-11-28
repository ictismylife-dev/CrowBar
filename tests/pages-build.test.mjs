import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { test } from 'node:test';

test('Pages build uses the repository path for its PWA and assets', async () => {
  const base = process.env.PAGES_BASE || '/CrowBar/';
  const origin = 'https://example.test';
  const index = await readFile('dist/index.html', 'utf8');
  const manifestUrl = new URL(`${base}manifest.webmanifest`, origin);
  const manifest = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8'));

  assert.equal(new URL(manifest.start_url, manifestUrl).pathname, base);
  assert.equal(new URL(manifest.scope, manifestUrl).pathname, base);
  assert.equal(new URL(manifest.icons[0].src, manifestUrl).pathname, `${base}crowbar.svg`);
  assert.ok(index.includes(`href="${base}crowbar.svg"`));
  assert.ok(index.includes(`href="${base}manifest.webmanifest"`));
  const script = index.match(/<script[^>]+src="([^"]+)"/)?.[1];
  const stylesheet = index.match(/<link[^>]+href="([^"]+\.css)"/)?.[1];
  for (const asset of [script, stylesheet]) {
    assert.ok(asset?.startsWith(`${base}assets/`), `Invalid asset URL: ${asset}`);
    await access(`dist/${asset.slice(base.length)}`);
  }
  await access('dist/crowbar.svg');
  await access('dist/sw.js');
});
