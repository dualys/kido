import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

test('seed submission is idempotent and does not retry uncertain outcomes', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'kido-seeds-test-'));
  const command = path.join(home, 'klm');
  await writeFile(command, `#!/bin/sh
echo "$3" >> "$HOME/calls"
case "$3" in
  busy) echo 'KLM memory is already in use' >&2; exit 1 ;;
  uncertain) echo 'partial result' >&2; exit 0 ;;
  *) echo "Study focus '$3' memorized" >&2; echo 'Kōgnitara added to the registry!' >&2 ;;
esac
`, { mode: 0o755 });
  const script = `
    import http from 'node:http';
    import { handleLocalToolsRequest } from './bin/local-tools.js';
    const server = http.createServer(async (req, res) => {
      if (!await handleLocalToolsRequest(req, res)) { res.writeHead(404); res.end(); }
    });
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(), env: { ...process.env, HOME: home, KLM_BIN: command }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const [chunk] = await once(child.stdout, 'data');
    const url = `http://127.0.0.1:${Number(chunk.toString().trim())}/api/seeds`;
    async function submit(id, topic) {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, topic }) });
      return { status: response.status, body: await response.json() };
    }
    const successId = 'c3ad356a-0cf9-4ad0-8d16-975ea333c17c';
    const uncertainId = '4f633f5f-d426-4d86-b1cc-c28d51e141ba';
    const busyId = 'f7f0e843-f303-4c23-a653-36b69904154f';
    assert.equal((await submit(successId, 'ocean')).body.state, 'submitted');
    assert.equal((await submit(successId, 'ocean')).body.state, 'submitted');
    assert.equal((await submit(successId, 'other')).status, 409);
    assert.equal((await submit(uncertainId, 'uncertain')).body.state, 'uncertain');
    assert.equal((await submit(uncertainId, 'uncertain')).status, 409);
    assert.equal((await submit(busyId, 'busy')).body.state, 'retryable');
    assert.equal((await submit(busyId, 'busy')).body.state, 'retryable');
    assert.deepEqual((await readFile(path.join(home, 'calls'), 'utf8')).trim().split('\n'), ['ocean', 'uncertain', 'busy', 'busy']);
  } finally {
    child.kill('SIGTERM');
    await once(child, 'exit');
    await rm(home, { recursive: true, force: true });
  }
});
