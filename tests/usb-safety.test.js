import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseFreeBsdUsb } from '../bin/freebsd-usb.js';

test('FreeBSD inventory associates umass disks with GEOM partitions without enabling writes', () => {
  const cam = `scbus0 on ahcich0 bus 0:
<System Disk> at scbus0 target 0 lun 0 (da0,pass0)
scbus4 on umass-sim0 bus 0:
<USB Disk> at scbus4 target 0 lun 0 (pass3,da1)
`;
  const disks = `Geom name: da0
Providers:
1. Name: da0
   Mediasize: 1000000000 (1G)
   ident: SYSTEM
Geom name: da1
Providers:
1. Name: da1
   Mediasize: 2000000000 (2G)
   ident: USB123
`;
  const parts = `Geom name: da1
Providers:
1. Name: da1p1
   Mediasize: 1000000000 (1G)
   type: ms-basic-data
Consumers:
1. Name: da1
`;
  const result = parseFreeBsdUsb(cam, disks, parts, '/dev/da1p1 /media/usb msdosfs rw 0 0\n');
  assert.deepEqual(result.disks.map((item) => item.path), ['/dev/da1']);
  assert.deepEqual(result.devices.map((item) => item.path), ['/dev/da1p1']);
  assert.deepEqual(result.devices[0].mountpoints, ['/media/usb']);
  assert.equal(result.disks[0].canFlash, false);
  assert.equal(result.devices[0].canFormat, false);
});

test('FreeBSD API formats a USB partition only through sudo -n newfs_msdos', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'kido-bsd-test-'));
  const bin = path.join(home, 'bin');
  await mkdir(bin);
  await writeFile(path.join(bin, 'camcontrol'), `#!/bin/sh
printf '%s\\n' 'scbus4 on umass-sim0 bus 0:' '<USB> at scbus4 target 0 lun 0 (da1,pass3)'
`, { mode: 0o755 });
  await writeFile(path.join(bin, 'geom'), `#!/bin/sh
if [ "$1" = disk ]; then
  printf '%s\\n' 'Geom name: da1' 'Providers:' '1. Name: da1' ' Mediasize: 2000000000 (2G)' ' ident: USB123'
else
  printf '%s\\n' 'Geom name: da1' 'Providers:' '1. Name: da1p1' ' Mediasize: 1000000000 (1G)' 'Consumers:'
fi
`, { mode: 0o755 });
  await writeFile(path.join(bin, 'mount'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  await writeFile(path.join(bin, 'sudo'), `#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/sudo.log"
exit 0
`, { mode: 0o755 });
  const script = `
    Object.defineProperty(process, 'platform', { value: 'freebsd' });
    const http = await import('node:http');
    const { handleLocalToolsRequest } = await import('./bin/local-tools.js');
    const server = http.createServer(async (req, res) => {
      if (!await handleLocalToolsRequest(req, res)) { res.writeHead(404); res.end(); }
    });
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(), env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const [chunk] = await once(child.stdout, 'data');
    const base = `http://127.0.0.1:${Number(chunk.toString().trim())}/api/system/usb`;
    const listing = await (await fetch(base)).json();
    assert.equal(listing.devices[0].path, '/dev/da1p1');
    assert.equal(listing.devices[0].canFormat, true);
    const response = await fetch(`${base}/format`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device: '/dev/da1p1', filesystem: 'FAT32', confirmationName: 'da1p1', confirmErase: true }) });
    assert.equal(response.status, 200);
    const log = await readFile(path.join(home, 'sudo.log'), 'utf8');
    assert.match(log, /^-n newfs_msdos -F 32 \/dev\/da1p1$/m);
    assert.doesNotMatch(log, /camcontrol|geom|lsblk|mkfs\.vfat/);
  } finally {
    child.kill('SIGTERM');
    await once(child, 'exit');
    await rm(home, { recursive: true, force: true });
  }
});

test('USB discovery excludes system disks, swap and non-USB disks', { skip: process.platform !== 'linux' }, async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'kido-usb-test-'));
  const bin = path.join(home, 'bin');
  await mkdir(bin);
  const disk = (name, mountpoints, transport = 'usb', fstype = null) => ({
    name, path: `/dev/${name}`, type: 'disk', size: 1000000000, tran: transport, rm: true, mountpoints: [],
    'maj:min': `8:${name.charCodeAt(2)}`, children: [{ name: `${name}1`, path: `/dev/${name}1`, type: 'part', size: 900000000, mountpoints, fstype, 'maj:min': '8:1' }],
  });
  const data = { blockdevices: [disk('sda', ['/']), disk('sdb', ['/media/usb']), disk('sdc', [], 'usb', 'swap'), disk('sdd', [], 'sata'), disk('sde', ['/mnt/kognitara']), disk('sdf', ['/mnt/klm/vault'])] };
  await writeFile(path.join(bin, 'lsblk'), `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify(data)}'\n`, { mode: 0o755 });
  const script = `
    import http from 'node:http';
    import { handleLocalToolsRequest } from './bin/local-tools.js';
    const server = http.createServer(async (req, res) => {
      if (!await handleLocalToolsRequest(req, res)) { res.writeHead(404); res.end(); }
    });
    server.listen(0, '127.0.0.1', () => console.log(server.address().port));
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(), env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const [chunk] = await once(child.stdout, 'data');
    const base = `http://127.0.0.1:${Number(chunk.toString().trim())}/api/system/usb`;
    const listing = await (await fetch(base)).json();
    assert.deepEqual(listing.disks.map((item) => item.path), ['/dev/sdb']);
    assert.deepEqual(listing.devices.map((item) => item.path), ['/dev/sdb1']);
    const refused = await fetch(`${base}/format`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: '/dev/sda1', filesystem: 'FAT32', confirmationName: 'sda1', confirmErase: true }),
    });
    assert.equal(refused.status, 409);
  } finally {
    child.kill('SIGTERM');
    await once(child, 'exit');
    await rm(home, { recursive: true, force: true });
  }
});
