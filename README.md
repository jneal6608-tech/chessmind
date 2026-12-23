# ChessMind

A personal chess coach built to take you to 2500. It syncs your Chess.com games
every time you open it, analyses every move with Stockfish, rates every part of
your game (down to single squares, files, opening lines and endgame types), and
builds your training around exactly what costs you points. It teaches the way
Chess.com's Game Review does: a coach that talks you through every move, labels
it (Brilliant, Great, Best… Blunder), and lets you retry your mistakes. The coach
speaks in one or two short sentences beside the board; longer explanations are
behind **More**. When your move is good but not the best, it tells you so and lets
you try again until you find the best one, with the reason it is better.

Free to run: Stockfish runs in your browser, data stays on your device, the
Chess.com public API needs no login. Works on iPhone (add it to your Home
Screen), Android, Chromebooks and desktops, offline included.

## Using it every day

The layout follows Chess.com's: menu on the left (tabs at the bottom on a phone),
board on the left, panel on the right.

- **Home**: what happened since you were last here, today's plan for 10/20/45
  minutes, your next lesson, the daily puzzle, your weak spots by kind (skill,
  side of the board, square, file, opening line, endgame type, tactic, habit),
  ratings, and the road to your target.
- **Play** bots with **Coach mode** (every move graded as you play, threats, hints,
  undo), **Nemesis bots** that steer into your worst lines, **blindfold** games,
  opening-line practice, and replays of a lost game from your mistake.
- **Puzzles**: rated puzzles with a path of levels, Puzzle Rush, daily puzzle,
  custom puzzles by theme and rating, Pressure cooker, your own mistakes. About
  40,000 puzzles from the Lichess puzzle database, chosen around your level and
  your weak themes.
- **Learn**: **your path** (lessons ordered by what your games need), courses,
  explainer videos, and board challenges at the end of each lesson.
- **Openings**: 34 courses with lines to learn, practise and explore, videos,
  model games, typical puzzles, your own results, repertoire holes, master games
  and what players at your rating play (Lichess opening explorer).
- **Train**: Calculation, Imagination, Board vision, Chess language, Thinking
  trainer, Blindfold ladder, Woodpecker cycles, endgames, Finish what you
  started / Hold the fort, monthly exam, weekly film.
- **Games**: every game with accuracy and estimated rating, and a **Game Review**
  with a coach comment for every move, key moments and Retry on every mistake.
- **Stats**: skill ratings, Board map, style and Style Mirror, Mistake DNA,
  calculation horizon, tilt guard, 2500 Shadow, charts.
- **Watch**: all explainer videos by topic. They are public YouTube videos by the
  channels named under each one, and play from YouTube when you press play.
- **Move your data** between iPhone and laptop: share a backup (Files / iCloud
  Drive / AirDrop) and import it on the other device; importing merges.

## Run it

Requires Node 20+.

```bash
git clone https://github.com/jneal6608-tech/chessmind.git
cd chessmind
```

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm test           # unit + engine integration tests (Stockfish runs in Node)
npm run build      # production build in dist/
npm run preview    # serve the build at http://localhost:4173
```

`npm run dev` / `npm run build` copy the Stockfish WebAssembly engine from
`node_modules/stockfish` into `public/engine/` first (`scripts/copy-engine.mjs`).

## Deploy

### GitHub Pages (free, automatic)

`.github/workflows/deploy.yml` tests, builds (with the full Stockfish for
laptops) and publishes the app every time `main` changes, at
`https://<user>.github.io/chessmind/`. One-time setup: repository **Settings →
Pages → Source: GitHub Actions**. Each later push to `main` updates the site, and
installed copies update themselves.

### Other hosts

The build is a static site (`dist/`) with relative paths and hash routing, so it
works on any static host and in sub-folders, with no rewrite rules.

- **Netlify:** Add new site → Import from Git → pick this repo. `netlify.toml`
  supplies the build command and output folder.
