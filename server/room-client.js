// Self-hosted stand-in for the claude.ai room service: the same calls arena.js uses, carried by server.mjs.
{
  const join = name => new Promise((ok, no) => {
    const api = '/api/room/' + encodeURIComponent(name), peers = new Map(), subs = new Set(); let me, token, mine = {}, es, over = false, tries = 0, queue = Promise.resolve();
    const put = (id, presence) => peers.set(id, Object.freeze({ peer: id, by: null, isMe: id === me, sameTab: id === me, kind: 'viewer', guest: false, presence, updatedAt: Date.now() }));
    const list = () => [...peers.values()], fire = () => subs.forEach(s => s.fn({ peers: list() }));
    const end = () => { if (over) return; over = true; es?.close(); const s = [...subs]; subs.clear(); s.forEach(x => x.fail?.({ code: 'upstream_error', message: 'room closed' })); };
    // Requests go out one at a time so an older state can never overtake a newer one.
    const post = body => queue = queue.catch(() => {}).then(() => fetch(api, { method: 'POST', body: JSON.stringify({ token, ...body }), keepalive: !!body.leave })).then(r => { if (!r.ok) throw Error('room ' + r.status); });
    const open = () => {
      es = new EventSource(api + (token ? '?token=' + token : ''));
      es.onmessage = e => {
        const d = JSON.parse(e.data);
        if (d.hello) { if (me && me !== d.hello.peer) return end(); me = d.hello.peer; token = d.hello.token; tries = 0; peers.clear(); d.hello.peers.forEach(([id, p]) => put(id, p)); if (Object.keys(mine).length) { put(me, mine); post({ presence: mine }).catch(() => {}); } ok(room); }
        else if (d.left) peers.delete(d.left); else if (d.peer !== me) put(d.peer, d.presence);
        fire();
      };
      es.onerror = () => { es.close(); if (over) return; if (!me || ++tries > 5) { no(Error('room unavailable')); return end(); } setTimeout(() => over || open(), 700); };
    };
    const room = {
      name, peers: list, connected: () => !over && es?.readyState === 1,
      onPeers(fn, fail) { const s = { fn, fail }; subs.add(s); queueMicrotask(() => subs.has(s) && fn({ peers: list() })); return () => subs.delete(s); },
      presence(patch) { mine = { ...mine, ...patch }; for (const k in mine) if (mine[k] === null) delete mine[k]; put(me, mine); queueMicrotask(fire); return post({ presence: mine }); },
      leave() { if (over) return Promise.resolve(); over = true; subs.clear(); const p = post({ leave: true }); es.close(); return p; },
    };
    addEventListener('pagehide', () => { if (!over && token) navigator.sendBeacon(api, JSON.stringify({ token, leave: true })); });
    open();
  });
  window.claude = { use: async name => name === 'room' ? { join } : null };
}
