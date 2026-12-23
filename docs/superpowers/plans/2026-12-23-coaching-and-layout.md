# Short coaching and side-by-side screens: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Chess.com-style short coaching, "good, but there's better" retries, and reviews beside the board.
**Architecture:** two pure modules (`coach/brief.ts`, `coach/better.ts`) feed every screen; one `coach` slot in `BoardLayout`.
**Tech Stack:** React 19, Tailwind 4, chess.js 1.4.0, Stockfish WASM, Vitest.
**Spec:** docs/superpowers/specs/2026-12-23-coaching-and-layout-design.md

## Global Constraints
Comment = headline + body, 22 words at most. No raw evaluations or engine jargon in a comment. The better move is not
named before it is found or shown. No dashes as punctuation in new copy. Nothing removed.

## Review Focus
- Mate already on the board for either side: no "good, but better" for a second mate.
- A move better than the stored best (shallow old analysis): counts as best.
- Leaving a screen while the engine checks: no late update.
- Promotion to a different piece on the same squares: not treated as the same move.
- Opponent's moves in a review: "they", never "you".

## Task 1: `coach/brief.ts`  (tests/brief.test.ts)
- [ ] `phrase(motif): string` clause that follows "This"/"They can": e.g. fork → "forks the king and the rook on a8".
- [ ] `ideaShort(fen, uci, mine): string` one sentence, 14 words at most.
- [ ] `briefMove(m, user): Comment` replaces `commentFor`; every move of the sample games is within 22 words, with none of the broken phrases.
- [ ] `gameSummary` in two short sentences.
## Task 2: `coach/better.ts`  (tests/better.test.ts)
- [ ] `judge(best, mine): 'best' | 'good' | 'bad'`
- [ ] `whyBetter(fen, best, mine): { kind: 'mate'|'order'|'trade'|'reply'|'other'; tease: string; full: string }`
- [ ] `judgeTry(engine, fen, bestUci, uci): Promise<{ verdict, tease, full, mine, best }>`
## Task 3: layout  (`BoardLayout coach`, `Panel`, CSS at 700px, `More`)
## Task 4: Game review on the new layout, retry loop, trimmed summary
## Task 5: puzzles, exercises, lessons, openings: loop, short text, coach slot
## Task 6: bot games, drills, analysis, WhyBetter, IdeaLab, hints: short text, coach slot
## Task 7: lesson texts rewritten short, long version behind More; guard test on length
## Task 8: every screen at 1366x650, 1093x520, 1000x700, 820x1100, 390x760; flows; offline; full tests; build; README; review; push