- **Vercel:** import the repo; `vercel.json` supplies the rest.
- **Anything else:** `npm run build`, upload `dist/`.

The engine is the single-threaded Stockfish 19 build, so no special headers
(COOP/COEP) are needed. By default only the "lite" build (2 MB) is deployed: it
runs well on phones. For stronger reviews on laptops, build with the full NNUE
build (99 MB; some free hosts limit file sizes, so it is opt-in) and choose it
in Settings:

```bash
FULL_ENGINE=1 npm run build
```

### Launch on your phone and computer

- **iPhone:** open the site in **Safari** → Share → **Add to Home Screen** → open
  ChessMind from the new icon → enter your Chess.com username on Home.
- **Android:** open in Chrome → menu → **Install app**.
- **Computer:** open in Chrome or Edge → the install icon in the address bar
  (**Install ChessMind**) gives it its own window and Dock/taskbar icon. In
  Settings → Coach and engine, choose **Stockfish 19 full** for stronger reviews.
- **Both:** Chess.com games sync on each device by themselves. To carry training
  progress across, use Settings → **Move data between devices**.

### iPhone

Open the deployed site in Safari → Share → **Add to Home Screen**. It then opens
full screen like an app, works offline, and Safari keeps its data (sites that
are not on the Home Screen can have their storage cleared after a week unused).

### Offline

After one visit with a connection the whole app is saved on the device: pages,
engine, piece pictures and every puzzle (about 8 MB). Settings → Your data shows
whether it is **Ready**. Puzzles stay saved across app updates. Videos, the opening
explorer, Chess.com sync and the optional Claude coach need a connection. See
`src/sw/sw.js` and `src/services/offline.ts`.

### Self-updating

Each build writes `version.json` and a service worker (`sw.js`). The app checks
for a new version when it starts, every 30 minutes and when it comes back to the
foreground, and shows "Update now"; the next fresh start loads the new version
anyway. Your data is updated on its own too: every start syncs Chess.com,
analyses new games and recomputes every rating and the plan.

## The coaching layer

| What | Where |
|---|---|
| Chess.com sync: only archives that can hold new games, dedupe by game URL, ratings per time class, Chess.com accuracy, clocks | `src/sync/chesscom.ts`, `src/sync/session.ts` |
| Skill ratings per facet (tactics, attack, calculation, defence, strategy, openings, middlegame, endgames, conversion, time, imagination, vision), per opening family and line, endgame type and tactic | `src/analysis/skills.ts` |
| Accuracy → estimated rating, game rating, performance | `src/analysis/ratingModel.ts` |
| Board Map: wings, files, ranks, squares, attack vs defence per wing, "a piece on a key square" | `src/analysis/boardmap.ts` |
| Style profile and Style Mirror | `src/analysis/style.ts` |
| Opening recommendations: fix, keep, fits your style, stretch picks | `src/analysis/openingRecs.ts` |
| Your repertoire tree from your games and its holes | `src/analysis/repertoire.ts` |
| Mistake DNA (named habits) | `src/analysis/mistakeDna.ts` |
| Calculation horizon, tilt guard, 2500 Shadow, forecast and levers, report card, chess-language level, since-last-visit recap | `src/analysis/insights.ts` |
| Weak-spot slots, strengths, discoveries for Home | `src/services/coach.ts` |
| Short coach lines, why one move beats another, hints | `src/coach/brief.ts`, `better.ts`, `hints.ts` |
| Master-game comments in Guess the move | `src/coach/voice.ts` |
| Puzzle rating (Glicko) | `src/training/puzzleRating.ts` |
| Vision, calculation, imagination and chess-language drills | `src/training/drills.ts`, `src/ui/drills/*` |
| Notation ↔ words (tap any move in coach text) | `src/chess/language.ts`, `src/ui/Explained.tsx` |
| Woodpecker cycles | `src/training/woodpecker.ts`, `src/ui/drills/Woodpecker.tsx` |
| Opening explorer (masters, your level), master games, guess the move | `src/services/explorer.ts`, `src/ui/GuessMaster.tsx`, `src/pages/openings/*` |
| Puzzle library: files per rating band, choice around your level and weak themes | `src/training/library.ts`, `public/puzzles/`, built by `scripts/build-puzzle-library.ts` |
| Lessons, courses and your path | `src/data/courses.ts`, `src/training/path.ts`, `src/pages/Learn.tsx`, `src/pages/Lesson.tsx` |
| Explainer videos (checked by `scripts/check-videos.ts`) | `src/data/videos.ts`, `src/ui/Video.tsx`, `src/pages/Watch.tsx` |
| Moving data between devices (merge rules) | `src/store/db.ts` (`mergeKv`, `preferIncoming`), `src/pages/Transfer.tsx` |

