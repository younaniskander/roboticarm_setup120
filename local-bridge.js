const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const readline = require('node:readline');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 8765);
const ROOT = __dirname;
const STATIC_FILES = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/camera.css', ['camera.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);

let esp32Host = process.env.ESP32_HOST || '';
const routes = new Map([
  ['/api/status', '/api/status'],
  ['/api/servo', '/api/servo'],
  ['/api/home', '/api/home'],
  ['/api/gripper/open', '/api/gripper/open'],
  ['/api/gripper/close', '/api/gripper/close'],
]);
const ipPattern = /^(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3})$/;

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req, maxBytes = 4096) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function validLocalIp(value) {
  const host = String(value || '').trim();
  if (!ipPattern.test(host)) return false;
  const octets = host.split('.').map(Number);
  return octets.every(n => n >= 0 && n <= 255) && !host.endsWith('.255');
}

async function proxyToEsp32(req, res, targetPath) {
  if (!esp32Host) return json(res, 409, { error: 'Set ESP32 local IP first.' });
  let body;
  try {
    body = req.method === 'POST' ? await readBody(req) : undefined;
  } catch {
    return json(res, 413, { error: 'Request body too large.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`http://${esp32Host}${targetPath}`, {
      method: req.method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
      redirect: 'error',
    });
    const responseBody = await response.text();
    res.writeHead(response.status, {
      'Content-Type': response.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(responseBody);
  } catch (error) {
    json(res, 502, { error: error.name === 'AbortError' ? 'ESP32 request timed out.' : 'Cannot reach ESP32 on local Wi-Fi.' });
  } finally {
    clearTimeout(timeout);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (req.method === 'GET' && STATIC_FILES.has(url.pathname)) {
    const [filename, type] = STATIC_FILES.get(url.pathname);
    fs.readFile(path.join(ROOT, filename), (error, content) => {
      if (error) return json(res, 500, { error: 'Cannot read application file.' });
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(content);
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/bridge/config') {
    return json(res, 200, { configured: Boolean(esp32Host), host: esp32Host });
  }

  if (req.method === 'POST' && url.pathname === '/bridge/config') {
    let data;
    try { data = JSON.parse(await readBody(req, 1024)); }
    catch { return json(res, 400, { error: 'Invalid JSON.' }); }
    if (!validLocalIp(data.host)) return json(res, 400, { error: 'Enter a private IPv4 address on your local network.' });
    esp32Host = data.host.trim();
    console.log(`ESP32 target set to http://${esp32Host}`);
    return json(res, 200, { configured: true, host: esp32Host });
  }

  if (routes.has(url.pathname) && (req.method === 'GET' || req.method === 'POST')) {
    return proxyToEsp32(req, res, routes.get(url.pathname));
  }

  json(res, 404, { error: 'Not found.' });
});

server.listen(PORT, HOST, () => {
  console.log(`Local camera-safe control page: http://${HOST}:${PORT}`);
  console.log(`ESP32 target: ${esp32Host || 'not set (enter it in the page)'}`);
  console.log('The bridge listens on localhost only; it is not exposed to your LAN.');
});

const nets = Object.values(os.networkInterfaces()).flat().filter(info => info && info.family === 'IPv4' && !info.internal);
if (nets.length) console.log('Computer LAN IPv4:', nets.map(info => info.address).join(', '));

if (process.stdin.isTTY) {
  readline.createInterface({ input: process.stdin, output: process.stdout }).on('line', line => {
    if (line.trim().toLowerCase() === 'q') server.close(() => process.exit(0));
  });
}
