'use strict';
// Plays thousands of random games to check the rules engine never breaks.
const assert = require('assert');
const { DurakGame } = require('../game');

function totalCards(g) {
  let n = g.deck.length + g.discardCount;
  for (const p of g.players) n += p.hand.length;
  for (const s of g.table) n += s.defense ? 2 : 1;
  return n;
}

function randomMove(g) {
  const moves = [];
  g.players.forEach((p, i) => {
    const L = g.legalFor(i);
    for (const c of L.attack) moves.push(() => g.attack(p.id, c));
    for (const [c, ts] of Object.entries(L.defend)) for (const t of ts) moves.push(() => g.defend(p.id, c, t));
    for (const c of L.pivot) moves.push(() => g.pivot(p.id, c));
    if (L.canEat) moves.push(() => g.eat(p.id));
    if (L.canPobato) moves.push(() => g.pobato(p.id));
  });
  assert(moves.length > 0, 'stuck: no legal moves');
  moves[Math.floor(Math.random() * moves.length)]();
}

let games = 0, draws = 0;
for (const variant of ['house']) {
  for (let n = 2; n <= 6; n++) {
    for (let k = 0; k < 800; k++) {
      const g = new DurakGame(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })));
      let steps = 0;
      while (!g.finished) {
        randomMove(g);
        assert.strictEqual(totalCards(g), 52, 'card count changed');
        assert(g.table.length <= 6, 'too many cards on table');
        assert(++steps < 5000, 'game did not end');
      }
      if (g.loser === null) draws++;
      games++;
    }
  }
}
console.log(`OK: ${games} random games finished cleanly (${draws} draws).`);
