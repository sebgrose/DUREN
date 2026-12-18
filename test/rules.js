'use strict';
// Checks each house rule with hand-set hands.
const assert = require('assert');
const { DurakGame } = require('../game');

const C = (rank, suit) => ({ id: rank + suit, rank, suit });

// 4 players in seat order A, B, C, D. Attacks go to the left (next seat).
function setup(hands, attacker = 0, trump = 'C') {
  const g = new DurakGame(['A', 'B', 'C', 'D'].slice(0, hands.length).map(n => ({ id: n, name: n })));
  g.trump = trump;
  g.players.forEach((p, i) => { p.hand = hands[i]; });
  g.deck = [];
  g.log = [];
  g.startBout(attacker);
  return g;
}
const throws = (fn, msg) => assert.throws(fn, undefined, msg);

// 52-card deck
{
  const g = new DurakGame([{ id: 'x', name: 'x' }, { id: 'y', name: 'y' }]);
  assert.strictEqual(g.deck.length + 12, 52, '52-card deck');
}

// Second attacker is on the first attacker's right; first attacker goes until pobato.
{
  const g = setup([
    [C(12, 'S'), C(13, 'H'), C(2, 'D')],               // A attacks
    [C(13, 'S'), C(3, 'H'), C(4, 'H'), C(5, 'H'), C(6, 'H'), C(7, 'H')], // B defends
    [C(13, 'D'), C(12, 'D')],                          // C (not an attacker)
    [C(12, 'H'), C(13, 'C')],                          // D = A's right = second attacker
  ]);
  assert.strictEqual(g.players[g.defender].id, 'B');
  assert.strictEqual(g.players[g.second].id, 'D');
  g.attack('A', '12S');
  throws(() => g.attack('D', '12H'), 'second attacker must wait for pobato');
  throws(() => g.attack('C', '12D'), 'third player can never throw in');
  g.defend('B', '13S', 0);                             // Q♠ beaten by K♠
  g.attack('A', '13H');                                // A adds a King (rank on table)
  g.pobato('A');
  throws(() => g.attack('A', '2D'), 'A is done after pobato');
  g.attack('D', '12H');                                // D's turn
  assert.strictEqual(g.table.length, 3);
  console.log('ok  two attackers in order, pobato is final');
}

// Pivot only before anything is beaten.
{
  const g = setup([
    [C(7, 'S'), C(8, 'H'), C(9, 'D')],
    [C(7, 'H'), C(8, 'S'), C(10, 'D'), C(4, 'D'), C(5, 'D'), C(6, 'D')],
    [C(2, 'H'), C(3, 'H'), C(4, 'H'), C(5, 'H'), C(6, 'H'), C(9, 'H')],
    [C(2, 'S')],
  ]);
  g.attack('A', '7S');
  assert(g.legalFor(1).pivot.includes('7H'), 'B can pivot a 7 with a 7');
  g.defend('B', '8S', 0);                              // B beats instead
  g.attack('A', '8H');
  assert.deepStrictEqual(g.legalFor(1).pivot, [], 'no pivot once a card was beaten');
  console.log('ok  pivot blocked after a defense');
}

// Pivot passes the attack on; pivoter becomes first attacker.
{
  const g = setup([
    [C(7, 'S'), C(9, 'D')],
    [C(7, 'H'), C(8, 'S'), C(10, 'D'), C(4, 'D'), C(5, 'D'), C(6, 'D')],
    [C(2, 'H'), C(3, 'H'), C(4, 'H'), C(5, 'H'), C(6, 'H'), C(9, 'H')],
    [C(2, 'S'), C(3, 'S')],
  ]);
  g.attack('A', '7S');
  g.pivot('B', '7H');
  assert.strictEqual(g.players[g.attacker].id, 'B');
  assert.strictEqual(g.players[g.defender].id, 'C');
  assert.strictEqual(g.players[g.second].id, 'A', "second attacker = pivoter's right");
  assert.strictEqual(g.table.length, 2);
  console.log('ok  pivot moves the attack and the roles');
}

// Eat: attackers can still throw in matching ranks, then defender picks everything up.
{
  const g = setup([
    [C(9, 'S'), C(9, 'H'), C(2, 'D')],
    [C(3, 'D'), C(4, 'D'), C(5, 'D'), C(6, 'D'), C(7, 'D'), C(8, 'D')],
    [C(2, 'H')],
    [C(9, 'D'), C(3, 'S')],
  ]);
  g.attack('A', '9S');
  g.eat('B');
  g.attack('A', '9H');                                 // A has nothing else matching → auto pobato
  g.attack('D', '9D');                                 // D throws in, then has nothing left → auto pobato
  assert.strictEqual(g.players[1].hand.length, 9, 'B ate 3 cards');
  assert.strictEqual(g.players[g.attacker].id, 'C', 'eater skips their attack');
  console.log('ok  eat + throw-ins');
}

// Limit of 6 attack cards.
{
  const g = setup([
    [C(7, 'S'), C(7, 'H')],
    [C(2, 'H'), C(3, 'H'), C(4, 'H'), C(5, 'H'), C(6, 'H'), C(9, 'H'), C(10, 'H'), C(11, 'H')],
    [C(2, 'S')],
    [C(2, 'D')],
  ], 0, 'X');
  assert.strictEqual(g.limit, 6, 'limit is 6 even though defender holds 8');
  // Five 7s already on the table, all beaten:
  g.table = [1, 2, 3, 4, 5].map(k => ({ attack: C(7, 'Z' + k), defense: C(8, 'Z' + k) }));
  assert(g.canAttackWith(0, g.players[0].hand[0]), '6th card allowed');
  g.table.push({ attack: C(7, 'Z6'), defense: null });
  assert(!g.canAttackWith(0, g.players[0].hand[0]), '7th card blocked');
  console.log('ok  6-card attack limit');
}

// 2 players: no second attacker.
{
  const g = setup([[C(5, 'S'), C(6, 'S')], [C(9, 'S'), C(10, 'S'), C(2, 'H'), C(3, 'H'), C(4, 'H'), C(5, 'H')]]);
  assert.strictEqual(g.second, -1);
  console.log('ok  2-player game has one attacker');
}
console.log('All rule checks passed.');
