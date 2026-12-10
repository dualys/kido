#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import pc from 'picocolors';
import { handleLocalToolsRequest, stopLocalTools } from './local-tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');

const port = Number(process.env.PORT) || 9987;
const apiPort = Number(process.env.KJ_PORT) || 7789;
const allInterfaces = process.argv.includes('--host');
const host = allInterfaces ? '0.0.0.0' : '127.0.0.1';

const bundledKj = path.join(__dirname, 'kj');
const kjBin = fs.existsSync(bundledKj) ? bundledKj : 'kj';

const bundledKlm = path.join(__dirname, 'klm');
const klmBin = fs.existsSync(bundledKlm) ? bundledKlm : 'klm';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

let kjChild = null;
let server = null;
let shuttingDown = false;
const activeTerms = new Set();

function printStatus(label, badge, ok = true) {
  const cols = process.stdout.columns || 80;
  const star = ok ? pc.green('*') : pc.yellow('*');
  const badgeColor = ok ? pc.green : pc.yellow;

  // Badge centré sur exactement 6 caractères (ex: "[  OK  ]", "[ 7789 ]", "[ WAIT ]")
  const innerWidth = 6;
  const trimmed = String(badge).slice(0, innerWidth);
  const padTotal = Math.max(0, innerWidth - trimmed.length);
  const padLeft = Math.floor(padTotal / 2);
  const padRight = padTotal - padLeft;
  const paddedBadge = `${' '.repeat(padLeft)}${trimmed}${' '.repeat(padRight)}`;

  const plainLeft = `* ${label}`;
  const plainRight = `[${paddedBadge}]`;
  const spaces = Math.max(2, cols - plainLeft.length - plainRight.length);

  console.log(
    `${star} ${label}${' '.repeat(spaces)}${pc.dim('[')}${badgeColor(pc.bold(paddedBadge))}${pc.dim(']')}`
  );
}

function getNetworkHosts() {
  const hosts = ['localhost'];
  if (!allInterfaces) return hosts;

  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal) {
        hosts.push(net.address);
      }
    }
  }
  return hosts;
}

function checkApi() {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${apiPort}/status`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForApi(timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkApi()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function startKj() {
  kjChild = spawn(kjBin, [], {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env },
    detached: true,
  });

  kjChild.stderr.on('data', (chunk) => {
    for (const line of chunk.toString().split('\n').filter(Boolean)) {
      printStatus(`kj: ${line}`, 'WARN', false);
    }
  });

  kjChild.on('error', (err) => {
    printStatus(`kj failed to start: ${err.message}`, 'FAIL', false);
    kjChild = null;
  });

  kjChild.on('exit', (code) => {
    if (!shuttingDown) {
      printStatus(`kj exited unexpectedly (code ${code ?? 'null'})`, 'FAIL', false);
    }
    kjChild = null;
  });
}

function stopKj() {
  return new Promise((resolve) => {
    if (!kjChild || kjChild.killed || kjChild.exitCode !== null) {
      return resolve();
    }
    kjChild.once('exit', () => {
      printStatus('kj stopped', 'OK', true);
      resolve();
    });
    try {
      process.kill(-kjChild.pid, 'SIGTERM');
    } catch {
      kjChild.kill('SIGTERM');
    }

    setTimeout(() => {
      if (kjChild && kjChild.exitCode === null) {
        try {
          process.kill(-kjChild.pid, 'SIGKILL');
        } catch {
          kjChild.kill('SIGKILL');
        }
      }
      resolve();
    }, 2000);
  });
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log('');
  if (activeTerms.size > 0) {
    for (const proc of activeTerms) {
      proc.kill('SIGTERM');
    }
    printStatus(`closed ${activeTerms.size} klm term session(s)`, 'OK', true);
  }

  if (server) {
    server.close();
    printStatus('kido server stopped', 'OK', true);
  }

  await stopKj();
  stopLocalTools();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown);

// 1. Démarrer kj en premier (ou réutiliser une instance déjà prête)
let apiReady = await checkApi();
if (apiReady) {
  printStatus('kj already running on localhost', String(apiPort), true);
} else {
  printStatus('starting kj and loading registry...', 'WAIT', false);
  startKj();
  apiReady = await waitForApi(120000);
  if (apiReady) {
    printStatus('kj started on localhost', String(apiPort), true);
  } else {
    printStatus('kj offline (using local cache)', 'WARN', false);
  }
}

// 2. Serveur HTTP statique
server = http.createServer(async (req, res) => {
  if (await handleLocalToolsRequest(req, res)) return;

  const rawPath = (req.url || '/').split('?')[0];
  const safeSuffix = path.normalize(rawPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.join(distDir, safeSuffix === '/' ? 'index.html' : safeSuffix);

  if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

// 3. Terminal WebSocket klm (/ws/term)
const wss = new WebSocketServer({ server, path: '/ws/term' });

wss.on('connection', (ws, req) => {
  const clientIp = req.socket.remoteAddress || 'unknown';
  printStatus(`klm term session opened (${clientIp})`, 'PTY', true);

  // Crée un vrai PTY Linux avec gestion dynamique de la taille (TIOCSWINSZ / SIGWINCH pour crossterm)
  const pyBridge = `
import os, pty, sys, fcntl, termios, struct, select, signal

master_fd, slave_fd = pty.openpty()
pid = os.fork()
if pid == 0:
    os.setsid()
    fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)
    os.dup2(slave_fd, 0)
    os.dup2(slave_fd, 1)
    os.dup2(slave_fd, 2)
    os.close(master_fd)
    os.close(slave_fd)
    os.execvp("bash", ["bash", "-c", sys.argv[1]])

