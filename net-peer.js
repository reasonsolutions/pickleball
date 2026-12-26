// Friend play with no sign-in, for the hosted site (Claude artifacts use window.claude instead).
// Gives the game the same room calls it uses in Claude (presence, peers, onPeers, join, leave), over PeerJS:
// the session creator's browser is the hub, everyone else connects to it, sends their state and gets everyone's back.
window.PeerRoom = async () => {
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
  const PREFIX = 'ccplhyd-pb-', myName = 'Player ' + Math.random().toString(36).slice(2, 5).toUpperCase();
  const lobby = { // no shared server to list open sessions: friends join with the code or the invite link
    presence: async () => {}, peers: () => [], onPeers: () => () => {},
    onConnection(h) { queueMicrotask(() => h(true)); return () => {}; },
    join: (name, host) => joinRoom(name.replace(/^pb-/, ''), host),
  };
  const user = { profiles: async ids => Object.fromEntries(ids.map(id => [id, { name: id }])) }; // a peer's `by` is its display name

  const send = (c, msg) => { // a slow phone can't take 30 updates a second: while its link is backed up, keep only the newest and send it once it clears
    if (!c?.open) return;
    if ((c.dataChannel?.bufferedAmount || 0) < 32768) { c.send(msg); c._next = null; return; }
    c._next = msg; if (!c._wait) c._wait = setInterval(() => { if (!c.open) return clearInterval(c._wait); if ((c.dataChannel?.bufferedAmount || 0) < 32768) { clearInterval(c._wait); c._wait = null; if (c._next) send(c, c._next); } }, 50);
  };
  function joinRoom(code, host) { // only the creator takes the code; a joiner never does, even if the creator is briefly offline
    return new Promise((resolve, reject) => {
      const hubId = PREFIX + code, handlers = new Set(), errs = new Set(), conns = new Map();
      let peer, joinT, me = null, hub = false, hubConn = null, pres = {}, state = {}, done = false;
      const list = () => Object.freeze(Object.entries(state).map(([id, s]) => Object.freeze({ peer: id, by: s.by, isMe: id === me, sameTab: id === me, presence: s.presence })));
      const fire = () => { const p = list(); handlers.forEach(h => h({ peers: p, joined: [], left: [], updated: [] })); };
      const broadcast = () => conns.forEach(c => send(c, { t: 'all', state }));
      const fail = e => { if (!done) { done = true; peer?.destroy(); reject(e); } else errs.forEach(f => f(e)); };
      const api = {
        presence(patch) {
          const n = { ...pres }; for (const k in patch) patch[k] === null ? delete n[k] : n[k] = patch[k];
          pres = n; if (me) state[me] = { by: myName, presence: pres };
          if (hub) broadcast(); else send(hubConn, { t: 'p', presence: pres });
          fire(); return Promise.resolve();
        },
        peers: list,
        onPeers(h, onErr) { handlers.add(h); if (onErr) errs.add(onErr); queueMicrotask(() => handlers.has(h) && h({ peers: list(), joined: [], left: [], updated: [] })); return () => { handlers.delete(h); errs.delete(onErr); }; },
        leave() { handlers.clear(); errs.clear(); peer?.destroy(); return Promise.resolve(); },
      };
      const ready = id => { clearTimeout(joinT); me = id; state[me] = { by: myName, presence: pres }; done = true; resolve(api); };
      if (!host) { // connect to the creator's browser, retrying while it is unreachable (its phone may be switching apps)
        const deadline = Date.now() + 120000; let tryT, left = false, tries = 0; // slow connections can take a while to set up
        const attempt = () => { // a fresh connection each time: the library ignores a repeat attempt on the same one
          clearTimeout(tryT); if (left) return;
          if (!done && Date.now() > deadline) return fail(new Error('Could not reach that session'));
          peer?.destroy(); peer = new Peer();
          tryT = setTimeout(attempt, Math.min(30000, 12000 + 6000 * tries++)); // no answer: try again, waiting longer each time so a slow setup can finish
          peer.on('open', () => {
            const c = hubConn = peer.connect(hubId, { metadata: { nm: myName } });
            c.on('open', () => { clearTimeout(tryT); if (!done) ready(peer.id); else { delete state[me]; me = peer.id; state[me] = { by: myName, presence: pres }; } c.send({ t: 'p', presence: pres }); });
            c.on('data', d => { if (d?.t === 'all' && d.state && typeof d.state === 'object') { state = { ...d.state, [me]: { by: myName, presence: pres } }; fire(); } });
            c.on('close', () => { if (c !== hubConn) return; state = me ? { [me]: state[me] } : {}; fire(); clearTimeout(tryT); tryT = setTimeout(attempt, 2000); }); // reconnect after a drop
          });
          peer.on('error', () => { clearTimeout(tryT); tryT = setTimeout(attempt, 2500); });
        };
        api.leave = () => { left = true; clearTimeout(tryT); handlers.clear(); errs.clear(); peer?.destroy(); return Promise.resolve(); };
        attempt();
        return;
      }
      peer = new Peer(hubId); // this browser hosts the session
      peer.on('open', id => { hub = true; ready(id); });
      peer.on('connection', c => {
        conns.set(c.peer, c);
        const nm = String(c.metadata?.nm || 'Player').slice(0, 24);
        c.on('data', d => { if (d?.t === 'p' && d.presence && typeof d.presence === 'object') { state[c.peer] = { by: nm, presence: d.presence }; broadcast(); fire(); } });
        c.on('close', () => { conns.delete(c.peer); delete state[c.peer]; broadcast(); fire(); });
      });
      peer.on('disconnected', () => { if (hub) peer.reconnect(); }); // the hub only needs the server to accept newcomers
      peer.on('error', e => { if (!done) fail(e); });
    });
  }
  return { lobby, user };
};
