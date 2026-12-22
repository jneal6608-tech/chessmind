# Chess.com-style rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every ChessMind screen looks and flows like Chess.com, with puzzles, lessons, openings and videos chosen from the player's own games.

**Architecture:** Screens (`src/pages`, `src/ui`) are rebuilt on a new shell, theme and board/panel layout. The tested engine (`src/analysis`, `src/coach`, `src/engine`, `src/training`, `src/store`) stays and gains small pure modules: a puzzle library, a course catalogue, a learning path, a video catalogue and mistake history.

**Tech Stack:** React 19, Tailwind 4, chessground, chess.js, Stockfish WASM, Vitest, Playwright for screen checks.

**Spec:** docs/superpowers/specs/2026-12-22-chesscom-rebuild-design.md

## Global Constraints
- Old links keep working (`#/today`, `#/train/...`, `#/learn/lesson/...`). Saved data is never rewritten destructively.
- Works offline except videos and the opening explorer, which say so.
- Videos load only when tapped, through youtube-nocookie.com; every ID is checked against YouTube when curated.
- No Chess.com logo, artwork, lesson text or members-only videos.
- Every feature in the spec's table is reachable from the menu.

## Review Focus
1. Saved settings from the old version (board theme `walnut`): the board turns green once, and a theme chosen afterwards sticks. (Task 1)
2. A puzzle file that fails to load (offline, not cached): puzzles still work from the bundled bank. (Task 2)
3. A library puzzle missed in a session: it is still found by reviews after a reload, though it isn't in the bundled bank. (Task 2)
4. A brand-new player with no games: Home, path, openings and stats all show something useful to do. (Task 4)
5. Offline or blocked video: the card says so and the lesson continues without it. (Task 3)

---

### Task 1: Look, shell and navigation
**Files:** Modify `src/index.css`, `src/App.tsx`, `src/ui/common.tsx`, `src/ui/Board.tsx`, `src/store/settings.ts`; Create `src/ui/nav.ts`, `src/ui/Icon.tsx`; Test `tests/ui.test.ts`
**Interfaces:** Produces `NAV: NavItem[]` (`{id,label,icon,path,children?:{label,path,icon?}[]}`); `BoardLayout({board,panel,above?,below?})`, `Panel({title,back?,tabs?,footer?,children})`, `migrateSettings(s: Partial<Settings>): Partial<Settings>`, `Settings.uiVersion: number`.
- [ ] Test: `migrateSettings({boardTheme:'walnut'})` gives `green`, `uiVersion 2`; `migrateSettings({boardTheme:'walnut',uiVersion:2})` stays `walnut`. Test: NAV contains a path for every feature route in the spec table.
- [ ] Implement. Palette: page `#302e2b`, panel `#262522`, menu `#21201d`, green `#81b64c`, board `#ebecd0`/`#739552`; Nunito type; coordinates inside the squares.
- [ ] `npm test`, `npm run build`, screenshots at 1280 and 390 wide. Commit.

### Task 2: Puzzle library and Puzzles section
**Files:** Create `scripts/build-puzzle-library.mjs`, `public/puzzles/*.json`, `src/training/library.ts`, `src/training/puzzlePath.ts`; Modify `src/pages/Puzzles.tsx`, `src/services/data.ts`; Test `tests/library.test.ts`
**Interfaces:** Produces `loadBand(rating:number):Promise<Exercise[]>`, `loadNear(rating:number,width?:number):Promise<Exercise[]>`, `loadOpeningPuzzles(tag:string):Promise<Exercise[]>`, `decodePuzzle(row:Row,band:number):Exercise`, `rememberPuzzle(e:Exercise):Promise<void>`, `pathLevel(solved:number):{level:number,name:string,into:number,need:number}`, `chooseNext(pool,o:{rating,seen,weak,rand}):Exercise|null`.
- [ ] Tests: a decoded row has the position after the opponent's move, `prevFen`+`lastMove` that lead to it, and a fully legal solution; a sample from every shipped band is legal; `chooseNext` favours weak themes about 40% of the time and never repeats a seen id; `loadNear` falls back to the bundled bank when fetch rejects; a remembered puzzle appears in `loadAll().exercises` and not in `ownExercises`.
- [ ] Build the library from the CC0 Lichess file: popularity >= 90, plays >= 1000, rating deviation <= 90, balanced across rating bands 400 to 2800 and themes, 30,000+ puzzles.
- [ ] Rebuild Puzzles: path, Rush, Daily, Custom, Pressure, mistakes, Woodpecker. Tests, screenshots, commit.

