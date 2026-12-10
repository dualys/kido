import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

const DATA_DIR = path.join(os.homedir(), '.kido', 'local-tools');
const FILES_DIR = path.join(DATA_DIR, 'exhalis');
const EXPORTS_DIR = path.join(DATA_DIR, 'exports');
const WHITELIST_FILE = path.join(DATA_DIR, 'exhalis-whitelist.json');
const ALLOWED_EXTENSIONS = new Set(['.txt', '.md', '.pdf', '.json', '.csv']);
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_UPLOAD_JSON_BYTES = Math.ceil(MAX_UPLOAD_BYTES / 3) * 4 + 1024 * 1024;
const MAX_EXPORT_BYTES = 12 * 1024 * 1024;
const MAX_EXPORT_MIB = 4096;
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
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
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
    throw requestError('Only TXT, MD, PDF, JSON, and CSV files are allowed.');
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
    if (bytes.toString('base64') !== file.content || bytes.length > MAX_FILE_BYTES) {
      throw requestError('A file is invalid or exceeds the 10 MiB per-file limit.');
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
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error('Stored file is not a supported regular file.');
  return realFile;
}

function runCommand(command, args, timeoutMs = 10000) {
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
      if (code === 0) finish(null, stdout);
      else finish(requestError(`${command} failed (${code ?? 'no exit code'}): ${stderr.trim() || 'no diagnostic output'}`, 500));
    });
  });
}

function listMounts(node) {
  const values = node.mountpoints ?? node.mountpoint;
  if (Array.isArray(values)) return values.filter((value) => typeof value === 'string' && value);
  return typeof values === 'string' && values ? [values] : [];
}

function hasRootMount(node) {
  const systemMounts = new Set(['/', '/boot', '/boot/efi', '/efi', '/usr', '/var', '/home']);
  return listMounts(node).some((mountpoint) => systemMounts.has(mountpoint)) ||
    (node.children ?? []).some(hasRootMount);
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

async function getUsbDevices() {
  const output = await runCommand('lsblk', [
    '-J', '-o', 'NAME,PATH,SIZE,TYPE,RM,TRAN,MOUNTPOINTS,FSTYPE,MAJ:MIN',
  ], 8000);
  const data = JSON.parse(output);
  const devices = [];
  for (const disk of data.blockdevices ?? []) {
    const removable = Number(disk.rm) === 1 || String(disk.tran ?? '').toLowerCase() === 'usb';
    if (!removable || disk.type !== 'disk' || hasRootMount(disk)) continue;
    collectPartitions(disk, disk, devices);
  }
  return devices;
}

async function formatUsb(body) {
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
      if (mountpoint === '/' || !path.isAbsolute(mountpoint)) {
        throw requestError('Refusing to unmount a system or invalid mount point.', 409);
      }
      await runCommand('umount', [mountpoint], 15000);
    }

    const refreshedTarget = (await getUsbDevices()).find((entry) => entry.path === device);
    if (!refreshedTarget || refreshedTarget.majorMinor !== target.majorMinor || refreshedTarget.mountpoints.length > 0) {
      throw requestError('The USB device changed or is still mounted; formatting was cancelled.', 409);
    }

    if (filesystem === 'ext4') {
      await runCommand('mkfs.ext4', ['-F', device], 120000);
    } else if (filesystem === 'exFAT') {
      await runCommand('mkfs.exfat', [device], 120000);
    } else {
      await runCommand('mkfs.vfat', ['-F', '32', device], 120000);
    }
    return { device, filesystem, status: 'formatted' };
  } finally {
    activeFormats.delete(device);
  }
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
      const dataDir = path.join(stagingDir, 'kido-knowledge');
      await fs.mkdir(dataDir, { mode: 0o700 });
      await fs.writeFile(
        path.join(dataDir, 'knowledge-tree.json'),
        JSON.stringify({ branches, ...exportData.tree }, null, 2),
        { mode: 0o600, flag: 'wx' },
      );
      await fs.writeFile(
        path.join(dataDir, 'kido-cache.json'),
        JSON.stringify(exportData.cache, null, 2),
        { mode: 0o600, flag: 'wx' },
      );
      await fs.writeFile(
        path.join(dataDir, 'manifest.json'),
        JSON.stringify({ format: 'ext4', createdAt: new Date().toISOString(), branches }, null, 2),
        { mode: 0o600, flag: 'wx' },
      );

      job.progress = 15;
      imagePath = path.join(EXPORTS_DIR, `${job.id}.img`);
      await runCommand('qemu-img', ['create', '-f', 'raw', imagePath, `${sizeMiB}M`], 60000);
      job.progress = 35;
      await runCommand('mkfs.ext4', ['-F', '-d', dataDir, imagePath], 180000);
      job.progress = 100;
      job.status = 'ready';
      job.filePath = imagePath;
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

    if (pathname === '/api/system/usb' && req.method === 'GET') {
      sendJson(res, 200, { devices: await getUsbDevices() });
      return true;
    }
    if (pathname === '/api/system/usb/format' && req.method === 'POST') {
      const body = requireObject(await readJson(req, 16 * 1024));
      sendJson(res, 200, await formatUsb(body));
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

    sendJson(res, 404, { error: 'Unknown local tools route.' });
    return true;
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
    default: return 'application/octet-stream';
  }
}

export async function handleLocalToolsRequest(req, res) {
  return handleApiRequest(req, res);
}

export function stopLocalTools() {
  for (const child of activeProcesses) child.kill('SIGTERM');
}
