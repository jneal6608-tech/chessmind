# Short coaching and side-by-side screens

**Why.** The coach talks too much and reads like a machine; reviews make you scroll away from the board. The user wants
coaching and reviews to work the way Chess.com's do, with every feature kept, and wants to understand why one trade or
one move order beats another.

**Goals**
1. A coach comment is a verdict plus one short reason: at most 22 words, plain English, one idea.
2. Board, coach, moves and buttons are on screen together from 700px wide. On a phone the coach sits above the board.
3. A sound move that is not the best is never "wrong": "Good move, but there's a better one. Try again", until the best
   move is found or shown. The reason a trade or an order is better is said in one sentence.
4. Nothing is removed. Longer explanations sit behind **More**.

**Not goals.** Copying Chess.com's code, wording, artwork or logo. A separate app. Changing ratings or analysis.

**Approaches.** (a) Trim the existing sentences: they stay lecture-like. (b) *Picked:* a new small voice module that
every screen uses, with the old long text kept behind More. (c) A language model writes comments: slow, needs a key,
can be wrong.

**Judging a try** (`coach/better.ts`). Both moves are searched at the same depth.
- best: the best move, any checkmate, or no real difference (up to 1 point of win chance, same material, no missed mate).
- good: up to 10 points of win chance lost. Not a failure, not recorded, try again. The better move is not named.
- bad: anything else.

**Why it is better**, first that applies: checkmate; right idea in the wrong order (your move comes later in the best
line); material outcome of both lines; what they answer; one difference in pawns, king, development or activity.

**Where the loop applies.** Retry and Learn from mistakes, puzzles without a clock, exercises, lessons, opening lessons.
Timed puzzles, rush and the exam keep one try: a pause for the engine would be unfair on the clock.

**Layout.** `BoardLayout` takes a `coach`. Wide: header, coach, scrolling middle, buttons. Phone: coach above the board
with a fixed smallest height, so the board does not jump. The current version stays live until the user says merge.