### How the skill ratings work
Every rating is anchored to your real rating (Chess.com, the time class you play
most; or ChessMind's estimate). For each kind of position, the accuracy of your
moves there is compared with your overall accuracy, with a baseline per kind
(tactical positions are harder to play accurately than quiet ones), and turned
into rating points with an accuracy→rating curve. Openings also use your
results against the opponents' ratings. Puzzles and drills on the matching
themes are Elo-rated and blended in. Small samples are pulled toward your level
and shown with a wider ±. These are estimates for coaching, not official ratings.

### Teaching style
Chess.com's teaching method, rebuilt (no Chess.com text, video or artwork is
used; the videos are public YouTube videos): Game Review with a coach comment for every move, the same move classes and
the published thresholds behind them (by winning chances lost), estimated game
rating, key moments, "Best", "Show follow-up" and **Retry** on every mistake,
**Learn from mistakes**, rated puzzles with +/- per puzzle, Puzzle Rush, lessons
that end in board challenges, drills against the engine, coordinates vision.
Lessons and coach lines follow your chess-language level: short lines in plain
words at first, longer notation as you improve; lessons with long lines are
marked, never hidden.

## How it teaches

- **Plain-words stories.** Every engine line is told move by move ("they take your
  queen with the knight…") and ends with what you actually win or lose
  ("you give up your queen for a knight").
- **Try it yourself.** In game reviews, exercises and Ask the coach you can play your
  own idea; Stockfish answers and the coach explains why it works or fails, shows it
  on the board step by step, and lets you try again.
- **Tap a term.** Chess terms (fork, pin, opposition, passed pawn…) are used
  normally; tap one to see a short definition.
- **Board labels.** Files a–h and ranks 1–8 are printed around the board.

## Coaching built around you

- **Your coach.** A 2D illustrated coach guides every exercise and lesson; the mood
  changes with how you are doing (`src/ui/Coach.tsx`).
- **Road to 2000** (Home). Your games measured against a ~2000 player: blunders and
  mistakes per game, accuracy per phase, conversion of winning positions, opening
  health, fast-move errors, colour split and tactics rating. The biggest gaps become
  ranked findings with the lesson and drill that fix them, plus a 7-day plan
  (`src/analysis/diagnosis.ts`).
- **Threats explained.** In "spot the threat" exercises, "What are they threatening?"
  shows the threat on the board and tells it move by move; after every exercise the
  coach explains the threat and the lesson behind the pattern (`src/data/themeGuides.ts`).
- **Why the engine move is better, in words.** Outposts, open files, bad bishops,
  prophylaxis (stopping their threat), new threats, pawn breaks, space and the engine's
  plan (`src/coach/positional.ts`). Every comparison opens a board where you play both
  sides to test the follow-ups.
- **Principles** (under Learn). 32 guided lessons (thinking, openings, pawn
  structures, pieces, strategy, attack and defence, endgames) at club, advanced and
  expert level, with engine-checked "your move" challenges. Lessons that fix your own
  weaknesses are recommended first (`src/data/principles.ts`). Every lesson has at least
  one board challenge, and a test checks each answer against Stockfish. Progress and
  first-try results are stored in the app database, so they are part of the Settings
  backup and merge when you import it on another device (`src/store/lessons.ts`).
- **Openings with a profile.** Every opening is labelled sharp / balanced / positional,
  light / medium / heavy theory and attacking / counterattacking / solid / defensive,
  with its typical middlegame, who it suits and what to know first; every line is
  named and explained (`src/data/openingInfo.ts`). 34 courses.

## Analysis tools

- **Every move rated.** Each move in a reviewed game gets a label: Brilliant (a sound
  sacrifice), Great (the only good move), Best, Excellent, Good, Book, Inaccuracy,
  Mistake, Miss or Blunder. Click any move to see why.
- **Why this move and not that one.** For every move that wasn't the best, the review
  compares it with Stockfish's choice in concrete terms: material at the end of each
  line, pawn structure, king safety, development, loose pieces, and what the
  opponent's reply does.
- **Tactics that actually work.** Forks, pins, skewers, discovered attacks and
  "attacking the knight" are only mentioned when they win something after the
  opponent's best defence (`src/chess/tactics.ts`). Captures say whether the piece was
  defended (a trade) or free.
- **Analysis board** (`#/analysis`, and "Analyse from here" in every review): play your
  own follow-ups for both sides with a live evaluation bar, Stockfish's top three lines,
  a label for each move you try, and "which capture is better?" when a piece can be
  taken more than one way.

## What is in it

| Area | Where |
|---|---|
| Rules, SEE, pawn structure, phase | `src/chess/util.ts` (on top of chess.js) |
| Tactical pattern detection (fork, pin, skewer, discovered attack, hanging piece, back-rank mate…) | `src/chess/motifs.ts` |
| Stockfish UCI client (browser worker / Node process) | `src/engine/uci.ts`, `browser.ts`, `node.ts` |
| Opponent levels and personalities | `src/engine/opponent.ts` |
| Game review: evals, classification, accuracy, critical moments, phases, lessons | `src/analysis/review.ts` |
| Weakness classifier (cause of each mistake + confidence) | `src/analysis/classify.ts` |
| Weakness profile (recurring / developing / improving / one-time, priorities) | `src/analysis/profile.ts` |
| Strength estimate (separate from real ratings) and weekly report | `src/analysis/strength.ts`, `weekly.ts` |
| Exercises from your games, selection, spaced repetition, daily plan | `src/training/*` |
| Coach: explanations, plain-words stories and "try it" verdicts (`teach.ts`), built-in Q&A, optional Claude | `src/coach/*` |
| Persistence (IndexedDB), backups | `src/store/*` |
| Screens | `src/pages/*`, `src/ui/*` |
| Data: 24 opening courses, theory endgames and studies, glossary, opening names, exercise bank | `src/data/*` |

### How mistakes are classified
For each of your inaccuracies, mistakes, blunders and missed wins the reviewer
looks at: tactical patterns in the engine's best line (what you missed), patterns
in the opponent's best reply (what you allowed), whether the threat already existed
before your move (a "null move" search), static exchange evaluation (did you leave
something hanging or start a losing exchange), structural changes (pawn shield,
doubled/isolated pawns, knight on the rim, passive retreats), opening principles
(early queen, moving a piece twice, flank pawns), endgame features (king activity,
passed pawns, conversion of winning positions) and time spent on the move. Each
cause gets a confidence; when no rule explains the engine's preference the cause
is marked as uncertain instead of guessed.

### Opponents
Weaker levels search less deeply and may choose among near-best moves (and
occasionally decide from a very shallow search), so their mistakes are the kind
humans make: missing a tactic two or three moves deep. Personalities re-rank only
moves that are already acceptable for the level. The Master level is plain
Stockfish with the chosen thinking time. Level ratings are approximate guides,
not calibrated against human rating pools.

### Exercise bank
`src/data/puzzles.json` is generated by `scripts/gen-puzzles.ts` (engine
self-play with human-like oversights; every position checked at depth 12 and 16
for a unique solution) and merged by `scripts/merge-puzzles.ts`. Regenerate with:

```bash
npx tsx scripts/gen-puzzles.ts 1 200 data-src/gen/p1.json
npx tsx scripts/merge-puzzles.ts
```

### Optional Claude coach
In Settings you can add an Anthropic API key. The AI Coach then answers free-form
questions with Claude, which must call the local Stockfish tools for every
evaluation. Without a key the built-in coach answers from Stockfish directly
(best move, threats, plans, "is this move good?"). The key is stored only in
the browser and sent only to `api.anthropic.com`.

## Licences
Stockfish (GPLv3), chessground (GPLv3), chess.js (BSD-2), cburnett pieces
(GPLv2+), Lichess chess-openings names (CC0), Lichess puzzle database (CC0). Videos belong to
their channels and are only embedded. ChessMind is therefore GPLv3.

## Tests

`npm test` runs 401 tests (Vitest, Stockfish running in Node):

- **Rules** (`tests/rules.test.ts`): legal destinations, pins, castling (both
  sides, through/out of check, lost rights), en passant (and its expiry),
  promotion incl. under-promotion and capture-promotion, checkmate, stalemate,
  threefold repetition, insufficient material, static exchange evaluation,
  position sanity checks.
- **Patterns** (`tests/motifs.test.ts`): forks, pins, skewers, discovered
  attacks, hanging pieces, mates, back-rank mate vs. other mates.
- **Engine** (`tests/engine.test.ts`): start-up, mate detection, MultiPV,
  cancellation, termination and restart, every level and personality.
- **Analysis** (`tests/analysis.test.ts`): classification, causes and confidence
  on real games, recurring vs one-time weaknesses, strength estimate, exercises
  from your own mistakes, built-in coach answers.
- **Training** (`tests/training.test.ts`): spaced repetition, adaptive theme
  ratings, exercise selection order.
- **Persistence & import** (`tests/store.test.ts`): IndexedDB round trip,
  backup export/import (API key excluded), PGN parsing with clock times.
- **Data** (`tests/data.test.ts`): every repertoire line is legal, every theory
  endgame has the verdict we teach (checked by Stockfish at depth 22), every bank
  exercise has a legal solution.

Browser flows were checked with Playwright: playing full games (click and
drag), illegal moves, takebacks, reload persistence, checkmate, resign,
promotion, review walkthrough, PGN import, exercise solving and hints, endgame
play-outs vs Stockfish, the coach, opening practice, and layouts at phone width.

## Known limitations

- **Opponent ratings are approximate.** Levels are tuned by search depth and
  move choice, not calibrated against human players.
- **The strength estimate is ChessMind's own number** from results against its
  opponents (and rated imported games). It is shown next to, never in place of,
  your real ratings.
- **Cause classification is heuristic.** Each cause carries a confidence; low
  confidence is shown as such.
- **Videos** need a connection and can be taken down by their channels;
  `scripts/check-videos.ts` finds ones that no longer play.
- **Chess.com sync** uses the public API from the browser. The build sandbox
  could not reach chess.com, so the sync was tested against recorded-format
  fixtures (unit tests and a browser run with a mocked API), not the live site.
- **The opening explorer** uses the free Lichess explorer API from the browser. It
  was tested against recorded-format fixtures, not the live service (no network
  access from the build sandbox). If Lichess requires a token for it, add a free
  personal token in Settings → Coach and engine; you don't need to play on Lichess.
- **Skill, square and opening ratings are estimates** built from accuracy and
  results; with few games they lean toward your overall rating.
- **The Claude coach** is optional and was not tested live (no API key in the
  build environment). The browser holds the key, which is only appropriate for
  a personal, single-user install.
- **Analysis depth** defaults to 12 for speed on Chromebooks; deeper settings
  are available but slower.
