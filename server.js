'use strict';
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { DurakGame } = require('./game');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.send('ok'));

const rooms = new Map();

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join('');
  while (rooms.has(c));
  return c;
}

const cleanName = n => String(n || '').trim().slice(0, 20) || 'Player';
const asFn = f => (typeof f === 'function' ? f : () => {});

function broadcast(room) {
  for (const p of room.players) {
    if (!p.socketId) continue;
    io.to(p.socketId).emit('state', {
      code: room.code,
      you: p.id,
      hostId: room.hostId,
      players: room.players.map(x => ({ id: x.id, name: x.name, connected: !!x.socketId })),
      game: room.game ? room.game.viewFor(p.id) : null,
    });
  }
}

function scheduleCleanup(room) {
  if (room.players.some(p => p.socketId)) return;
  clearTimeout(room.cleanup);
  room.cleanup = setTimeout(() => {
    if (!room.players.some(p => p.socketId)) rooms.delete(room.code);
  }, 60 * 60 * 1000);
}

io.on('connection', socket => {
  let room = null;
  let player = null;

  socket.on('join', (msg, ack) => {
    ack = asFn(ack);
    let code = String((msg && msg.code) || '').trim().toUpperCase();
    let target;
    if (code) {
      target = rooms.get(code);
      if (!target) return ack({ ok: false, error: 'No room with that code' });
    } else {
      code = newCode();
      target = { code, hostId: null, players: [], game: null, cleanup: null };
      rooms.set(code, target);
    }

    let p = msg && msg.token && target.players.find(x => x.id === msg.token);
    if (p) {
      if (p.socketId && p.socketId !== socket.id) {
        const old = io.sockets.sockets.get(p.socketId);
        p.socketId = null;
        if (old) old.disconnect(true);
      }
      p.socketId = socket.id;
    } else {
      if (target.game) return ack({ ok: false, error: 'That game has already started' });
      if (target.players.length >= 6) return ack({ ok: false, error: 'Room is full (6 players max)' });
      p = { id: crypto.randomUUID(), name: cleanName(msg && msg.name), socketId: socket.id };
      target.players.push(p);
      if (!target.hostId) target.hostId = p.id;
    }
    clearTimeout(target.cleanup);
    room = target;
    player = p;
    ack({ ok: true, code: room.code, token: p.id, name: p.name });
    broadcast(room);
  });

  socket.on('start', (msg, ack) => {
    ack = asFn(ack);
    if (!room || !player) return ack({ ok: false, error: 'Join a room first' });
    const host = room.players.find(p => p.id === room.hostId);
    if (host && host.socketId && host !== player) return ack({ ok: false, error: 'Only the host can start' });
    if (room.game && !room.game.finished) return ack({ ok: false, error: 'A game is already in progress' });
    // Anyone who has left is dropped before a new game.
    room.players = room.players.filter(p => p.socketId);
    room.hostId = player.id === room.hostId || !host || !host.socketId ? player.id : room.hostId;
    if (room.players.length < 2) return ack({ ok: false, error: 'You need at least 2 players' });
    room.game = new DurakGame(room.players);
    ack({ ok: true });
    broadcast(room);
  });

  socket.on('action', (msg, ack) => {
    ack = asFn(ack);
    try {
      if (!room || !player || !room.game) throw new Error('No game running');
      const g = room.game;
      const { type, card, target } = msg || {};
      if (type === 'attack') g.attack(player.id, card);
      else if (type === 'defend') g.defend(player.id, card, Number(target));
      else if (type === 'pivot') g.pivot(player.id, card);
      else if (type === 'eat') g.eat(player.id);
      else if (type === 'pobato') g.pobato(player.id);
      else throw new Error('Unknown action');
      ack({ ok: true });
      broadcast(room);
    } catch (e) {
      ack({ ok: false, error: e.message });
    }
  });

  socket.on('leave', () => {
    if (!room || !player) return;
    if (!room.game || room.game.finished) {
      room.players = room.players.filter(p => p !== player);
      if (room.hostId === player.id) room.hostId = room.players[0] ? room.players[0].id : null;
    } else {
      player.socketId = null;
    }
    if (room.players.length === 0) rooms.delete(room.code);
    else { broadcast(room); scheduleCleanup(room); }
    room = null;
    player = null;
  });

  socket.on('disconnect', () => {
    if (room && player && player.socketId === socket.id) {
      player.socketId = null;
      broadcast(room);
      scheduleCleanup(room);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`DUREN server running on http://localhost:${PORT}`));
