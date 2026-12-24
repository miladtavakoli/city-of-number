// Serves the game and relays live rooms. Node standard library only.
// Rooms live in memory: a restart ends running matches, nothing else is lost.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const ROOT = path.resolve(process.env.ROOT || 'public'), PORT = +process.env.PORT || 9884;
const MAX_ROOMS = 500, MAX_PEERS = 16, MAX_BYTES = 4096, GRACE = 6000;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const rooms = new Map();

const send = (peer, data) => peer.res?.write(`data: ${JSON.stringify(data)}\n\n`);
const tell = (room, data) => { for (const p of room.values()) send(p, data); };
function drop(name, room, id) { if (!room.delete(id)) return; tell(room, { left: id }); if (!room.size && rooms.get(name) === room) rooms.delete(name); }
const reply = (res, code, text = '') => res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }).end(text);

function listen(req, res, name, token) {
  let room = rooms.get(name), peer = room && [...room.values()].find(p => p.token === token);
  if (!peer) {
    if (!room && rooms.size >= MAX_ROOMS || room?.size >= MAX_PEERS) return reply(res, 503, 'full');
    if (!room) rooms.set(name, room = new Map());
    peer = { id: 'p' + randomBytes(8).toString('hex'), token: randomBytes(18).toString('hex'), presence: {}, count: 0, since: 0 }; room.set(peer.id, peer);
  }
  clearTimeout(peer.gone); peer.res?.end(); peer.res = res;
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  send(peer, { hello: { peer: peer.id, token: peer.token, peers: [...room.values()].map(p => [p.id, p.presence]) } });
  tell(room, { peer: peer.id, presence: peer.presence });
  const beat = setInterval(() => res.write(': beat\n\n'), 15000);
  // A short grace period lets a phone that lost signal come back to the same match.
  res.on('close', () => { clearInterval(beat); if (peer.res !== res) return; peer.res = null; peer.gone = setTimeout(() => drop(name, room, peer.id), GRACE); });
}

async function post(req, res, name) {
  let body = ''; for await (const c of req) { body += c; if (body.length > MAX_BYTES * 2) return reply(res, 413); }
  let d; try { d = JSON.parse(body); } catch { return reply(res, 400); }
  const room = rooms.get(name), peer = room && [...room.values()].find(p => p.token === d?.token); if (!peer) return reply(res, 404);
  if (d.leave) { const r = peer.res; peer.res = null; clearTimeout(peer.gone); r?.end(); drop(name, room, peer.id); return reply(res, 204); }
  if (!d.presence || typeof d.presence !== 'object' || Array.isArray(d.presence) || Buffer.byteLength(JSON.stringify(d.presence)) > MAX_BYTES) return reply(res, 400);
  const now = Date.now(); if (now - peer.since > 1000) { peer.since = now; peer.count = 0; } if (++peer.count > 40) return reply(res, 429);
  peer.presence = d.presence; tell(room, { peer: peer.id, presence: peer.presence }); reply(res, 204);
}

async function file(req, res, url) {
  let rel; try { rel = decodeURIComponent(url.pathname); } catch { return reply(res, 400); }
  const full = path.join(ROOT, rel === '/' ? 'index.html' : rel); if (!full.startsWith(ROOT + path.sep) || rel.includes('\0')) return reply(res, 404);
  try { const data = await readFile(full); res.writeHead(200, { 'content-type': (TYPES[path.extname(full)] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': rel.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache', 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : data); }
  catch { reply(res, 404, 'not found'); }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), room = /^\/api\/room\/([a-z0-9][a-z0-9_.-]{0,47})$/.exec(url.pathname);
  const run = async () => {
    if (url.pathname === '/healthz') return reply(res, 200, 'ok');
    if (room && req.method === 'GET') return listen(req, res, room[1], url.searchParams.get('token'));
    if (room && req.method === 'POST') return post(req, res, room[1]);
    if (req.method === 'GET' || req.method === 'HEAD') return file(req, res, url);
    reply(res, 405);
  };
  run().catch(e => { console.error(e); if (!res.headersSent) reply(res, 500); else res.end(); });
});
server.listen(PORT, () => console.log(`number-city on port ${PORT}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); server.closeAllConnections(); });
