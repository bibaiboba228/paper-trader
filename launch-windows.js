import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';

const address = 'http://127.0.0.1:4173/';
const serverPath = fileURLToPath(new URL('./server.js', import.meta.url));

async function isPaperTradeRunning() {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(750) });
    return response.ok && (await response.text()).includes('<title>PaperTrade');
  } catch {
    return false;
  }
}

async function startServerIfNeeded() {
  if (await isPaperTradeRunning()) return;

  const server = spawn(process.execPath, [serverPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, PORT: new URL(address).port },
  });
  server.on('error', (error) => console.error(error.message));
  server.unref();

  for (let attempt = 0; attempt < 25; attempt += 1) {
    await setTimeout(200);
    if (await isPaperTradeRunning()) return;
  }
  throw new Error('PaperTrade не запустился. Проверьте доступность порта 4173.');
}

try {
  await startServerIfNeeded();
  const browser = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '', address], {
    stdio: 'ignore',
    windowsHide: true,
  });
  if (browser.error) throw browser.error;
  if (browser.status !== 0) throw new Error('Не удалось открыть PaperTrade в браузере.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
