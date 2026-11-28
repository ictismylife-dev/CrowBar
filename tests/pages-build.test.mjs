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
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((entry) => entry.sizes === `${size}x${size}`);
    assert.ok(icon);
    assert.equal(icon.type, 'image/png');
    assert.equal(new URL(icon.src, manifestUrl).pathname, `${base}crowbar-${size}.png`);
    const png = await readFile(`dist/crowbar-${size}.png`);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(index.includes(`href="${base}crowbar-192.png"`));
  assert.ok(index.includes(`href="${base}manifest.webmanifest"`));
  const script = index.match(/<script[^>]+src="([^"]+)"/)?.[1];
  const stylesheet = index.match(/<link[^>]+href="([^"]+\.css)"/)?.[1];
  for (const asset of [script, stylesheet]) {
    assert.ok(asset?.startsWith(`${base}assets/`), `Invalid asset URL: ${asset}`);
    await access(`dist/${asset.slice(base.length)}`);
  }
  const serviceWorker = await readFile('dist/sw.js', 'utf8');
  assert.ok(serviceWorker.includes('crowbar-192.png'));
  assert.ok(serviceWorker.includes('crowbar-512.png'));
});
