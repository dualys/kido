import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

test('lesson endpoint reads only supported regular files and enforces size limits', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kido-lessons-test-'));
  const dir = path.join(root, 'lessons');
  await mkdir(dir);
  process.env.KOGNITARA_PATH = root;
  const { handleLocalToolsRequest } = await import('../bin/local-tools.js');
  const server = http.createServer(async (req, res) => {
    if (!await handleLocalToolsRequest(req, res)) {
      res.writeHead(404);
      res.end();
    }
  });
  try {
    await writeFile(path.join(dir, 'first.kog'), 'Lesson content');
    await writeFile(path.join(dir, 'book.kogbook'), 'Book content');
    await writeFile(path.join(dir, '.hidden.kog'), 'hidden');
    await writeFile(path.join(dir, 'other.txt'), 'other');
    await symlink(path.join(dir, 'first.kog'), path.join(dir, 'link.kog'));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/lessons`;
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.lessons.sort((a, b) => a.name.localeCompare(b.name)), [
      { name: 'book.kogbook', content: 'Book content' },
      { name: 'first.kog', content: 'Lesson content' },
    ]);
    await writeFile(path.join(dir, 'large.kog'), Buffer.alloc(1024 * 1024 + 1));
    const oversized = await fetch(url);
    assert.equal(oversized.status, 413);
    assert.match((await oversized.json()).error, /exceeds 1 MiB/);
    const disallowed = await fetch(url, { headers: { Origin: 'https://example.com' } });
    assert.equal(disallowed.status, 403);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(root, { recursive: true, force: true });
  }
});
