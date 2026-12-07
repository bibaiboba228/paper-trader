import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const portText = process.env.PORT ?? '4173';
const port = Number(portText);

if (!/^\d+$/.test(portText) || port > 65_535) {
  console.error('Укажите PORT целым числом от 0 до 65535.');
  process.exit(1);
}

const publicDirectory = await realpath(fileURLToPath(new URL('./public/', import.meta.url)));
const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
]);

function sendText(response, status, message) {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(message);
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    sendText(response, 405, 'Метод не поддерживается.');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(request.url.split('?', 1)[0]);
  } catch {
    sendText(response, 400, 'Некорректный адрес.');
    return;
  }

  if (!pathname.startsWith('/') || pathname.startsWith('//') || /[\\:\0]/.test(pathname)) {
    sendText(response, 400, 'Некорректный адрес.');
    return;
  }

  const segments = pathname === '/' ? ['index.html'] : pathname.slice(1).split('/');
  const contentType = types.get(path.extname(segments.at(-1)).toLowerCase());

  if (!contentType || segments.some((segment) => segment.startsWith('.'))) {
    sendText(response, 404, 'Файл не найден.');
    return;
  }

  try {
    const file = await realpath(path.join(publicDirectory, ...segments));
    const relative = path.relative(publicDirectory, file);
    const outside = path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`);

    if (outside) {
      sendText(response, 404, 'Файл не найден.');
      return;
    }

    const metadata = await stat(file);
    if (!metadata.isFile()) {
      sendText(response, 404, 'Файл не найден.');
      return;
    }

    const body = request.method === 'HEAD' ? null : await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body?.length ?? metadata.size,
    });
    response.end(body);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      sendText(response, 404, 'Файл не найден.');
      return;
    }
    console.error(error);
    sendText(response, 500, 'Ошибка при чтении файла.');
  }
});

server.on('error', (error) => {
  console.error(`Сервер не запустился: ${error.message}`);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log(`Paper Trader открыт по адресу http://${host}:${server.address().port}`);
});
