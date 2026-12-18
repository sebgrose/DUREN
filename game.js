'use strict';
// Durak rules engine — house rules:
// - Full 52-card deck (2 through Ace), bottom card sets trump, 6 cards each.
// - Lowest trump attacks first, attacking the player to their left (next seat).
// - Only two attackers per round: the first attacker, then the player on the first
//   attacker's right. The first attacker throws until they say "pobato"; then the
//   second attacker gets a turn. Once you say pobato you're done for that round.
// - Attackers can only add cards of a rank already on the table. Max 6 attack cards,
//   and never more than the defender holds.
// - Defender beats with a higher card of the same suit or any trump, or "eats" the cards.
//   After eating, the attackers can still throw in matching cards.
// - PIVOT: before anything has been beaten, the defender can play a card of the same rank
//   as the attack to pass it to the next player. The pivoter becomes the first attacker.

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const HAND_SIZE = 6;
const MAX_ATTACK = 6;
const RANK_NAMES = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeDeck() {
  const d = [];
  for (const s of SUITS) for (const r of RANKS) d.push({ id: r + s, rank: r, suit: s });
  return shuffle(d);
}

function label(c) {
  return (RANK_NAMES[c.rank] || c.rank) + SUIT_SYMBOLS[c.suit];
}

class GameError extends Error {}

class DurakGame {
  constructor(players) {
    if (players.length < 2 || players.length > 6) throw new GameError('Durak needs 2–6 players');
    this.players = players.map(p => ({ id: p.id, name: p.name, hand: [], out: false }));
    this.deck = makeDeck();
    this.trumpCard = this.deck[0]; // bottom card, face up; drawn last
    this.trump = this.trumpCard.suit;
    this.discardCount = 0;
    this.table = [];
    this.finished = false;
    this.loser = null;
    this.finishOrder = [];
    this.log = [];

    for (let n = 0; n < HAND_SIZE; n++) for (const p of this.players) p.hand.push(this.deck.pop());

    let first = -1, low = 99;
    this.players.forEach((p, i) => {
      for (const c of p.hand) if (c.suit === this.trump && c.rank < low) { low = c.rank; first = i; }
    });
    if (first === -1) first = Math.floor(Math.random() * this.players.length);
    this.addLog(`Trump is ${SUIT_SYMBOLS[this.trump]}. ${this.players[first].name} has the lowest trump and attacks first.`);
    this.startBout(first);
  }

  addLog(msg) {
    this.log.push(msg);
    if (this.log.length > 50) this.log.shift();
  }

  idx(id) {
    const i = this.players.findIndex(p => p.id === id);
    if (i === -1) throw new GameError("You're not in this game");
    return i;
  }

