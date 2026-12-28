import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function send(res, status, body, contentType) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    send(res, 200, data, MIME[ext] || 'application/octet-stream');
  });
}

function safeJoin(base, rel) {
  const target = path.normalize(path.join(base, rel));
  if (!target.startsWith(base + path.sep) && target !== base) return null;
  return target;
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/health') {
    send(res, 200, JSON.stringify({ status: 'ok' }), 'application/json; charset=utf-8');
    return;
  }

  // Serve the real unmodified src/ui.js with Schwung host module paths redirected to browser shims.
  if (urlPath === '/src/ui.js') {
    const uiPath = path.join(__dirname, 'src', 'ui.js');
    fs.readFile(uiPath, 'utf8', (err, src) => {
      if (err) {
        send(res, 500, 'Failed to read src/ui.js', 'text/plain; charset=utf-8');
        return;
      }
      const patched = src
        .replace("'/data/UserData/schwung/shared/input_filter.mjs'", "'/host/input_filter.mjs'")
        .replace("'/data/UserData/schwung/shared/screen_reader.mjs'", "'/host/screen_reader.mjs'");
      send(res, 200, patched, 'text/javascript; charset=utf-8');
    });
    return;
  }

  if (urlPath === '/src/chords.mjs' || urlPath === '/src/help.json' || urlPath === '/src/module.json') {
    const target = safeJoin(path.join(__dirname, 'src'), urlPath.slice('/src/'.length));
    if (target) serveFile(res, target);
    else send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
    return;
  }

  if (urlPath.startsWith('/docs/images/')) {
    const target = safeJoin(path.join(__dirname, 'docs', 'images'), urlPath.slice('/docs/images/'.length));
    if (target) serveFile(res, target);
    else send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
    return;
  }

  const publicDir = path.join(__dirname, 'public');
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const target = safeJoin(publicDir, rel);
  if (target && fs.existsSync(target) && fs.statSync(target).isFile()) {
    serveFile(res, target);
    return;
  }

  serveFile(res, path.join(publicDir, 'index.html'));
});

server.listen(PORT, HOST, () => {
  console.log(`POLLEN web host running at http://${HOST}:${PORT}`);
});
