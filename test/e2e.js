'use strict';
// Starts the server, connects 3 socket clients, and plays a full game with random legal moves.
const { spawn } = require('child_process');
const { io } = require('socket.io-client');
const path = require('path');

const PORT = 3999;
const srv = spawn('node', [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT } });
const fail = m => { console.error('FAIL', m); srv.kill(); process.exit(1); };
setTimeout(() => fail('timeout'), 30000);

const emit = (s, ev, data) => new Promise(r => s.emit(ev, data, r));

srv.stdout.once('data', async () => {
  const url = `http://localhost:${PORT}`;
  const clients = [0, 1, 2].map(() => io(url, { transports: ['websocket'] }));
  const states = new Map();
  clients.forEach(c => c.on('state', s => states.set(c, s)));
  await Promise.all(clients.map(c => new Promise(r => c.on('connect', r))));

  const host = await emit(clients[0], 'join', { name: 'Ana' });
  if (!host.ok) fail(host.error);
  for (const [i, n] of [[1, 'Ben'], [2, 'Cy']]) {
    const r = await emit(clients[i], 'join', { name: n, code: host.code });
    if (!r.ok) fail(r.error);
  }
  const bad = await emit(clients[1], 'start', {});
  if (bad.ok) fail('non-host could start');
  const st = await emit(clients[0], 'start', {});
  if (!st.ok) fail(st.error);
  await new Promise(r => setTimeout(r, 100));

  // Reconnect test: drop Ben and rejoin with his token.
  const benToken = states.get(clients[1]).you;
  clients[1].disconnect();
  clients[1] = io(url, { transports: ['websocket'] });
  clients[1].on('state', s => states.set(clients[1], s));
  await new Promise(r => clients[1].on('connect', r));
  const rj = await emit(clients[1], 'join', { code: host.code, token: benToken });
  if (!rj.ok) fail('rejoin: ' + rj.error);
  await new Promise(r => setTimeout(r, 100));

  let moves = 0;
  while (true) {
    const g = states.get(clients[0]).game;
    if (g.finished) break;
    const options = [];
    for (const c of clients) {
      const L = states.get(c).game.legal;
      L.attack.forEach(card => options.push([c, { type: 'attack', card }]));
      Object.entries(L.defend).forEach(([card, ts]) => ts.forEach(t => options.push([c, { type: 'defend', card, target: t }])));
      L.pivot.forEach(card => options.push([c, { type: 'pivot', card }]));
      if (L.canEat) options.push([c, { type: 'eat' }]);
      if (L.canPobato) options.push([c, { type: 'pobato' }]);
    }
    if (!options.length) fail('no legal moves');
    const [c, a] = options[Math.floor(Math.random() * options.length)];
    const res = await emit(c, 'action', a);
    if (!res.ok) fail('legal move rejected: ' + res.error);
    await new Promise(r => setTimeout(r, 5));
    moves++;
  }
  const g = states.get(clients[0]).game;
  const loser = g.players.find(p => p.id === g.loser);
  console.log(`OK: full 3-player game over the network in ${moves} moves; durak = ${loser ? loser.name : 'draw'}`);
  clients.forEach(c => c.disconnect());
  srv.kill();
  process.exit(0);
});
