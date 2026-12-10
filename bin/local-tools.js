import { spawn } from 'node:child_process';
import { constants, createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { parseFreeBsdUsb } from './freebsd-usb.js';

const DATA_DIR = path.join(os.homedir(), '.kido', 'local-tools');
const FILES_DIR = path.join(DATA_DIR, 'exhalis');
const EXPORTS_DIR = path.join(DATA_DIR, 'exports');
const RELEASES_DIR = path.join(DATA_DIR, 'releases');
const SEEDS_DIR = path.join(DATA_DIR, 'seeds');
const RELEASES_MANIFEST = path.join(RELEASES_DIR, 'manifest.json');
const WHITELIST_FILE = path.join(DATA_DIR, 'exhalis-whitelist.json');
const AUDIO_EXTENSIONS = new Set(['.mp3', '.ogg', '.flac', '.wav', '.opus', '.m4a']);
const ALLOWED_EXTENSIONS = new Set(['.txt', '.md', '.pdf', '.json', '.csv', ...AUDIO_EXTENSIONS]);
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;
const MAX_UPLOAD_BYTES = MAX_AUDIO_BYTES;
const MAX_UPLOAD_JSON_BYTES = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 1024 * 1024;
const MAX_EXPORT_BYTES = 12 * 1024 * 1024;
const MAX_EXPORT_MIB = 4096;
const LESSONS_DIR = path.join(process.env.KOGNITARA_PATH || '/mnt/kognitara', 'lessons');
const LOCAL_SERVER_PORT = Number(process.env.PORT) || 9987;
const ALLOWED_ORIGINS = new Set([
  `http://localhost:${LOCAL_SERVER_PORT}`,
  `http://127.0.0.1:${LOCAL_SERVER_PORT}`,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);
const activeProcesses = new Set();
const activeFormats = new Set();
const exportJobs = new Map();
let releaseOperation = false;
let usbOperation = false;

function requestError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw requestError('Request body must be a JSON object.');
  }
  return value;
}

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function isLoopback(req) {
  const address = req.socket.remoteAddress || '';
  return address === '::1' || address === '127.0.0.1' || address.startsWith('::ffff:127.');
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED_ORIGINS.has(origin);
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Range, Content-Length');
  }
}

async function readJson(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) {
      throw requestError('Request body is too large.', 413);
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw requestError('Request body must be valid JSON.');
  }
}

