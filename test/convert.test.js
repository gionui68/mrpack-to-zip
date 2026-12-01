import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { isSafePath, mrpackToZip, shouldIncludeFile } from '../src/index.js';

async function samplePack() {
  const zip = new JSZip();
  zip.file('modrinth.index.json', JSON.stringify({
    formatVersion: 1, game: 'minecraft', versionId: '1.2.0', name: 'Test Pack',
    dependencies: { minecraft: '1.21.1', 'fabric-loader': '0.16.5' },
    files: [
      { path: 'mods/sodium.jar', downloads: ['https://cdn.example/sodium.jar'], env: { client: 'required', server: 'unsupported' }, hashes: {}, fileSize: 3 },
      { path: 'mods/lithium.jar', downloads: ['https://broken.example/l.jar', 'https://cdn.example/lithium.jar'], env: { client: 'required', server: 'required' }, hashes: {}, fileSize: 3 },
      { path: 'mods/missing.jar', downloads: ['https://broken.example/missing.jar'], hashes: {}, fileSize: 3 },
      { path: '../evil.jar', downloads: ['https://cdn.example/evil.jar'], hashes: {}, fileSize: 3 },
    ],
  }));
  zip.file('overrides/config/a.txt', 'base');
  zip.file('client-overrides/options.txt', 'client');
  zip.file('server-overrides/server.properties', 'motd=test');
  return zip.generateAsync({ type: 'uint8array' });
}

const fakeFetch = async (url) => url.startsWith('https://cdn.example/')
  ? new Response(new Uint8Array([1, 2, 3]))
  : new Response('nope', { status: 404 });

test('launcher ZIP downloads mods, applies client overrides and reports failures', async () => {
  const result = await mrpackToZip(await samplePack(), { fetch: fakeFetch });
  const out = await JSZip.loadAsync(result.zip);
  assert.equal(result.fileName, 'Test Pack.zip');
  assert.ok(out.file('mods/sodium.jar'));
  assert.ok(out.file('mods/lithium.jar'));
  assert.ok(out.file('config/a.txt'));
  assert.ok(out.file('options.txt'));
  assert.equal(out.file('server.properties'), null);
  assert.equal(out.file('../evil.jar'), null);
  assert.match(await out.file('FAILED_DOWNLOADS.txt').async('string'), /mods\/missing\.jar/);
  assert.deepEqual([result.summary.included, result.summary.failedDownloads, result.summary.unsafePaths], [2, 1, 1]);
});

test('server ZIP drops client-only mods and adds setup notes', async () => {
  const result = await mrpackToZip(await samplePack(), { target: 'server', fetch: fakeFetch });
  const out = await JSZip.loadAsync(result.zip);
  assert.equal(result.fileName, 'Test Pack-server.zip');
  assert.equal(out.file('mods/sodium.jar'), null);
  assert.ok(out.file('server.properties'));
  assert.match(await out.file('SERVER-SETUP.txt').async('string'), /fabric-loader 0\.16\.5/);
  assert.equal(result.summary.skippedForSide, 1);
});

test('helpers', async () => {
  assert.equal(isSafePath('mods/a.jar'), true);
  assert.equal(isSafePath('C:/x.jar'), false);
  assert.equal(shouldIncludeFile({ client: 'optional' }, 'launcher'), true);
  await assert.rejects(mrpackToZip(await new JSZip().generateAsync({ type: 'uint8array' })), /modrinth\.index\.json/);
});
