// Friend play with no sign-in, for the hosted site (Claude artifacts use window.claude instead).
// Gives the game the same room calls it uses in Claude (presence, peers, onPeers, join, leave), over PeerJS:
// the session creator's browser is the hub, everyone else connects to it, sends their state and gets everyone's back.
window.PeerRoom = async () => {
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
  const PREFIX = 'ccplhyd-pb-', myName = 'Player ' + Math.random().toString(36).slice(2, 5).toUpperCase();
  const lobby = { // no shared server to list open sessions: friends join with the code or the invite link
    presence: async () => {}, peers: () => [], onPeers: () => () => {},
    onConnection(h) { queueMicrotask(() => h(true)); return () => {}; },
    join: name => joinRoom(name.replace(/^pb-/, '')),
  };
  const user = { profiles: async ids => Object.fromEntries(ids.map(id => [id, { name: id }])) }; // a peer's `by` is its display name

  function joinRoom(code) {
    return new Promise((resolve, reject) => {
      const hubId = PREFIX + code, handlers = new Set(), errs = new Set(), conns = new Map();
      let peer, joinT, me = null, hub = false, hubConn = null, pres = {}, state = {}, done = false;
      const list = () => Object.freeze(Object.entries(state).map(([id, s]) => Object.freeze({ peer: id, by: s.by, isMe: id === me, sameTab: id === me, presence: s.presence })));
      const fire = () => { const p = list(); handlers.forEach(h => h({ peers: p, joined: [], left: [], updated: [] })); };
      const broadcast = () => conns.forEach(c => c.open && c.send({ t: 'all', state }));
      const fail = e => { if (!done) { done = true; peer?.destroy(); reject(e); } else errs.forEach(f => f(e)); };
      const api = {
        presence(patch) {
          const n = { ...pres }; for (const k in patch) patch[k] === null ? delete n[k] : n[k] = patch[k];
          pres = n; if (me) state[me] = { by: myName, presence: pres };
          if (hub) broadcast(); else if (hubConn?.open) hubConn.send({ t: 'p', presence: pres });
          fire(); return Promise.resolve();
        },
        peers: list,
        onPeers(h, onErr) { handlers.add(h); if (onErr) errs.add(onErr); queueMicrotask(() => handlers.has(h) && h({ peers: list(), joined: [], left: [], updated: [] })); return () => { handlers.delete(h); errs.delete(onErr); }; },
        leave() { handlers.clear(); errs.clear(); peer?.destroy(); return Promise.resolve(); },
      };
      const ready = id => { clearTimeout(joinT); me = id; state[me] = { by: myName, presence: pres }; done = true; resolve(api); };
      const asClient = () => { // the code is taken: its creator is the hub, so connect to it
        peer.destroy(); peer = new Peer();
        peer.on('open', id => {
          hubConn = peer.connect(hubId, { metadata: { nm: myName } });
          hubConn.on('open', () => { ready(id); hubConn.send({ t: 'p', presence: pres }); });
          hubConn.on('data', d => { if (d?.t === 'all' && d.state && typeof d.state === 'object') { state = { ...d.state, [me]: { by: myName, presence: pres } }; fire(); } });
          hubConn.on('close', () => { state = { [me]: state[me] }; fire(); });
        });
        peer.on('error', fail);
        joinT = setTimeout(() => fail(new Error('Could not reach that session')), 12000);
      };
      peer = new Peer(hubId); // free id: this browser hosts the session
      peer.on('open', id => { hub = true; ready(id); });
      peer.on('connection', c => {
        conns.set(c.peer, c);
        const nm = String(c.metadata?.nm || 'Player').slice(0, 24);
        c.on('data', d => { if (d?.t === 'p' && d.presence && typeof d.presence === 'object') { state[c.peer] = { by: nm, presence: d.presence }; broadcast(); fire(); } });
        c.on('close', () => { conns.delete(c.peer); delete state[c.peer]; broadcast(); fire(); });
      });
      peer.on('disconnected', () => { if (hub) peer.reconnect(); }); // the hub only needs the server to accept newcomers
      peer.on('error', e => { if (e.type === 'unavailable-id' && !me) asClient(); else if (!hub || !done) fail(e); });
    });
  }
  return { lobby, user };
};
