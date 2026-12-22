# ChessMind rebuild: Chess.com look and flow, built around your own games

Approved 2026-12-22. The path is ordered by the player's games ("my path"), and every original feature stays.

## Why
Replace paying for Chess.com Diamond with an app that looks and works the way Chess.com does, but whose lessons,
puzzles and openings are chosen from the player's own mistakes, on the way to 2500.

## Goals
- Chess.com's layout, colours and flow on every screen: dark grey and green, left menu with sub-menus, green board,
  board on the left with the panel on the right; on phones the board on top and tabs at the bottom.
- Puzzles, lessons and openings that feel complete (path, levels, videos, many puzzles), ordered by your games.
- Embedded explainer videos for lessons, openings, endgames and tactics.
- Deeper coaching: a mistake is linked to earlier ones like it, a lesson and puzzles.

## Non-goals
- Live games against people (they stay on Chess.com and sync in). Accounts or a server.
- Copying Chess.com's logo, artwork, lesson text or members-only videos.

## Failure would be
Losing a feature or saved training data; a recolour that leaves the old card walls; videos that don't play.

## Approaches
1. **Rebuild every screen, keep the tested coaching engine and saved data (chosen).** Fast to a visible result and keeps 285 tests' worth of behaviour.
2. Rewrite the engine as well. Risks analysis quality and saved data, with nothing visible gained.
3. Recolour only. Leaves lessons, openings and puzzles weak, which is the actual complaint.

## Screens
- **Home**: ratings, today's plan, next lesson, daily puzzle, recent games with Review; weak spots below.
- **Puzzles**: level path, Rush, Daily, Custom (theme + rating), Pressure cooker, mistakes, Woodpecker.
  Tens of thousands of puzzles from the CC0 Lichess database, loaded by rating band; the mix leans to what you miss in games.
- **Lessons**: courses by level; each lesson has a video, a coached explanation, then several challenges. "Your path" orders lessons by your weaknesses and changes as you improve.
- **Openings**: library with your results, and one page per opening: board, move explorer, video, your results, Learn / Practice / Play, puzzles from that opening.
- **Game Review**: summary first, then coach comments and retry; "you've made this mistake before" with the matching lesson and puzzles.
- **Watch**: all videos, those for your weak spots first.

## Every original feature, and where it lives
| Menu | Features |
|---|---|
| Home | since-last-visit recap, plan 10/20/45, weak spots by kind, strengths, discoveries, tilt guard, streak, connect Chess.com, backup reminder, iPhone tip, road to target, report card |
| Play | bots (9 levels, 6 styles), Coach mode, Nemesis bots, Rewind & replay, blindfold, opening-line practice, play from position |
| Puzzles | rated, Rush 3/5/Survival, Pressure cooker, daily, themes, your mistakes, reviews due, Woodpecker cycles |
| Learn | lessons, openings (for you, your lines, courses, repertoire, performance, explorer, holes, guess the master's move), endgames, videos |
| Train | weak spots, daily challenge, Finish what you started, Hold the fort, Mistake DNA drills, Board map drills, Calculation, Imagination, Board vision, Chess language, Thinking trainer, Blindfold ladder, monthly exam |
| Games | all games, sync, PGN/Lichess import, Game Review, retry, learn from mistakes, weekly film |
| Stats | skill ratings, Board map heatmap, style + Style Mirror, Mistake DNA, calculation horizon, tilt, 2500 Shadow, charts |
| Tools | analysis board, ask the coach (Stockfish or Claude), settings, move data between devices |

## Rules
- Old links (`#/today`, `#/train/...`, `#/learn/lesson/...`) keep working. Saved data is never rewritten destructively.
- The app still works offline, except videos and the opening explorer, which say so.
- Videos load only when tapped (privacy, speed), through youtube-nocookie.com. Each ID is checked against YouTube when curated.

## Left to the builder
Exact spacing, icon drawings, puzzle file format, which videos.
