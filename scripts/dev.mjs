#!/usr/bin/env node
/**
 * Unified development launcher for Plant Stake Printer.
 * Starts the Python API backend on port 4201 alongside `ng serve` (port 4200),
 * which proxies `/api/*` via proxy.conf.json.
 */

import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const apiPort = Number(process.env.API_PORT || 4201);
const isWindows = process.platform === 'win32';

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(port, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

function spawnPythonServer() {
  const serverScript = path.join(rootDir, 'server.py');
  const pythonCmd = isWindows ? 'python' : 'python3';
  const child = spawn(pythonCmd, [serverScript, String(apiPort)], {
    cwd: rootDir,
    stdio: 'inherit',
  });

  child.on('error', (err) => {
    console.warn(`[dev] Could not start ${pythonCmd} server.py on port ${apiPort}: ${err.message}`);
  });

  return child;
}

async function main() {
  let backendProc = null;

  if (await isPortOpen(apiPort)) {
    console.log(`[dev] Python API backend already running on http://127.0.0.1:${apiPort}`);
  } else {
    console.log(`[dev] Starting Python API backend on http://127.0.0.1:${apiPort}...`);
    backendProc = spawnPythonServer();
    await waitForPort(apiPort, 2500);
  }

  const ngBin = path.join(rootDir, 'node_modules', '.bin', isWindows ? 'ng.cmd' : 'ng');
  const ngArgs = ['serve', ...process.argv.slice(2)];
  const ngProc = spawn(ngBin, ngArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWindows,
  });

  const shutdown = (signal) => {
    if (backendProc && !backendProc.killed) {
      backendProc.kill(signal);
    }
    if (!ngProc.killed) {
      ngProc.kill(signal);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  ngProc.on('exit', (code) => {
    if (backendProc && !backendProc.killed) {
      backendProc.kill('SIGTERM');
    }
    process.exit(code ?? 0);
  });
}

main();
