// What every exercise theme teaches: the pattern, how to spot it, the questions
// to ask at the board, and the classic mistake. Shown by the coach before and
// after each exercise, so the exercise trains a habit, not just a move.
import type { CoachLevel } from '../coach/explain';

export interface ThemeGuide {
  /** One line: what this pattern is. */
  what: string;
  /** The checklist to run at the board. */
  ask: string[];
  /** The tell-tale signs in a position. */
  spot: string;
  /** The usual way people get it wrong. */
  trap: string;
  /** Extra depth for stronger players. */
  deeper?: string;
}

export const THEME_GUIDE: Record<string, ThemeGuide> = {
  defense: {
    what: 'Your opponent has a threat. Before your own plans, you must see it and find the move that handles it.',
    spot: 'Look at the piece they moved last: what does it attack now, and what line did it open behind it?',
    ask: ['If I passed, what would they play? Checks, captures, attacks on loose pieces.', 'Which of my pieces are attacked more times than they are defended?', 'Can I defend AND improve at once: move the piece to a better square, or counter-attack something bigger?'],
    trap: 'Seeing only one threat and fixing it, while the second threat (often a check or a back-rank idea) is still there.',
    deeper: 'Rank the defences: counter-threat first (gains time), then moving the target to an active square, then guarding, then blocking. Passive guards usually lose slowly.',
  },
  mating_threat: {
    what: 'They threaten checkmate. Nothing else on the board matters until that is stopped.',
    spot: 'Heavy pieces (queen, rooks) pointing at your king, a back rank with no escape square, or pieces near your king that you can\'t chase away.',
    ask: ['Which checks do they have, and where could my king go?', 'Can I give my king an escape square (luft), block the line, or trade the attacking piece?', 'Is there a check of my own that changes everything?'],
    trap: 'Grabbing material or starting your own attack "because it is faster" when their mate comes first.',
    deeper: 'Count tempi: an attack that is one move slower than theirs is worth nothing. A defence that also trades an attacker is usually best.',
  },
  capture_hanging: {
    what: 'Something of theirs is not defended (or defended too few times). Take it.',
    spot: 'After every opponent move, scan their pieces: which ones have no defender?',
    ask: ['What did their last move stop defending?', 'Is the piece really free, or is it a trap (a check or a fork after I take)?', 'After I take, is my capturing piece safe?'],
    trap: 'Taking with the wrong piece and walking into a fork, or missing that the "free" piece was bait for a back-rank mate.',
  },
  winning_capture: {
    what: 'A capture that wins material even after they take back: you are trading something small for something big, or the defenders run out.',
    spot: 'Count attackers and defenders on the square. If you attack it more times than they defend it, the last capture is yours.',
    ask: ['How many times do I attack it? How many times do they defend it?', 'Who captures first with the cheapest piece?', 'When the dust settles, who is up?'],
    trap: 'Starting the exchange with your most valuable piece: take with the least valuable attacker first.',
    deeper: 'Static exchange evaluation: list captures from cheapest to dearest on both sides and stop the moment continuing loses.',
  },
  fork: {
    what: 'One piece attacks two targets at once. They can save only one.',
    spot: 'Two of their pieces (or king + piece) that a knight, pawn or queen can hit from the same square. Loose pieces and the king are the best targets.',
    ask: ['Which of their pieces are undefended?', 'Is there a square that attacks two of them, especially with check?', 'Can I force a piece onto a forkable square first (a check or a capture)?'],
    trap: 'Forking two defended pieces: if both are protected, the fork wins nothing.',
  },
  pin: {
    what: 'A piece cannot move (or should not) because a more valuable piece stands behind it on the same line.',
    spot: 'Their king or queen on the same line as one of their pieces, with your bishop, rook or queen able to reach that line.',
    ask: ['What stands in front of their king or queen?', 'Can I attack the pinned piece again, with a pawn ideally?', 'Is the pin absolute (king behind: the piece may not move) or relative (it can move but loses material)?'],
    trap: 'Pinning and then not adding pressure: a pin is only as good as the extra attackers you bring.',
  },
  skewer: {
    what: 'The reverse of a pin: attack a big piece, it moves, and you take the piece behind it.',
    spot: 'King or queen in front of another piece on a line, usually after a check drives the king onto that line.',
    ask: ['Which checks put their king in line with something loose?', 'Is the piece behind defended?'],
    trap: 'Skewering a defended rook with your queen: the trade may favour them.',
  },
  discovered: {
    what: 'Moving one piece unmasks an attack by the piece behind it. The moving piece can make a second threat.',
    spot: 'Your piece standing between your rook, bishop or queen and one of their pieces or their king.',
    ask: ['What does my long-range piece hit if the blocker moves?', 'Where can the blocker go with its own threat (or check)?'],
    trap: 'Moving the blocker to a square where it simply gets taken with check.',
    deeper: 'Discovered check is the strongest version: the moving piece can go anywhere, even take a defended piece, because they must answer the check first.',
  },
  back_rank: {
    what: 'The king is stuck behind its own pawns on the back rank. A rook or queen landing there mates.',
    spot: 'A castled king, three pawns unmoved in front, and the back rank guarded by only one piece.',
    ask: ['Is their back rank guarded? By how many pieces?', 'Can I deflect or trade the last defender?'],
    trap: 'Forgetting your own back rank while attacking theirs. Make luft (h3/h6) when the rooks come out.',
  },
  mate_in_1: { what: 'Checkmate in one move.', spot: 'A king with few free squares.', ask: ['List every check.', 'For each, can the king escape, block or capture?'], trap: 'Giving a check that lets the king walk out.' },
  mate_in_2: { what: 'A forced checkmate in two moves.', spot: 'An exposed king and your pieces close by.', ask: ['Look at checks first, then captures, then quiet moves that threaten mate.', 'After each of their replies, is there a mate?'], trap: 'Stopping your calculation after your first move: check every reply.', deeper: 'Sometimes the key is a quiet move that takes away the last flight square: if no check works, look for that.' },
  mate_in_3: { what: 'A forced checkmate in three moves: a short calculation exercise.', spot: 'Several checks available near their king.', ask: ['Which check leaves the king the fewest squares?', 'Write the sequence in your head before moving.'], trap: 'Playing the first check that looks nice instead of the forcing one.' },
  advantage: {
    what: 'You have a chance to win something decisive. Find the move that keeps it.',
    spot: 'Their pieces are loose or their king is exposed, and your pieces are active.',
    ask: ['Checks, captures, threats: list them all, for both sides.', 'Which move forces matters (they must respond)?', 'What is their best defence to my idea?'],
    trap: 'Playing the natural move instead of the forcing one: chances disappear if you give them a free move.',
  },
  promotion: { what: 'Push a pawn through to make a new queen.', spot: 'A passed pawn close to the last rank and pieces that can clear its path.', ask: ['What stops the pawn? Can I remove, deflect or block that piece?'], trap: 'Promoting into a stalemate or a fork.' },
  positional: { what: 'No tactic: find the move that improves your position the most.', spot: 'Your worst piece, their weakest square, an open file nobody controls.', ask: ['Which of my pieces does least? Where would it be better?', 'What does my opponent want to do, and can I stop it first?'], trap: 'Making a "plan" move that ignores their threat.' },
  opening: { what: 'Find the move that follows opening principles in this position.', spot: 'Undeveloped pieces, an uncastled king, a central square nobody controls.', ask: ['Which piece is not developed yet?', 'Does this move fight for the centre?', 'Am I moving a piece twice without a reason?'], trap: 'Grabbing a pawn and falling behind in development.' },
  eg_pawn: { what: 'King and pawn endings: every tempo counts.', spot: 'Kings racing for key squares in front of the pawns.', ask: ['Who has the opposition?', 'Is my king inside the square of their pawn?'], trap: 'Pushing pawns too early instead of improving the king.' },
  eg_opposition: { what: 'Kings facing each other with one square between: the side NOT to move holds the opposition.', spot: 'Two kings on the same file or rank, pawns close by.', ask: ['If I step forward, can their king face mine?', 'Do I have a spare pawn move to pass the move?'], trap: 'Rushing forward and giving away the opposition.' },
  eg_rook: { what: 'Rook endings: activity is everything.', spot: 'Passed pawns and rooks that are either active or tied down.', ask: ['Is my rook behind the passed pawn?', 'Can my king cut theirs off?'], trap: 'Defending passively with the rook in front of the pawn.' },
  eg_minor: { what: 'Bishop and knight endings.', spot: 'Pawns on both wings favour bishops; blocked positions favour knights.', ask: ['Which colour squares does my bishop control?', 'Where can my king go to support the pawns?'], trap: 'Putting your pawns on the same colour as your bishop.' },
  eg_queen: { what: 'Queen endings: checks everywhere.', spot: 'Exposed kings.', ask: ['Can they give perpetual check? Hide the king first.'], trap: 'Pushing the pawn while your king is exposed to checks.' },
  eg_conversion: { what: 'You are winning: convert it calmly.', spot: 'Extra material.', ask: ['Can I trade pieces?', 'What is their only counterplay? Take it away first.'], trap: 'Rushing and allowing tricks.' },
  eg_draw: { what: 'Defend a worse ending to a draw.', spot: 'Known drawing set-ups (Philidor, wrong bishop, fortress).', ask: ['Which drawing set-up fits?', 'Can I trade into a draw?'], trap: 'Passive defence.' },
  eg_mate: { what: 'Basic checkmates with extra material.', spot: 'A lone king.', ask: ['Am I shrinking its box each move?', 'Does it have a legal move (stalemate check)?'], trap: 'Stalemate.' },
  smothered: { what: 'A knight gives checkmate because the king is boxed in by its own pieces.', spot: 'A king in the corner with its own rook and pawns around it, and your knight and queen close by.', ask: ['Can a knight check the king where nothing can take it?', 'Can I force a piece onto the king\'s last free square, even by giving up my queen?'], trap: 'Winning a rook with a knight check and stopping there, when the queen sacrifice was mate.' },
  mate_long: { what: 'A forced checkmate that takes four moves or more.', spot: 'An exposed king and a chain of checks, each leaving only one or two replies.', ask: ['Which check leaves the fewest replies?', 'After each reply, which squares can the king still reach?', 'Can a quiet move take away the last escape square?'], trap: 'Giving checks that chase the king to safety. Every check should take squares away.' },
  double_check: { what: 'One move gives check with two pieces at once, so the king has to move.', spot: 'Your knight or bishop stands between your rook or queen and their king.', ask: ['If I move this piece with check, does the piece behind it give check too?', 'Where can the king go after both checks?'], trap: 'Playing an ordinary discovered check when the double check was mate.' },
  zugzwang: { what: 'Every move makes their position worse, and they have to move.', spot: 'Endgames with few pieces, where their king or last piece is already on its best square.', ask: ['If it were their move, what would they have to give up?', 'Can I pass the move to them by losing a tempo?'], trap: 'Rushing a pawn forward and letting them off the hook when waiting wins.' },
  trapped: { what: 'A piece of theirs has no safe square left. Attack it and win it.', spot: 'A queen, bishop or knight deep in your half, or a piece hemmed in by its own pawns.', ask: ['Which squares can that piece still reach?', 'Can I take away the last one before I attack it?', 'Can a pawn attack it?'], trap: 'Attacking the piece straight away, so it slips out through the one square you left open.' },
  interference: { what: 'Put a piece between two of theirs so they no longer protect each other.', spot: 'Two of their pieces defend each other, or a key square, from far away.', ask: ['Which line does their defence run along?', 'What happens if I block it, even with a sacrifice?'], trap: 'Looking only at captures. An interference move often lands on an empty square.' },
  clearance: { what: 'Move your own piece out of the way, usually with a threat, so another one can use the square or line.', spot: 'You would have a winning move if one of your own pieces were not standing there.', ask: ['Which of my pieces is in the way?', 'Can it leave with check or a big threat?'], trap: 'Moving the blocker quietly and giving them time to defend.' },
  xray: { what: 'Your piece attacks or defends through another piece on the same line.', spot: 'Rooks, queens or bishops lined up with one of their pieces in between.', ask: ['What happens on this square after every capture?', 'Does my piece behind still count?'], trap: 'Counting only the pieces that attack directly and calling a winning exchange unsafe.' },
  intermezzo: { what: 'Before the move everyone expects, usually a recapture, you play a stronger threat first.', spot: 'You are about to recapture without thinking.', ask: ['Do I have to take back right now?', 'Is there a check or a bigger threat first?'], trap: 'Recapturing automatically.' },
  remove_defender: { what: 'Capture or chase away the piece that guards what you want.', spot: 'One of their pieces does an important job alone.', ask: ['What stops my best move from working?', 'Can I take that defender, even at a price?'], trap: 'Attacking the target again and again and ignoring the piece that guards it.' },
  deflection: { what: 'Force a defender to leave its post.', spot: 'A piece guards a mate square or a loose piece and nothing else does.', ask: ['Which piece holds their position together?', 'Which check or capture forces it to move?'], trap: 'Giving up because the square is defended, without asking whether the defender can be dragged away.' },
  attraction: { what: 'Force their king or a piece onto a bad square, often with a sacrifice.', spot: 'You would have a fork or a mate if the king stood one square over.', ask: ['Where would I like their king to be?', 'Which sacrifice makes it go there?'], trap: 'Rejecting the sacrifice before looking at the position after it is taken.' },
  quiet: { what: 'The winning move is not a check or a capture. It makes a threat they can\'t meet.', spot: 'Your checks run out, but their king or a piece has almost no squares.', ask: ['If I had two moves in a row, what would win?', 'Can I threaten that now, and can they stop it?'], trap: 'Giving every check first and throwing the win away.' },
  sacrifice: { what: 'Give up material now to win more, or to give mate.', spot: 'Their king is short of defenders and several of your pieces are near.', ask: ['What do I get for it: mate, more material back, or a promotion?', 'What if they decline?', 'Is every move after it forced?'], trap: 'Sacrificing on a feeling, without following the line to the end.' },
  king_attack: { what: 'Their king is short of cover. Bring your pieces and break through.', spot: 'Missing or moved pawns in front of the king, and more of your pieces nearby than theirs.', ask: ['Which checks do I have?', 'Which defender matters most?', 'Can another piece join with a threat?'], trap: 'Attacking with one or two pieces while the rest are asleep.' },
  eg_tactic: { what: 'A tactic in the endgame: promotion tricks, deflections, stalemate traps.', spot: 'Passed pawns and few pieces.', ask: ['Which piece stops my pawn? Can I deflect it?'], trap: 'Missing a stalemate defence.' },
};