  nextActive(i) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const j = (i + k) % n;
      if (!this.players[j].out) return j;
    }
    return i;
  }

  prevActive(i) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const j = (i - k + n) % n;
      if (!this.players[j].out) return j;
    }
    return i;
  }

  // Second attacker = player on the first attacker's right (none in a 2-player game).
  secondFor(attacker) {
    const p = this.prevActive(attacker);
    return p === this.defender || p === attacker ? -1 : p;
  }

  startBout(attacker) {
    this.attacker = attacker;
    this.defender = this.nextActive(attacker);
    this.second = this.secondFor(attacker);
    this.stage = 'first'; // 'first' → 'second' → 'done'
    this.table = [];
    this.taking = false;
    this.limit = Math.min(MAX_ATTACK, this.players[this.defender].hand.length);
  }

  currentThrower() {
    if (this.stage === 'first') return this.attacker;
    if (this.stage === 'second') return this.second;
    return -1;
  }

  advanceStage() {
    if (this.stage === 'first' && this.second !== -1) this.stage = 'second';
    else this.stage = 'done';
  }

  beats(d, a) {
    return (d.suit === a.suit && d.rank > a.rank) || (d.suit === this.trump && a.suit !== this.trump);
  }

  uncoveredCount() {
    return this.table.filter(s => !s.defense).length;
  }

  tableRanks() {
    const r = new Set();
    for (const s of this.table) {
      r.add(s.attack.rank);
      if (s.defense) r.add(s.defense.rank);
    }
    return r;
  }

  canAttackWith(i, card) {
    if (this.finished || i !== this.currentThrower()) return false;
    if (this.table.length === 0) return i === this.attacker;
    if (this.table.length >= this.limit) return false;
    if (this.uncoveredCount() + 1 > this.players[this.defender].hand.length) return false;
    return this.tableRanks().has(card.rank);
  }

  // Pivot is only possible while nothing on the table has been beaten
  // and every attack card matches the pivot card's rank.
  canPivot(card) {
    if (this.taking || this.table.length === 0) return false;
    if (this.table.some(s => s.defense)) return false;
    if (!this.table.every(s => s.attack.rank === card.rank)) return false;
    const next = this.nextActive(this.defender);
    if (next === this.defender) return false;
    return this.players[next].hand.length >= this.table.length + 1;
  }

  findCard(p, cardId) {
    const c = p.hand.find(x => x.id === cardId);
    if (!c) throw new GameError("You don't have that card");
    return c;
  }

  removeCard(p, card) {
    p.hand.splice(p.hand.indexOf(card), 1);
  }

  attack(id, cardId) {
    const i = this.idx(id), p = this.players[i];
    const card = this.findCard(p, cardId);
    if (!this.canAttackWith(i, card)) throw new GameError("You can't play that card right now");
    const firstCard = this.table.length === 0;
    this.removeCard(p, card);
    this.table.push({ attack: card, defense: null });
    this.addLog(`${p.name} ${firstCard ? 'attacks with' : 'throws in'} ${label(card)}`);
    this.check();
  }

  defend(id, cardId, target) {
    const i = this.idx(id), p = this.players[i];
    if (i !== this.defender || this.taking) throw new GameError("You're not defending right now");
    const card = this.findCard(p, cardId);
    const slot = this.table[target];
    if (!slot || slot.defense) throw new GameError('Pick an uncovered card to beat');
    if (!this.beats(card, slot.attack)) throw new GameError(`${label(card)} doesn't beat ${label(slot.attack)}`);
    this.removeCard(p, card);
    slot.defense = card;
    this.addLog(`${p.name} beats ${label(slot.attack)} with ${label(card)}`);
    this.check();
  }

  pivot(id, cardId) {
    const i = this.idx(id), p = this.players[i];
    if (i !== this.defender) throw new GameError("You're not defending");
    const card = this.findCard(p, cardId);
    if (!this.canPivot(card)) throw new GameError("You can't pivot with that card");
    const next = this.nextActive(this.defender);
    this.removeCard(p, card);
    this.table.push({ attack: card, defense: null });
    this.attacker = i;
    this.defender = next;
    this.second = this.secondFor(i);
    this.stage = 'first';
    this.limit = Math.max(this.table.length, Math.min(MAX_ATTACK, this.players[next].hand.length));
    this.addLog(`${p.name} pivots with ${label(card)} — ${this.players[next].name} is now defending`);
    this.check();
  }

  eat(id) {
    const i = this.idx(id);
    if (i !== this.defender || this.taking) throw new GameError("You can't eat right now");
    if (this.uncoveredCount() === 0) throw new GameError('Nothing to eat — all cards are beaten');
    this.taking = true;
    this.addLog(`${this.players[i].name} eats. Attackers can still throw in matching cards.`);
    this.check();
  }

  pobato(id) {
    const i = this.idx(id);
    if (i !== this.currentThrower()) throw new GameError("It's not your turn to attack");
    if (this.table.length === 0) throw new GameError('You need to start the attack');
    this.addLog(`${this.players[i].name}: pobato`);
    this.advanceStage();
    this.check();
  }

  // Round ends once the defender has beaten everything (or is eating) and both
  // attackers have said pobato. An attacker with nothing legal to add says it automatically.
  check() {
    if (this.table.length === 0) return;
    if (!this.taking && this.uncoveredCount() > 0) return;
    while (this.stage !== 'done') {
      const t = this.currentThrower();
      if (this.players[t].hand.some(c => this.canAttackWith(t, c))) return;
      this.addLog(`${this.players[t].name} has nothing to add — pobato`);
      this.advanceStage();
    }
    this.endBout();
  }

  endBout() {
    const def = this.players[this.defender];
    const cards = this.table.flatMap(s => (s.defense ? [s.attack, s.defense] : [s.attack]));
    const took = this.taking;
    if (took) {
      def.hand.push(...cards);
      this.addLog(`${def.name} eats ${cards.length} card${cards.length === 1 ? '' : 's'}`);
    } else {
      this.discardCount += cards.length;
      this.addLog(`${def.name} defends successfully — cards discarded`);
    }
    this.table = [];

    // Refill to 6: first attacker, then the second attacker, then everyone else, defender last.
    const order = [this.attacker];
    if (this.second !== -1) order.push(this.second);
    const n = this.players.length;
    for (let k = 1; k < n; k++) {
      const j = (this.attacker + k) % n;
      if (j !== this.defender && !order.includes(j) && !this.players[j].out) order.push(j);
    }
    order.push(this.defender);
    for (const j of order) {
      const p = this.players[j];
      while (p.hand.length < HAND_SIZE && this.deck.length) p.hand.push(this.deck.pop());
    }

    if (this.deck.length === 0) {
      for (const p of this.players) {
        if (!p.out && p.hand.length === 0) {
          p.out = true;
          this.finishOrder.push(p.id);
          this.addLog(`${p.name} is out of cards — safe!`);
        }
      }
    }

    const active = this.players.filter(p => !p.out);
    if (active.length <= 1) {
      this.finished = true;
      this.loser = active[0] ? active[0].id : null;
      this.addLog(active[0] ? `${active[0].name} is the durak!` : "It's a draw — nobody is the durak.");
      return;
    }

    let next;
    if (took) next = this.nextActive(this.defender);
    else next = this.players[this.defender].out ? this.nextActive(this.defender) : this.defender;
    this.startBout(next);
  }

  sortedHand(p) {
    const suitOrder = s => (s === this.trump ? 9 : SUITS.indexOf(s));
    return [...p.hand].sort((a, b) => suitOrder(a.suit) - suitOrder(b.suit) || a.rank - b.rank);
  }

  legalFor(i) {
    const p = this.players[i];
    const L = { attack: [], defend: {}, pivot: [], canEat: false, canPobato: false };
    if (this.finished || p.out) return L;
    if (i === this.defender) {
      if (!this.taking) {
        for (const c of p.hand) {
          const targets = [];
          this.table.forEach((s, k) => { if (!s.defense && this.beats(c, s.attack)) targets.push(k); });
          if (targets.length) L.defend[c.id] = targets;
          if (this.canPivot(c)) L.pivot.push(c.id);
        }
        L.canEat = this.uncoveredCount() > 0;
      }
    } else {
      for (const c of p.hand) if (this.canAttackWith(i, c)) L.attack.push(c.id);
      L.canPobato = i === this.currentThrower() && this.table.length > 0;
    }
    return L;
  }

  waitingOn() {
    if (this.finished) return [];
    if (this.table.length === 0) return [this.players[this.attacker].id];
    const w = [];
    if (!this.taking && this.uncoveredCount() > 0) w.push(this.players[this.defender].id);
    const t = this.currentThrower();
    if (t !== -1) w.push(this.players[t].id);
    return w;
  }

  viewFor(id) {
    const i = this.players.findIndex(p => p.id === id);
    const pid = k => (k === -1 ? null : this.players[k].id);
    return {
      trump: this.trump,
      trumpCard: this.trumpCard,
      deckCount: this.deck.length,
      discardCount: this.discardCount,
      limit: this.limit,
      taking: this.taking,
      finished: this.finished,
      loser: this.loser,
      finishOrder: this.finishOrder,
      attacker: pid(this.attacker),
      second: pid(this.second),
      defender: pid(this.defender),
      thrower: pid(this.currentThrower()),
      firstDone: this.stage !== 'first',
      secondDone: this.stage === 'done',
      players: this.players.map(p => ({ id: p.id, name: p.name, count: p.hand.length, out: p.out })),
      table: this.table,
      hand: i === -1 ? [] : this.sortedHand(this.players[i]),
      legal: i === -1 ? null : this.legalFor(i),
      waitingOn: this.waitingOn(),
      log: this.log.slice(-12),
    };
  }
}

module.exports = { DurakGame, GameError, label };
