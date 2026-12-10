import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function withServer(run) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'kido-nocturne-'));
  const kognitara = path.join(home, 'kognitara');
  const script = `
    import http from 'node:http';
    import { handleLocalToolsRequest } from './bin/local-tools.js';
    const server = http.createServer(async (req, res) => {
      if (!await handleLocalToolsRequest(req, res)) { res.writeHead(404); res.end(); }
    });
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(),
    env: { ...process.env, HOME: home, KOGNITARA_PATH: kognitara },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const [chunk] = await once(child.stdout, 'data');
    const base = `http://127.0.0.1:${Number(chunk.toString().trim())}`;
    await run(base);
  } finally {
    child.kill('SIGTERM');
    await once(child, 'exit');
    await rm(home, { recursive: true, force: true });
  }
}

test('compose writes a prime-tuned nocturne when the archive is silent', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/api/playlists/compose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'Bach', concepts: [{ id: 'bach', label: 'Bach', description: 'Counterpoint heard as architecture.' }] }),
    });
    assert.equal(response.status, 201);
    const { playlist } = await response.json();
    assert.equal(playlist.title, 'Counterpoint as seen by Bach');
    assert.equal(playlist.tracks.length, 8);
    assert.deepEqual(playlist.tracks.map((track) => track.prime), [2, 3, 5, 7, 11, 13, 17, 19]);
    assert.ok(playlist.tracks.every((track) => track.synthMode === 'pulsar-counterpoint' && !track.fileId));
    const listed = await (await fetch(`${base}/api/playlists`)).json();
    assert.equal(listed.playlists[0].id, playlist.id);
  });
});

test('audio streaming honors Range and refuses documents', async () => {
  await withServer(async (base) => {
    const audio = Buffer.from('0123456789').toString('base64');
    const uploaded = await fetch(`${base}/api/exhalis/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: [{ relativePath: 'bach-prelude.mp3', content: audio }, { relativePath: 'note.txt', content: Buffer.from('hello').toString('base64') }] }),
    });
    assert.equal(uploaded.status, 201);
    const { files } = await uploaded.json();
    const mp3 = files.find((file) => file.relativePath.endsWith('.mp3'));
    const text = files.find((file) => file.relativePath.endsWith('.txt'));
    const partial = await fetch(`${base}/api/audio/stream/${mp3.id}`, { headers: { Range: 'bytes=2-5' } });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), 'bytes 2-5/10');
    assert.equal(partial.headers.get('accept-ranges'), 'bytes');
    assert.equal(await partial.text(), '2345');
    const missing = await fetch(`${base}/api/audio/stream/${mp3.id}`, { headers: { Range: 'bytes=40-50' } });
    assert.equal(missing.status, 416);
    const refused = await fetch(`${base}/api/audio/stream/${text.id}`);
    assert.equal(refused.status, 415);
    const composed = await fetch(`${base}/api/playlists/compose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: 'Bach', concepts: [{ id: 'bach', label: 'Bach', description: 'A name in the archive.' }] }),
    });
    const { playlist } = await composed.json();
    assert.equal(playlist.tracks.length, 1);
    assert.equal(playlist.tracks[0].fileId, mp3.id);
    assert.equal(playlist.tracks[0].synthMode, undefined);
  });
});
