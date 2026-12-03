// Zero-dependency local server: static files, JSON persistence, OpenRouter proxy. Requires Node 18+.
const http = require('http');
const fs = require('fs');
const path = require('path');

if (typeof fetch !== 'function') {
  console.error('Node 18 or newer is required (you have ' + process.version + '). Get it from https://nodejs.org');
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 3456;
const PUBLIC = path.join(__dirname, 'public');
const DB_FILE = path.join(__dirname, 'data', 'db.json');
const OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const readBody = req => new Promise((resolve, reject) => {
  const chunks = [];
  req.on('data', c => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks).toString())).on('error', reject);
});

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (pathname === '/api/db' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(fs.existsSync(DB_FILE) ? fs.readFileSync(DB_FILE) : '{}');
  }
  if (pathname === '/api/db' && req.method === 'PUT') {
    const body = await readBody(req);
    JSON.parse(body);
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    fs.writeFileSync(DB_FILE + '.tmp', body);
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
    res.writeHead(204);
    return res.end();
  }
  if (pathname === '/api/ai' && req.method === 'POST') {
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const upstream = await fetch(OPENROUTER, {
      method: 'POST',
      signal: abort.signal,
      headers: {
        Authorization: req.headers.authorization || '',
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost',
        'X-Title': 'Bocconi Test Trainer',
      },
      body: await readBody(req),
    });
    res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json' });
    for await (const chunk of upstream.body) res.write(chunk);
    return res.end();
  }

  const file = path.join(PUBLIC, path.normalize(pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => handle(req, res).catch(err => {
  if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
  res.end(String(err.message || err));
}))
  .on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: PORT=4000 node server.js` : err.message);
    process.exit(1);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`Bocconi Trainer running at http://localhost:${PORT}`));