const NO_LAST: Record<string, string> = {
  'Look at the piece they moved last: what does it attack now, and what line did it open behind it?': 'Go through your pieces one by one: which are attacked, and by what? Then list their checks and captures.',
  'What did their last move stop defending?': 'Which of their pieces has no defender, or fewer defenders than attackers?',
};
/** The guide for a theme; when the opponent's last move isn't known, advice that needs it is swapped out. */
export function guideFor(theme: string, hasLast: boolean): ThemeGuide | undefined {
  const g = THEME_GUIDE[theme];
  if (!g || hasLast) return g;
  return { ...g, spot: NO_LAST[g.spot] ?? g.spot, ask: g.ask.map((a) => NO_LAST[a] ?? a) };
}

/** The coach's intro line before an exercise, tuned to the level. */
export function coachIntro(theme: string, goal: string, level: CoachLevel, hasLast = true): string {
  const g = guideFor(theme, hasLast);
  if (!g) return goal === 'hold' ? 'They have a threat. Find it first, then the move that stops it.' : 'Checks, captures and threats first: for you and for them.';
  if (level === 'beginner') return `Ask yourself: ${g.ask[0]}`;
  if (level === 'intermediate') return `Tip: ${g.spot}`;
  return `${g.spot} ${g.deeper ?? g.ask[g.ask.length - 1]}`;
}
