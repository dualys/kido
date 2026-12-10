import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';

const available = ['qemu-img', 'mformat', 'mcopy', 'mtype'].every((name) =>
  spawnSync('which', [name], { stdio: 'ignore' }).status === 0);

test('FAT32 exports can be saved, tagged, rebuilt and removed', { skip: !available, timeout: 60000 }, async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'kido-release-test-'));
  const script = `
    import http from 'node:http';
    import { handleLocalToolsRequest } from './bin/local-tools.js';
    const server = http.createServer(async (req, res) => {
      if (!await handleLocalToolsRequest(req, res)) { res.writeHead(404); res.end(); }
    });
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(), env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const [chunk] = await once(child.stdout, 'data');
    const base = `http://127.0.0.1:${Number(chunk.toString().trim())}/api`;
    async function request(url, method = 'GET', body) {
      const response = await fetch(`${base}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      const result = await response.json();
      assert.ok(response.ok, JSON.stringify(result));
      return result;
    }
    const job = await request('/export/img', 'POST', { sizeMiB: 64, branches: ['Brain 1'], exportData: { tree: { concepts: [{ id: 'family' }], edges: [] }, cache: {} } });
    let status;
    for (let count = 0; count < 100; count++) {
      status = await request(`/export/img/${job.id}`);
      if (['ready', 'error'].includes(status.status)) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(status.status, 'ready', status.error);
    const release = await request('/system/releases', 'POST', { jobId: job.id, tags: ['monthly', 'latest'] });
    assert.match(release.name, /^kido-\d{4}\.\d{2}\.01\.img$/);
    const image = path.join(home, '.kido/local-tools/releases', release.name);
    const content = spawnSync('mtype', ['-i', image, '::/kido-knowledge/knowledge-tree.json'], { encoding: 'utf8' });
    assert.equal(content.status, 0, content.stderr);
    assert.equal(JSON.parse(content.stdout).concepts[0].id, 'family');
    const refused = await fetch(`${base}/system/usb/flash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: '/dev/sda', image: release.name, confirmationName: 'sda', confirmationAgain: 'incorrect', confirmErase: true }),
    });
    assert.equal(refused.status, 400);
    await request(`/system/releases/${release.name}/tags`, 'POST', { tags: ['custom'] });
    assert.deepEqual((await request('/system/releases')).releases[0].tags, ['custom']);
    await request(`/system/releases/${release.name}/rebuild`, 'POST');
    assert.equal(spawnSync('mtype', ['-i', image, '::/kido-knowledge/knowledge-tree.json']).status, 0);
    await request(`/system/releases/${release.name}`, 'DELETE');
    assert.deepEqual(JSON.parse(await readFile(path.join(home, '.kido/local-tools/releases/manifest.json'), 'utf8')).releases, []);
  } finally {
    child.kill('SIGTERM');
    await once(child, 'exit');
    await rm(home, { recursive: true, force: true });
  }
});