async function loadWhitelist() {
  try {
    const raw = await fs.readFile(WHITELIST_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) throw new Error('Whitelist data is not an array.');
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveWhitelist(entries) {
  await fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  const tempFile = `${WHITELIST_FILE}.${randomUUID()}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(entries, null, 2), { mode: 0o600, flag: 'wx' });
  await fs.rename(tempFile, WHITELIST_FILE);
}

function safeRelativePath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) {
    throw requestError('Each selected file must have a valid relative path.');
  }
  if (value.includes('\\') || value.startsWith('/') || containsControlCharacter(value)) {
    throw requestError('Absolute paths and backslashes are not allowed.');
  }
  const parts = value.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.startsWith('.'))) {
    throw requestError('Hidden files and path traversal are not allowed.');
  }
  if (!ALLOWED_EXTENSIONS.has(path.posix.extname(parts.at(-1)).toLowerCase())) {
    throw requestError('Only TXT, MD, PDF, JSON, CSV, MP3, OGG, FLAC, WAV, OPUS, and M4A files are allowed.');
  }
  return parts;
}

function containedPath(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

function containsControlCharacter(value) {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

async function storeSelectedFiles(files) {
  if (!Array.isArray(files) || files.length === 0 || files.length > 100) {
    throw requestError('Select between 1 and 100 files.');
  }

  const prepared = [];
  let totalBytes = 0;
  for (const file of files) {
    if (!file || typeof file !== 'object' || Array.isArray(file)) {
      throw requestError('Each selected file must include a relative path and file content.');
    }
    const parts = safeRelativePath(file?.relativePath);
    if (typeof file.content !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.content)) {
      throw requestError('A selected file contains invalid encoded data.');
    }
    const bytes = Buffer.from(file.content, 'base64');
    const limit = fileByteLimit(parts.at(-1));
    if (bytes.toString('base64') !== file.content || bytes.length > limit) {
      throw requestError(`A file is invalid or exceeds the ${limit === MAX_AUDIO_BYTES ? '50' : '10'} MiB per-file limit.`);
    }
    totalBytes += bytes.length;
    if (totalBytes > MAX_UPLOAD_BYTES) throw requestError('The total upload exceeds the 25 MiB limit.');
    prepared.push({ parts, bytes });
  }

  await fs.mkdir(FILES_DIR, { recursive: true, mode: 0o700 });
  const previous = await loadWhitelist();
  const createdDirs = [];
  const newEntries = [];
  try {
    for (const item of prepared) {
      const id = randomUUID();
      const entryDir = path.join(FILES_DIR, id);
      await fs.mkdir(entryDir, { mode: 0o700 });
      createdDirs.push(entryDir);

      let parent = entryDir;
      for (const part of item.parts.slice(0, -1)) {
        parent = path.join(parent, part);
        await fs.mkdir(parent, { mode: 0o700 });
        const realParent = await fs.realpath(parent);
        if (!containedPath(await fs.realpath(entryDir), realParent)) {
          throw new Error('Selected path escaped the private file area.');
        }
      }

      const entryRoot = await fs.realpath(entryDir);
      const realParent = await fs.realpath(parent);
      if (realParent !== entryRoot && !containedPath(entryRoot, realParent)) {
        throw new Error('Selected path escaped the private file area.');
      }
      const storedPath = path.join(parent, item.parts.at(-1));
      if (!containedPath(entryRoot, storedPath)) throw new Error('Invalid stored file path.');
      await fs.writeFile(storedPath, item.bytes, { flag: 'wx', mode: 0o600 });

      newEntries.push({
        id,
        name: item.parts.at(-1),
        relativePath: item.parts.join('/'),
        size: item.bytes.length,
        status: 'Authorized',
        createdAt: new Date().toISOString(),
      });
    }
    await saveWhitelist([...previous, ...newEntries]);
    return newEntries;
  } catch (error) {
    await Promise.all(createdDirs.map((directory) => fs.rm(directory, { recursive: true, force: true })));
    throw error;
  }
}

async function findStoredFile(entry) {
  const entryRoot = await fs.realpath(path.join(FILES_DIR, entry.id));
  const parts = safeRelativePath(entry.relativePath);
  const candidate = path.resolve(entryRoot, ...parts);
  const realFile = await fs.realpath(candidate);
  if (!containedPath(entryRoot, realFile)) throw new Error('Stored file is outside the authorized area.');
  const stat = await fs.stat(realFile);
  if (!stat.isFile() || stat.size > fileByteLimit(entry.relativePath || entry.name)) throw new Error('Stored file is not a supported regular file.');
  return realFile;
}

async function listLessons() {
  let entries;
  try {
    entries = await fs.readdir(LESSONS_DIR, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const lessons = [];
  let totalBytes = 0;
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.') || !['.kog', '.kogbook'].includes(path.extname(entry.name).toLowerCase())) continue;
    if (lessons.length >= 1000) throw requestError('The lessons directory contains more than 1000 supported files.', 413);
    const handle = await fs.open(path.join(LESSONS_DIR, entry.name), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > 1024 * 1024) throw requestError(`Lesson ${entry.name} is not a regular file or exceeds 1 MiB.`, 413);
      totalBytes += stat.size;
      if (totalBytes > MAX_EXPORT_BYTES) throw requestError('Lessons exceed the 12 MiB total limit.', 413);
      lessons.push({ name: entry.name, content: await handle.readFile('utf8') });
    } finally {
      await handle.close();
    }
  }
  return lessons;
}

function runCommand(command, args, timeoutMs = 10000, includeStderr = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    activeProcesses.add(child);
    let stdout = '';
    let stderr = '';
    let finished = false;
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error(`${command} timed out after ${timeoutMs} ms.`));
    }, timeoutMs);

    function finish(error, result) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      activeProcesses.delete(child);
      if (error) reject(error);
      else resolve(result);
    }

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 1024 * 1024) stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 16 * 1024) stderr += chunk.toString();
    });
    child.once('error', (error) => finish(requestError(`${command} could not start: ${error.message}`, 500)));
    child.once('close', (code) => {
      if (code === 0) finish(null, includeStderr ? { stdout, stderr } : stdout);
      else finish(requestError(`${command} failed (${code ?? 'no exit code'}): ${stderr.trim() || 'no diagnostic output'}`, 500));
    });
  });
}

async function saveSeedRecord(file, record) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

async function submitSeed(body) {
  requireObject(body);
  const { id } = body;
  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw requestError('Invalid seed identifier.');
  }
  if (!topic || topic.length > 200 || containsControlCharacter(topic)) throw requestError('Seed topic must be between 1 and 200 characters without control characters.');
  await fs.mkdir(SEEDS_DIR, { recursive: true, mode: 0o700 });
  const file = path.join(SEEDS_DIR, `${id.toLowerCase()}.json`);
  const running = { id, topic, state: 'running', message: 'Study command is running.' };
  try {
    await fs.writeFile(file, JSON.stringify(running), { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const previous = JSON.parse(await fs.readFile(file, 'utf8'));
    if (previous.topic !== topic) throw requestError('Seed identifier already belongs to another topic.', 409);
    if (previous.state === 'submitted') return previous;
    if (previous.state !== 'retryable') throw requestError('This seed may already have been processed; inspect the local seed record before retrying.', 409);
    // Atomically claim a retry without allowing two browser tabs to run it.
    const lock = `${file}.lock`;
    let handle;
    try {
      handle = await fs.open(lock, 'wx', 0o600);
    } catch (lockError) {
      if (lockError.code === 'EEXIST') throw requestError('This seed is already being submitted.', 409);
      throw lockError;
    }
    try {
      const current = JSON.parse(await fs.readFile(file, 'utf8'));
      if (current.state !== 'retryable') throw requestError('This seed is already being submitted.', 409);
      await saveSeedRecord(file, running);
    } finally {
      await handle.close();
      await fs.rm(lock, { force: true });
    }
  }
  let record;
  try {
    const result = await runCommand(process.env.KLM_BIN || 'klm', ['study', '--', topic], 120000, true);
    const acceptedAt = result.stderr.lastIndexOf(`Study focus '${topic}' memorized`);
    const savedAt = result.stderr.lastIndexOf('Kōgnitara added to the registry!');
    if (acceptedAt < 0 || savedAt < acceptedAt) {
      record = { id, topic, state: 'uncertain', message: 'The CLI did not confirm both the study and registry write. Inspect the engine before retrying.' };
    } else {
      record = { id, topic, state: 'submitted', message: 'Study topic queued in Kōgnitara.' };
    }
  } catch (error) {
    const locked = error.message.includes('KLM memory is already in use');
    record = { id, topic, state: locked ? 'retryable' : 'uncertain', message: error.message };
  }
  await saveSeedRecord(file, record);
  return record;
}

function listMounts(node) {
  const values = node.mountpoints ?? node.mountpoint;
  if (Array.isArray(values)) return values.filter((value) => typeof value === 'string' && value);
  return typeof values === 'string' && values ? [values] : [];
}

const MEMORY_MOUNTS = ['/mnt/kognitara', '/mnt/klm'];

function isProtectedMount(mountpoint) {
  if (typeof mountpoint !== 'string' || !mountpoint) return false;
  const systemMounts = new Set(['/', '/boot', '/boot/efi', '/efi', '/usr', '/var', '/home', ...MEMORY_MOUNTS]);
  if (systemMounts.has(mountpoint)) return true;
  if (!path.isAbsolute(mountpoint)) return false;
  const normalized = path.posix.normalize(mountpoint).replace(/\/+$/, '') || '/';
  if (systemMounts.has(normalized)) return true;
  const roots = [...MEMORY_MOUNTS];
  const configured = process.env.KOGNITARA_PATH;
  if (configured && path.isAbsolute(configured)) roots.push(path.posix.normalize(configured).replace(/\/+$/, '') || '/');
  return roots.some((root) => root !== '/' && (normalized === root || normalized.startsWith(`${root}/`)));
}

function hasRootMount(node) {
  return listMounts(node).some(isProtectedMount) || (node.children ?? []).some(hasRootMount);
}

function fileByteLimit(filename) {
  return AUDIO_EXTENSIONS.has(path.posix.extname(String(filename)).toLowerCase()) ? MAX_AUDIO_BYTES : MAX_FILE_BYTES;
}

function collectPartitions(node, parentDisk, result) {
  if (node.type === 'part') {
    result.push({
      name: node.name,
      path: node.path || `/dev/${node.name}`,
      parent: parentDisk.name,
      size: node.size,
      type: node.type,
      mountpoints: listMounts(node),
      filesystem: node.fstype || '',
      majorMinor: node['maj:min'] || '',
      canFormat: true,
    });
  }
  for (const child of node.children ?? []) collectPartitions(child, parentDisk, result);
}

function collectMounts(node) {
  return [...listMounts(node), ...(node.children ?? []).flatMap(collectMounts)];
}

function containsSwap(node) {
  return String(node.fstype ?? '').toLowerCase() === 'swap' || (node.children ?? []).some(containsSwap);
}

async function getUsbTopology() {
  if (process.platform === 'freebsd') {
    const [cam, disks, parts, mounts] = await Promise.all([
      runCommand('camcontrol', ['devlist', '-v'], 8000),
      runCommand('geom', ['disk', 'list'], 8000),
      runCommand('geom', ['part', 'list'], 8000),
      runCommand('mount', ['-p'], 8000),
    ]);
    const parsed = parseFreeBsdUsb(cam, disks, parts, mounts);
    const blocked = (mountpoints) => (mountpoints ?? []).some(isProtectedMount);
    return {
      devices: parsed.devices.filter((device) => !blocked(device.mountpoints)).map((device) => ({ ...device, canFormat: true })),
      disks: parsed.disks.filter((disk) => !blocked(disk.mountpoints)),
      warning: 'FreeBSD formatting uses sudo -n for umount and newfs_msdos/mkfs only. Flashing stays disabled.',
    };
  }
  if (process.platform !== 'linux') throw requestError(`USB discovery is not supported on ${process.platform}.`, 501);
  const output = await runCommand('lsblk', [
    '-J', '-b', '-o', 'NAME,PATH,SIZE,TYPE,RM,TRAN,MOUNTPOINTS,FSTYPE,MAJ:MIN,SERIAL',
  ], 8000);
  const data = JSON.parse(output);
  const devices = [];
  const disks = [];
  const rootVerified = (data.blockdevices ?? []).some((disk) => collectMounts(disk).includes('/'));
  for (const disk of data.blockdevices ?? []) {
    const removable = String(disk.tran ?? '').toLowerCase() === 'usb';
    if (!removable || disk.type !== 'disk' || !/^sd[a-z]+$/.test(disk.name) || disk.path !== `/dev/${disk.name}` || hasRootMount(disk) || containsSwap(disk)) continue;
    collectPartitions(disk, disk, devices);
    if (rootVerified && String(disk.tran ?? '').toLowerCase() === 'usb') {
      disks.push({ name: disk.name, path: disk.path, size: Number(disk.size), majorMinor: disk['maj:min'] || '', serial: disk.serial || '', mountpoints: collectMounts(disk), canFlash: Boolean(disk.serial) });
    }
  }
  if (!rootVerified) for (const device of devices) device.canFormat = false;
  return { devices, disks };
}

async function getUsbDevices() {
  return (await getUsbTopology()).devices;
}

async function withUsbLock(action) {
  if (usbOperation) throw requestError('Another USB operation is running.', 409);
  usbOperation = true;
  try { return await action(); } finally { usbOperation = false; }
}

const USB_PRIVILEGED_COMMANDS = new Set(['umount', 'mkfs.ext4', 'mkfs.exfat', 'mkfs.vfat', 'newfs_msdos']);

function formatCommand(filesystem) {
  if (process.platform === 'freebsd') {
    if (filesystem === 'FAT32') return ['newfs_msdos', ['-F', '32']];
    if (filesystem === 'exFAT') return ['mkfs.exfat', []];
    return ['mkfs.ext4', ['-F']];
  }
  if (filesystem === 'ext4') return ['mkfs.ext4', ['-F']];
  if (filesystem === 'exFAT') return ['mkfs.exfat', []];
  return ['mkfs.vfat', ['-F', '32']];
}

async function runUsbPrivileged(command, args, timeoutMs) {
  if (!USB_PRIVILEGED_COMMANDS.has(command) || args.some((arg) => typeof arg !== 'string' || arg.startsWith('-') && arg !== '-F' && arg !== '-n' && arg !== '32')) {
    throw requestError('Refusing an unexpected privileged command.', 500);
  }
  await runCommand('sudo', ['-n', command, ...args], timeoutMs);
}

async function formatUsb(body) {
  return withUsbLock(() => formatUsbUnlocked(body));
}

async function formatUsbUnlocked(body) {
  requireObject(body);
  const { device, filesystem, confirmationName, confirmErase } = body;
  if (typeof device !== 'string' || !/^\/dev\/[A-Za-z0-9._+-]+$/.test(device)) {
    throw requestError('Invalid device path.');
  }

  if (!['ext4', 'exFAT', 'FAT32'].includes(filesystem)) throw requestError('Unsupported filesystem.');
  const deviceName = path.basename(device);
  if (confirmationName !== deviceName || confirmErase !== true) {
    throw requestError('Type the exact device name and confirm the second warning before formatting.');
  }
  if (activeFormats.has(device)) throw requestError('This device is already being formatted.', 409);
  activeFormats.add(device);
  try {
    const currentDevices = await getUsbDevices();
    const target = currentDevices.find((entry) => entry.path === device && entry.canFormat);
    if (!target) throw requestError('The device is no longer an eligible removable USB partition.', 409);

    for (const mountpoint of target.mountpoints) {
      if (!path.isAbsolute(mountpoint) || isProtectedMount(mountpoint)) {
        throw requestError('Refusing to unmount a system or memory mount point.', 409);
      }
      await runUsbPrivileged('umount', [mountpoint], 15000);
    }

    const refreshedTarget = (await getUsbDevices()).find((entry) => entry.path === device);
    if (!refreshedTarget || refreshedTarget.majorMinor !== target.majorMinor || refreshedTarget.mountpoints.length > 0) {
      throw requestError('The USB device changed or is still mounted; formatting was cancelled.', 409);
    }

    const [formatter, formatterArgs] = formatCommand(filesystem);
    await runUsbPrivileged(formatter, [...formatterArgs, device], 120000);
    return { device, filesystem, status: 'formatted' };
  } finally {
    activeFormats.delete(device);
  }
}

function linuxDeviceNumber(value) {
  const number = BigInt(value);
  const major = ((number >> 8n) & 0xfffn) | ((number >> 32n) & 0xfffff000n);
  const minor = (number & 0xffn) | ((number >> 12n) & 0xffffff00n);
  return `${major}:${minor}`;
}

async function flashUsb(body) {
  requireObject(body);
  const { device, confirmationName, confirmationAgain, confirmErase } = body;
  const name = releaseName(body.image);
  if (typeof device !== 'string' || !/^\/dev\/sd[a-z]+$/.test(device)) throw requestError('Select a detected USB disk.');
  if (confirmationName !== path.basename(device) || confirmationAgain !== path.basename(device) || confirmErase !== true) {
    throw requestError('Type the exact disk name twice and confirm data loss.');
  }
  return withUsbLock(() => withReleaseLock(async () => {
    const releases = await loadReleases();
    if (!releases.some((entry) => entry.name === name)) throw requestError('Release not found.', 404);
    const image = await fs.open(path.join(RELEASES_DIR, name), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const imageStat = await image.stat();
      if (!imageStat.isFile() || imageStat.size === 0) throw requestError('Invalid release image.', 409);
      const target = (await getUsbTopology()).disks.find((disk) => disk.path === device);
      if (!target || !target.majorMinor || !target.serial || target.size < imageStat.size) {
        throw requestError('Disk is not eligible, has no serial number, or is smaller than the image.', 409);
      }
      for (const mountpoint of target.mountpoints) {
        if (!path.isAbsolute(mountpoint) || mountpoint === '/') throw requestError('Refusing to unmount a system or invalid mount point.', 409);
        await runCommand('umount', [mountpoint], 15000);
      }
      const refreshed = (await getUsbTopology()).disks.find((disk) => disk.path === device);
      if (!refreshed || refreshed.majorMinor !== target.majorMinor || refreshed.serial !== target.serial || refreshed.size !== target.size || refreshed.mountpoints.length) {
        throw requestError('The disk changed or remains mounted; flash cancelled.', 409);
      }
      const output = await fs.open(device, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_EXCL);
      try {
        const stat = await output.stat();
        if (!stat.isBlockDevice() || linuxDeviceNumber(stat.rdev) !== target.majorMinor) throw requestError('Device identity changed; flash cancelled.', 409);
        await pipeline(image.createReadStream({ autoClose: false }), output.createWriteStream({ autoClose: false }));
        await output.sync();
      } finally {
        await output.close();
      }
      return { device, image: name, status: 'flashed' };
    } finally {
      await image.close();
    }
  }));
}

async function buildImage(imagePath, stagingDir, sizeMiB, branches, exportData) {
  const dataDir = path.join(stagingDir, 'kido-knowledge');
  await fs.mkdir(dataDir, { mode: 0o700 });
  await fs.writeFile(path.join(dataDir, 'knowledge-tree.json'), JSON.stringify({ branches, ...exportData.tree }, null, 2), { mode: 0o600, flag: 'wx' });
  await fs.writeFile(path.join(dataDir, 'kido-cache.json'), JSON.stringify(exportData.cache, null, 2), { mode: 0o600, flag: 'wx' });
  await fs.writeFile(path.join(dataDir, 'manifest.json'), JSON.stringify({ format: 'FAT32', createdAt: new Date().toISOString(), branches }, null, 2), { mode: 0o600, flag: 'wx' });
  await runCommand('qemu-img', ['create', '-f', 'raw', imagePath, `${sizeMiB}M`], 60000);
  await runCommand('mformat', ['-i', imagePath, '-F', '::'], 120000);
  await runCommand('mcopy', ['-s', '-i', imagePath, dataDir, '::/'], 180000);
}

function scheduleExport(job, sizeMiB, branches, exportData) {
  setImmediate(async () => {
    let stagingDir;
    let imagePath;
    try {
      job.status = 'running';
      job.progress = 5;
      await fs.mkdir(EXPORTS_DIR, { recursive: true, mode: 0o700 });
      stagingDir = await fs.mkdtemp(path.join(EXPORTS_DIR, `build-${job.id}-`));
      job.progress = 15;
      imagePath = path.join(EXPORTS_DIR, `${job.id}.img`);
      await buildImage(imagePath, stagingDir, sizeMiB, branches, exportData);
      job.progress = 100;
      job.status = 'ready';
      job.filePath = imagePath;
      job.recipe = { sizeMiB, branches, exportData };
      job.expiresAt = Date.now() + 60 * 60 * 1000;
      const expiry = setTimeout(async () => {
        await fs.rm(imagePath, { force: true });
        exportJobs.delete(job.id);
      }, 60 * 60 * 1000);
      expiry.unref?.();
    } catch (error) {
      if (imagePath) await fs.rm(imagePath, { force: true }).catch(() => {});
      job.status = 'error';
      job.error = error.message;
      job.progress = 0;
      console.error(`Kido export ${job.id} failed: ${error.message}`);
      const expiry = setTimeout(() => exportJobs.delete(job.id), 60 * 60 * 1000);
      expiry.unref?.();
    } finally {
      if (stagingDir) await fs.rm(stagingDir, { recursive: true, force: true }).catch((error) => {
        console.error(`Could not clean export staging directory: ${error.message}`);
      });
    }
  });
}

async function loadReleases() {
  try {
    const data = JSON.parse(await fs.readFile(RELEASES_MANIFEST, 'utf8'));
    if (!Array.isArray(data.releases)) throw new Error('Invalid release manifest.');
    return data.releases;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveReleases(releases) {
  const temp = path.join(RELEASES_DIR, `manifest-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temp, JSON.stringify({ releases }, null, 2), { mode: 0o600, flag: 'wx' });
    await fs.rename(temp, RELEASES_MANIFEST);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

function releaseName(value) {
  if (typeof value !== 'string' || !/^kido-\d{4}\.(0[1-9]|1[0-2])\.01(?:-[a-zA-Z0-9_-]{1,32})?\.img$/.test(value)) {
    throw requestError('Invalid release image name.');
  }
  return value;
}

function releaseTags(tags) {
  if (!Array.isArray(tags) || tags.length > 3 || tags.some((tag) => !['monthly', 'latest', 'custom'].includes(tag))) {
    throw requestError('Tags must be monthly, latest or custom.');
  }
  return [...new Set(tags)];
}

function applyTags(releases, name, tags) {
  return releases.map((entry) => ({
    ...entry,
    tags: entry.name === name ? tags : entry.tags.filter((tag) => tag !== 'latest' || !tags.includes('latest')),
  }));
}

async function withReleaseLock(action) {
  if (releaseOperation) throw requestError('Another release operation is running.', 409);
  releaseOperation = true;
  try {
    await fs.mkdir(RELEASES_DIR, { recursive: true, mode: 0o700 });
    return await action();
  } finally {
    releaseOperation = false;
  }
}

async function createRelease(body) {
  requireObject(body);
  const tags = releaseTags(body.tags);
  const job = exportJobs.get(body.jobId);
  if (!job || job.status !== 'ready' || !job.recipe) throw requestError('A ready export is required.', 409);
  const date = new Date();
  const suffix = body.customName ? `-${body.customName}` : '';
  const name = releaseName(`kido-${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.01${suffix}.img`);
  return withReleaseLock(async () => {
    const releases = await loadReleases();
    if (releases.some((entry) => entry.name === name)) throw requestError('Release already exists.', 409);
    const image = path.join(RELEASES_DIR, name);
    const recipe = `${image}.json`;
    let imageCreated = false;
    let recipeCreated = false;
    try {
      await fs.copyFile(job.filePath, image, constants.COPYFILE_EXCL);
      imageCreated = true;
      await fs.chmod(image, 0o600);
      await fs.writeFile(recipe, JSON.stringify(job.recipe), { flag: 'wx', mode: 0o600 });
      recipeCreated = true;
      const entry = { name, tags, createdAt: new Date().toISOString(), sizeMiB: job.recipe.sizeMiB };
      await saveReleases(applyTags([...releases, entry], name, tags));
      return entry;
    } catch (error) {
      if (imageCreated) await fs.rm(image, { force: true });
      if (recipeCreated) await fs.rm(recipe, { force: true });
      throw error;
    }
  });
}

async function rebuildRelease(name) {
  releaseName(name);
  return withReleaseLock(async () => {
    const releases = await loadReleases();
    if (!releases.some((entry) => entry.name === name)) throw requestError('Release not found.', 404);
    const image = path.join(RELEASES_DIR, name);
    const recipe = JSON.parse(await fs.readFile(`${image}.json`, 'utf8'));
    const staging = await fs.mkdtemp(path.join(RELEASES_DIR, 'rebuild-'));
    const tempImage = path.join(staging, 'image.img');
    try {
      await buildImage(tempImage, staging, recipe.sizeMiB, recipe.branches, recipe.exportData);
      await fs.chmod(tempImage, 0o600);
      await fs.rename(tempImage, image);
      return { name, status: 'rebuilt' };
    } finally {
      await fs.rm(staging, { recursive: true, force: true });
    }
  });
}

function foldText(value) {
  return String(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function themeTokens(value) {
  return foldText(value).split(/[^a-z0-9]+/).filter((token) => token.length > 2);
}

function playlistsRoot() {
  return path.join(process.env.KOGNITARA_PATH || '/mnt/kognitara', 'playlists');
}

async function ensurePlaylistsDir() {
  const preferred = playlistsRoot();
  try {
    await fs.mkdir(preferred, { recursive: true, mode: 0o700 });
    await fs.access(preferred, constants.W_OK);
    return preferred;
  } catch (error) {
    if (!['EACCES', 'EPERM', 'EROFS', 'ENOENT'].includes(error.code)) throw error;
    const fallback = path.join(DATA_DIR, 'playlists');
    await fs.mkdir(fallback, { recursive: true, mode: 0o700 });
    return fallback;
  }
}

function playlistFileName(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return '';
  return `${id.toLowerCase()}.json`;
}

async function listPlaylists() {
  let directory;
  try {
    directory = await ensurePlaylistsDir();
  } catch {
    return [];
  }
  let names;
  try {
    names = await fs.readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const playlists = [];
  for (const name of names) {
    if (!playlistFileName(name.replace(/\.json$/, ''))) continue;
    try {
      const raw = JSON.parse(await fs.readFile(path.join(directory, name), 'utf8'));
      if (raw && typeof raw === 'object' && raw.id && Array.isArray(raw.tracks)) playlists.push(raw);
    } catch {
      /* skip a corrupt night program rather than failing the shelf */
    }
  }
  return playlists.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100);
}

function readComposeConcepts(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 200) throw requestError('Concepts must be a list of at most 200 entries.');
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw requestError('Invalid concept.');
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    const description = typeof item.description === 'string' ? item.description.trim() : '';
    if (!id || id.length > 200 || !label || label.length > 200 || description.length > 2000) throw requestError('Invalid concept.');
    if ([id, label, description].some(containsControlCharacter)) throw requestError('Invalid concept.');
    return { id, label, description };
  });
}

function nocturneTitle(theme, concepts) {
  const blob = foldText(`${theme} ${concepts.map((concept) => concept.label).join(' ')}`);
  if (/\bbach\b/.test(blob)) return 'Counterpoint as seen by Bach';
  if (/\beau\b|\bwater\b/.test(blob)) return "Les Modes de l'Eau";
  if (/\bmusashi\b/.test(blob)) return 'Musashi — the night between rings';
  const focus = theme || concepts[0]?.label || 'Night';
  return `${focus} — nocturne`;
}

function relatedConcepts(haystack, concepts, theme) {
  const folded = foldText(haystack);
  const wanted = new Set(themeTokens(theme));
  const matched = concepts.filter((concept) => {
    const label = foldText(concept.label);
    return (label && folded.includes(label)) || themeTokens(concept.label).some((token) => wanted.has(token) || folded.includes(token));
  });
  return matched.length ? matched : concepts;
}

async function composePlaylist(body) {
  requireObject(body);
  const theme = typeof body.theme === 'string' ? body.theme.trim() : '';
  if (theme.length > 200 || containsControlCharacter(theme)) throw requestError('Theme must be at most 200 characters.');
  const concepts = readComposeConcepts(body.concepts);
  const themeConcept = theme || concepts[0]?.label || 'Night';
  const files = (await loadWhitelist()).filter((entry) => AUDIO_EXTENSIONS.has(path.posix.extname(entry.relativePath || entry.name).toLowerCase()));
  const tokens = themeTokens(`${theme} ${concepts.map((concept) => concept.label).join(' ')}`);
  const ranked = files.map((file) => {
    const haystack = `${file.relativePath} ${file.name}`;
    const folded = foldText(haystack);
    const score = tokens.reduce((sum, token) => sum + (folded.includes(token) ? 1 : 0), 0);
    return { file, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.file.relativePath.localeCompare(b.file.relativePath));
  const useArchive = ranked.length > 0 || (!theme && concepts.length === 0 && files.length > 0);
  const chosen = useArchive ? (ranked.length ? ranked : files.map((file) => ({ file, score: 0 }))).slice(0, 24) : [];
  const primes = [2, 3, 5, 7, 11, 13, 17, 19];
  const tracks = chosen.length ? chosen.map(({ file }, index) => {
    const linked = relatedConcepts(`${file.relativePath} ${theme}`, concepts, theme);
    const concept = linked[index % Math.max(1, linked.length)] || null;
    const base = path.posix.basename(file.relativePath || file.name, path.posix.extname(file.relativePath || file.name));
    const split = base.split(/\s+[-–—]\s+/);
    return {
      id: randomUUID(),
      title: split.length > 1 ? split.slice(1).join(' - ') : base,
      artist: split.length > 1 ? split[0] : 'Local archive',
      duration: 0,
      fileId: file.id,
      programNote: concept
        ? `${base} is kept beside “${concept.label}” in the Knowledge Tree. ${concept.description}`.slice(0, 500)
        : `${base} entered this night program because its name answers the theme.`,
      conceptIds: concept ? [concept.id] : [],
    };
  }) : primes.map((prime, index) => {
    const concept = concepts[index % Math.max(1, concepts.length)] || null;
    const title = concept ? `Voice ${prime} · ${concept.label}` : `Voice ${prime}`;
    return {
      id: randomUUID(),
      title,
      artist: 'Kōgnitara',
      duration: 180,
      synthMode: 'pulsar-counterpoint',
      prime,
      programNote: concept
        ? `Pulsar ${index}, tuned on prime ${prime}, carries “${concept.label}”. ${concept.description}`.slice(0, 500)
        : `Pulsar ${index} speaks on prime ${prime} because the archive has no recording for this theme.`,
      conceptIds: concept ? [concept.id] : [],
    };
  });
  const names = [...new Set(tracks.flatMap((track) => track.conceptIds))].slice(0, 4);
  const labels = names.map((id) => concepts.find((concept) => concept.id === id)?.label).filter(Boolean);
  const playlist = {
    id: randomUUID(),
    title: nocturneTitle(theme, concepts),
    themeConcept,
    curatorNote: labels.length
      ? `Composed for the night cycle around ${labels.join(', ')}. Local recordings answer the theme when they name it; otherwise eight prime-tuned voices keep the hour.`
      : `A night program on “${themeConcept}”, drawn from the local archive or, when it is silent, from eight prime-tuned voices.`,
    createdAt: new Date().toISOString(),
    source: body.source === 'night' ? 'night' : 'manual',
    tracks,
  };
  const directory = await ensurePlaylistsDir();
  const file = path.join(directory, `${playlist.id}.json`);
  const temp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(playlist, null, 2), { mode: 0o600, flag: 'wx' });
  await fs.rename(temp, file);
  return playlist;
}

function byteRange(header, size) {
  if (header == null || header === '') return null;
  if (Array.isArray(header) || !/^bytes=\d*-\d*$/.test(header) || header === 'bytes=-') return { invalid: true };
  const [startText, endText] = header.slice('bytes='.length).split('-');
  let start = startText === '' ? null : Number(startText);
  let end = endText === '' ? null : Number(endText);
  if (start === null) {
    if (!end) return { invalid: true };
    start = Math.max(0, size - end);
    end = size - 1;
  } else if (end === null || end >= size) end = size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || start > end) return { unsatisfiable: true };
  return { start, end };
}

async function streamAudio(req, res, id) {
  const entries = await loadWhitelist();
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry) throw requestError('Authorized audio not found.', 404);
  const ext = path.posix.extname(entry.relativePath || entry.name).toLowerCase();
  if (!AUDIO_EXTENSIONS.has(ext)) throw requestError('This file is not streamable audio.', 415);
  const storedPath = await findStoredFile(entry);
  const size = (await fs.stat(storedPath)).size;
  const range = byteRange(req.headers.range, size);
  if (range?.invalid || range?.unsatisfiable || size === 0) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  const start = range?.start ?? 0;
  const end = range?.end ?? size - 1;
  res.writeHead(range ? 206 : 200, {
    'Content-Type': contentTypeFor(entry.name),
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    'Content-Range': `bytes ${start}-${end}/${size}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  const stream = createReadStream(storedPath, { start, end });
  stream.on('error', (error) => {
    console.error(`Could not stream audio: ${error.message}`);
    res.destroy(error);
  });
  stream.pipe(res);
}

async function handleApiRequest(req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/')) return false;

  if (!isLoopback(req) || !isAllowedOrigin(req.headers.origin)) {
    sendJson(res, 403, { error: 'Local tools are available only to loopback clients.' });
    return true;
  }
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }

  try {
    if (pathname === '/api/lessons' && req.method === 'GET') {
      sendJson(res, 200, { lessons: await listLessons() });
      return true;
    }
    if (pathname === '/api/seeds' && req.method === 'POST') {
      const result = await submitSeed(await readJson(req, 16 * 1024));
      sendJson(res, result.state === 'submitted' ? 200 : 409, result);
      return true;
    }
    if (pathname === '/api/system/releases' && req.method === 'GET') {
      sendJson(res, 200, { releases: await loadReleases() });
      return true;
    }
    if (pathname === '/api/system/releases' && req.method === 'POST') {
      sendJson(res, 201, await createRelease(await readJson(req, 16 * 1024)));
      return true;
    }
    const releaseRoute = pathname.match(/^\/api\/system\/releases\/([^/]+)(?:\/(tags|rebuild))?$/);
    if (releaseRoute) {
      const name = releaseName(decodeURIComponent(releaseRoute[1]));
      if (req.method === 'POST' && releaseRoute[2] === 'rebuild') {
        sendJson(res, 200, await rebuildRelease(name));
        return true;
      }
      if (req.method === 'POST' && releaseRoute[2] === 'tags') {
        const body = requireObject(await readJson(req, 16 * 1024));
        const tags = releaseTags(body.tags);
        const releases = await withReleaseLock(async () => {
          const current = await loadReleases();
          if (!current.some((entry) => entry.name === name)) throw requestError('Release not found.', 404);
          const updated = applyTags(current, name, tags);
          await saveReleases(updated);
          return updated;
        });
        sendJson(res, 200, { releases });
        return true;
      }
      if (req.method === 'DELETE' && !releaseRoute[2]) {
        await withReleaseLock(async () => {
          const releases = await loadReleases();
          if (!releases.some((entry) => entry.name === name)) throw requestError('Release not found.', 404);
          await fs.rm(path.join(RELEASES_DIR, name));
          await fs.rm(path.join(RELEASES_DIR, `${name}.json`));
          await saveReleases(releases.filter((entry) => entry.name !== name));
        });
        sendJson(res, 200, { deleted: name });
        return true;
      }
    }
    if (pathname === '/api/exhalis/files' && req.method === 'GET') {
      sendJson(res, 200, { files: await loadWhitelist() });
      return true;
    }
    if (pathname === '/api/exhalis/files' && req.method === 'POST') {
      const body = requireObject(await readJson(req, MAX_UPLOAD_JSON_BYTES));
      const files = await storeSelectedFiles(body.files);
      sendJson(res, 201, { files });
      return true;
    }

    const fileRoute = pathname.match(/^\/api\/exhalis\/files\/([a-f0-9-]+)(\/content)?$/);
    if (fileRoute && req.method === 'GET' && fileRoute[2] === '/content') {
      const entries = await loadWhitelist();
      const entry = entries.find((candidate) => candidate.id === fileRoute[1]);
      if (!entry) {
        sendJson(res, 404, { error: 'Authorized file not found.' });
        return true;
      }
      const storedPath = await findStoredFile(entry);
      res.writeHead(200, {
        'Content-Type': contentTypeFor(entry.name),
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(entry.name)}`,
        'Content-Length': entry.size,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      });
      const stream = createReadStream(storedPath);
      stream.on('error', (error) => {
        console.error(`Could not read authorized file: ${error.message}`);
        if (!res.headersSent) sendJson(res, 500, { error: 'Unable to read the authorized file.' });
        else res.destroy(error);
      });
      stream.pipe(res);
      return true;
    }
    if (fileRoute && req.method === 'DELETE' && !fileRoute[2]) {
      const entries = await loadWhitelist();
      const entry = entries.find((candidate) => candidate.id === fileRoute[1]);
      if (!entry) {
        sendJson(res, 404, { error: 'Authorized file not found.' });
        return true;
      }
      const entryDir = path.join(FILES_DIR, entry.id);
      const realDir = await fs.realpath(entryDir);
      const realRoot = await fs.realpath(FILES_DIR);
      if (!containedPath(realRoot, realDir) || realDir !== entryDir) {
        throw requestError('Refusing to revoke a path outside the authorized area.', 500);
      }
      await fs.rm(realDir, { recursive: true });
      await saveWhitelist(entries.filter((candidate) => candidate.id !== entry.id));
      sendJson(res, 200, { revoked: entry.id });
      return true;
    }

    if (pathname === '/api/playlists' && req.method === 'GET') {
      sendJson(res, 200, { playlists: await listPlaylists() });
      return true;
    }
    if (pathname === '/api/playlists/compose' && req.method === 'POST') {
      sendJson(res, 201, { playlist: await composePlaylist(await readJson(req, 256 * 1024)) });
      return true;
    }
    const audioRoute = pathname.match(/^\/api\/audio\/stream\/([0-9a-f-]{36})$/i);
    if (audioRoute && req.method === 'GET') {
      await streamAudio(req, res, audioRoute[1]);
      return true;
    }

    if (pathname === '/api/system/usb' && req.method === 'GET') {
      sendJson(res, 200, await getUsbTopology());
      return true;
    }
    if (pathname === '/api/system/usb/format' && req.method === 'POST') {
      const body = requireObject(await readJson(req, 16 * 1024));
      sendJson(res, 200, await formatUsb(body));
      return true;
    }
    if (pathname === '/api/system/usb/flash' && req.method === 'POST') {
      sendJson(res, 200, await flashUsb(await readJson(req, 16 * 1024)));
      return true;
    }

    if (pathname === '/api/export/img' && req.method === 'POST') {
      const body = requireObject(await readJson(req, MAX_EXPORT_BYTES));
      const sizeMiB = Number(body.sizeMiB);
      const branches = body.branches;
      const exportData = body.exportData;
      if (!Number.isInteger(sizeMiB) || sizeMiB < 64 || sizeMiB > MAX_EXPORT_MIB) {
        sendJson(res, 400, { error: `Image size must be an integer between 64 and ${MAX_EXPORT_MIB} MiB.` });
        return true;
      }
      if (!Array.isArray(branches) || branches.length > 100 || branches.some((branch) => typeof branch !== 'string' || branch.length > 200)) {
        sendJson(res, 400, { error: 'Select a valid set of Knowledge Tree branches.' });
        return true;
      }
      if (!exportData || typeof exportData !== 'object' || !exportData.tree || !exportData.cache) {
        sendJson(res, 400, { error: 'Knowledge Tree and cache data are required for export.' });
        return true;
      }
      if ([...exportJobs.values()].some((job) => job.status === 'queued' || job.status === 'running')) {
        sendJson(res, 409, { error: 'Another image export is already running.' });
        return true;
      }
      if (exportJobs.size >= 20) {
        sendJson(res, 429, { error: 'The local export history is full. Wait for older jobs to expire.' });
        return true;
      }

      const id = randomUUID();
      const job = { id, status: 'queued', progress: 0, createdAt: new Date().toISOString() };
      exportJobs.set(id, job);
      scheduleExport(job, sizeMiB, branches, exportData);
      sendJson(res, 202, { id, status: job.status });
      return true;
    }
    const exportRoute = pathname.match(/^\/api\/export\/img\/([a-f0-9-]+)(\/download)?$/);
    if (exportRoute && req.method === 'GET') {
      const job = exportJobs.get(exportRoute[1]);
      if (!job) {
        sendJson(res, 404, { error: 'Export job not found or expired.' });
        return true;
      }
      if (exportRoute[2] === '/download') {
        if (job.status !== 'ready' || !job.filePath) {
          sendJson(res, 409, { error: 'The image is not ready to download.', status: job.status });
          return true;
        }
        const stat = await fs.stat(job.filePath);
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="kido-knowledge-export.img"',
          'Content-Length': stat.size,
          'Cache-Control': 'no-store',
        });
        const stream = createReadStream(job.filePath);
        stream.on('error', (error) => res.destroy(error));
        stream.pipe(res);
      } else {
        sendJson(res, 200, {
          id: job.id,
          status: job.status,
          progress: job.progress,
          error: job.error,
          expiresAt: job.expiresAt,
        });
      }
      return true;
    }
    return false;
  } catch (error) {
    const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (status >= 500) console.error(`Local tools request failed: ${error.message}`);
    sendJson(res, status, { error: error.message || 'Local tools request failed.' });
    return true;
  }
}

function contentTypeFor(name) {
  switch (path.extname(name).toLowerCase()) {
    case '.txt': return 'text/plain; charset=utf-8';
    case '.md': return 'text/markdown; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.csv': return 'text/csv; charset=utf-8';
    case '.pdf': return 'application/pdf';
    case '.mp3': return 'audio/mpeg';
    case '.ogg':
    case '.opus': return 'audio/ogg';
    case '.flac': return 'audio/flac';
    case '.wav': return 'audio/wav';
    case '.m4a': return 'audio/mp4';
    default: return 'application/octet-stream';
  }
}

export async function handleLocalToolsRequest(req, res) {
  return handleApiRequest(req, res);
}

export function stopLocalTools() {
  for (const child of activeProcesses) child.kill('SIGTERM');
}
