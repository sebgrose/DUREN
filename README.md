# DUREN

DUREN is an online version of Durak with house rules, for 2–6 players. Friends join from any browser, on a computer or phone, with a 4-letter room code or an invite link.

## House rules
- Full 52-card deck (2 through Ace). The bottom card is flipped to set trump, and everyone gets 6 cards.
- Whoever has the lowest trump attacks the player on their left with any one card.
- **Two attackers per round.** The first attacker keeps adding cards of any rank already on the table until they say **Pobato**. Then the player on the first attacker's right gets a turn. Once you say Pobato you're done for that round. If you have nothing you can add, the game says Pobato for you.
- At most 6 attack cards, and never more than the defender holds.
- The defender beats each card with a higher card of the same suit or with a trump, or presses **Eat**. After the defender eats, the attackers can still throw in matching cards.
- **Pivot:** before anything has been beaten, the defender can play a card of the same rank to pass the attack to the next player. The pivoter becomes the first attacker.
- If both attackers say Pobato and every card is beaten, the cards are discarded and the defender attacks next. Players who run out of cards after the deck is empty are safe. The last one holding cards is the durak.

## Try it on your own computer first

1. Install Node.js 18 or newer from https://nodejs.org
2. In this folder, run:
   ```
   npm install
   npm start
   ```
3. Open http://localhost:3000 in two or three browser windows (use a private window for each extra player) and play against yourself to get a feel for it.

## Put it online so friends in other states can join (free, about 10 minutes)

The simplest option is **Render** (render.com). Its free plan supports the live connections this game uses.

1. Make a free GitHub account if you don't have one. Create a new repository and upload all the files in this folder **except** `node_modules` (dragging them onto the GitHub web page works).
2. Sign up at https://render.com with your GitHub account.
3. Click **New → Web Service** and pick your repository.
4. Use these settings:
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Instance type:** Free
5. Click **Create Web Service**. After a minute or two you'll get a URL like `https://duren-xxxx.onrender.com`.
6. Open that URL, create a room, and send your friends the invite link.

**Note:** on the free plan the server goes to sleep after about 15 minutes with no players. The first person to open the link may wait up to a minute while it wakes up. Railway or Fly.io work too if you'd rather use them.

## How it works

| File | What it does |
|---|---|
| `game.js` | The rules engine with all the house rules above. It only sends each player their own hand. |
| `server.js` | Express + Socket.io server. Manages rooms, runs every move through the rules engine, and sends each player their updated view. |
| `public/index.html` | The whole browser client: lobby, waiting room and game table. |
| `test/rules.js` | Checks each house rule (two attackers, Pobato, Pivot, Eat, 6-card limit). |
| `test/simulate.js` | Plays 4,000 random games to make sure the rules never break (`npm test`). |
| `test/e2e.js` | Plays a full 3-player game over real network connections, including a reconnect. Needs `npm install --no-save socket.io-client` first. |

**Details:**
- If someone refreshes or briefly loses their connection, they rejoin automatically and keep their hand.
- Rooms are stored in memory. If the server restarts, games in progress are lost.

## Ideas for next steps
- Chat or emoji reactions
- A running scoreboard of who has been the durak most often
- Sound when it's your turn