### Task 3: Videos
**Files:** Create `src/data/videos.ts`, `src/ui/Video.tsx`, `src/pages/Watch.tsx`, `scripts/check-videos.mjs`; Test `tests/videos.test.ts`
**Interfaces:** Produces `VIDEOS: Video[]` (`{id,title,channel,minutes,topics:string[],level}`), `videosFor(topic:string):Video[]`, topics `lesson:<id>`, `opening:<courseId>`, `endgame:<kind>`, `tactic:<theme>`; `VideoCard({v})`.
- [ ] Tests: ids are 11 characters and unique; every opening course and every lesson has a video; every topic names something that exists.
- [ ] Curate from YouTube; `check-videos.mjs` confirms each through oEmbed. Player component, Watch page, screenshots, commit.

### Task 4: Lessons, courses and your path
**Files:** Create `src/data/courses.ts`, `src/training/path.ts`, `src/ui/PuzzleSet.tsx`; Modify `src/pages/Principles.tsx` (split into `src/pages/Learn.tsx`, `src/pages/Lesson.tsx`); Test `tests/path.test.ts`
**Interfaces:** Consumes `loadNear`, `videosFor`. Produces `LESSON_COURSES: LessonCourse[]` (`{id,title,level,blurb,lessons:LessonRef[]}`), `buildPath(i:{done:LessonProgress,weaknesses:string[],rating:number}):PathStep[]` (`{lesson,why?,state:'done'|'next'|'open'}`).
- [ ] Tests: every existing lesson is in exactly one course; with no games the path starts at the player's level; adding weakness `rook_endgames` moves a rook lesson to `next` with a reason; finishing a lesson moves `next` on; challenge themes exist in the library.
- [ ] Implement lesson flow: video, coached explanation, then a set of challenges at your rating. Tests, screenshots, commit.

### Task 5: Openings
**Files:** Split `src/pages/Openings.tsx` into `src/pages/openings/{Home,Course,Practice,Learn,Lines,Hole,shared}.tsx`; Test `tests/openings.test.ts`
**Interfaces:** Consumes `videosFor`, `loadOpeningPuzzles`. Produces `resultsFor(courseId, data):{games,w,d,l,score}|null`.
- [ ] Tests: `resultsFor` counts wins, draws and losses by the player's colour; every course has an opening tag that yields puzzles, or none is offered.
- [ ] Library list with results and mini boards; one page per opening with Learn / Explorer / Video / Your games / Puzzles tabs. Screenshots, commit.

### Task 6: Home and Game Review
**Files:** Modify `src/pages/Today.tsx`, `src/pages/GameReview.tsx`, `src/pages/Games.tsx`; Create `src/analysis/history.ts`; Test `tests/history.test.ts`
**Interfaces:** Produces `sameMistakeBefore(games:GameRecord[], g:GameRecord, m:MoveAnalysis):{count:number,key:string,recent:{gameId,ply,opponent,date}[]}|null`.
- [ ] Tests: counts only the player's own serious mistakes with the same cause in earlier games; null when there are none or the cause is uncertain.
- [ ] Rebuild Home and the review summary and coach panel; link the earlier mistakes, lesson and puzzles. Screenshots, commit.

### Task 7: Play, Train, Stats, tools
**Files:** Modify `src/pages/{Play,Train,Training,Progress,Stats,Analysis,Coach,Settings,Exam,Film,Transfer}.tsx`, `src/ui/{Solver,MoveList,EvalBar,AnalysisBoard}.tsx`, `src/ui/drills/*`
- [ ] Bot picker with the board on the left and bots in the panel; Train menu; the rest on the new layout with all features intact. Screenshots of every route, no console errors, commit.

### Task 8: Whole-app check
- [ ] Browser run over every route at desktop and phone width: no errors, no sideways scroll. Play a game, solve a puzzle, finish a lesson, practise a line, review a game.
- [ ] README updated; all tests and the build pass; push.