os.close(slave_fd)
stdin_fd = sys.stdin.buffer.fileno()
stdout_fd = sys.stdout.buffer

while True:
    r, _, _ = select.select([master_fd, stdin_fd], [], [])
    if master_fd in r:
        try:
            data = os.read(master_fd, 4096)
            if not data:
                break
            stdout_fd.write(data)
            stdout_fd.flush()
        except OSError:
            break
    if stdin_fd in r:
        cmd = os.read(stdin_fd, 4096)
        if not cmd:
            break
        # Protocole : b"\\x00RESIZE:cols,rows\\n" modifie la taille du PTY
        if cmd.startswith(b"\\x00RESIZE:"):
            try:
                line = cmd.split(b"\\n", 1)[0]
                cols, rows = map(int, line[8:].split(b","))
                winsize = struct.pack("HHHH", rows, cols, 0, 0)
                fcntl.ioctl(master_fd, termios.TIOCSWINSZ, winsize)
                os.kill(pid, signal.SIGWINCH)
            except Exception:
                pass
        else:
            os.write(master_fd, cmd)
`;
  const shellCmd = `${klmBin}; exec bash -i`;
  const termProc = spawn('python3', ['-c', pyBridge, shellCmd], {
    env: {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    },
  });

  activeTerms.add(termProc);

  termProc.stdout.on('data', (chunk) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: chunk.toString('utf8') }));
    }
  });

  termProc.stderr.on('data', (chunk) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: chunk.toString('utf8') }));
    }
  });

  termProc.on('exit', (code) => {
    activeTerms.delete(termProc);
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'exit', code }));
      ws.close();
    }
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'input' && typeof msg.data === 'string') {
        termProc.stdin.write(msg.data);
      } else if (
        msg.type === 'resize' &&
        Number.isInteger(msg.cols) &&
        Number.isInteger(msg.rows) &&
        msg.cols > 0 &&
        msg.rows > 0
      ) {
        termProc.stdin.write(`\x00RESIZE:${msg.cols},${msg.rows}\n`);
      }
    } catch {
      // Ignore malformed packets
    }
  });

  ws.on('close', () => {
    activeTerms.delete(termProc);
    printStatus(`klm term session closed (${clientIp})`, 'END', true);
    if (!termProc.killed) {
      termProc.kill('SIGTERM');
    }
  });
});

server.listen(port, host, () => {
  for (const h of getNetworkHosts()) {
    printStatus(`kido started on ${h}`, String(port), true);
  }
  printStatus(`kido term ready on ws://${allInterfaces ? '0.0.0.0' : 'localhost'}:${port}/ws/term`, String(port), true);
});
