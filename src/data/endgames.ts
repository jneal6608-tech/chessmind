// Theoretical endgames every improving player needs. Each FEN's verdict is
// checked by Stockfish in tests/data.test.ts. You play the side to move.
export interface TheoryEndgame {
  id: string;
  title: string;
  theme: string;
  goal: 'win' | 'draw';
  fen: string;
  rating: number;
  idea: string;
  steps: string[];
}
export const THEORY_ENDGAMES: TheoryEndgame[] = [
  {
    id: 'kq-k', title: 'Queen mate', theme: 'eg_mate', goal: 'win', rating: 800,
    fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1',
    idea: 'Shrink the king\'s box with your queen, a knight\'s move away. Then bring your king to help.',
    steps: ['Put the queen a knight\'s jump from the enemy king to cut it off.', 'Follow the king as it moves, keeping the box shrinking.', 'When it is on the edge, stop and walk your king over. Watch out for stalemate!'],
  },
  {
    id: 'kr-k', title: 'Rook mate', theme: 'eg_mate', goal: 'win', rating: 1000,
    fen: '8/8/4k3/8/8/8/8/R3K3 w - - 0 1',
    idea: 'Cut the king off with your rook. Bring your king opposite, then check it back one line at a time.',
    steps: ['Cut the king off with the rook.', 'Bring your king toward the enemy king.', 'When the kings face each other, check with the rook to push the king back a line.', 'Make a waiting rook move when you need to hand over the move.'],
  },
  {
    id: 'two-rooks', title: 'Two-rook ladder', theme: 'eg_mate', goal: 'win', rating: 700,
    fen: '8/8/8/3k4/8/8/8/R3K2R w - - 0 1',
    idea: 'The rooks take turns: one cuts off a rank, the other checks. Your king isn\'t needed.',
    steps: ['Cut off a rank with one rook.', 'Check with the other rook on the next rank.', 'If the king attacks a rook, move it far away along the same rank.'],
  },
  {
    id: 'kp-6th', title: 'King on the sixth', theme: 'eg_pawn', goal: 'win', rating: 900,
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    idea: 'With your king on the sixth rank in front of the pawn, you always win. Don\'t push too early.',
    steps: ['Keep the king in front of the pawn.', 'Take the opposition or step to the side to push the enemy king away.', 'Push the pawn only when your king controls the squares in front of it.'],
  },
  {
    id: 'kp-opposition-win', title: 'Winning with the opposition', theme: 'eg_opposition', goal: 'win', rating: 1300,
    fen: '8/8/3k4/8/3K4/8/3P4/8 w - - 0 1',
    idea: 'The kings face each other and it is your move. A waiting pawn move hands the turn back to them.',
    steps: ['Walk the king forward in front of the pawn.', 'When the kings face each other and it is your move, a pawn move hands the move to your opponent.', 'Reach the sixth rank in front of the pawn: then it is a known win.'],
  },
  {
    id: 'kp-defend', title: 'Holding the pawn ending', theme: 'eg_opposition', goal: 'draw', rating: 1200,
    fen: '8/4k3/8/4PK2/8/8/8/8 b - - 0 1',
    idea: 'Stay right in front of their king with one square between when it is their turn. That draws.',
    steps: ['Stay in front of the pawn.', 'Answer each king move by taking the opposition.', 'If you are pushed to the back rank, go straight back, not to the side.'],
  },
  {
    id: 'square-rule', title: 'Rule of the square', theme: 'eg_pawn', goal: 'win', rating: 900,
    fen: '8/8/8/8/k7/8/6P1/7K w - - 0 1',
    idea: 'Draw a square from the pawn to the last rank. If their king can\'t step in, the pawn queens.',
    steps: ['Push the pawn (two squares on its first move).', 'Do not waste time with the king.'],
  },
  {
    id: 'outside-passer', title: 'The outside passed pawn', theme: 'eg_pawn', goal: 'win', rating: 1400,
    fen: '8/5kpp/8/8/8/8/P4PPP/6K1 w - - 0 1',
    idea: 'A far-away passed pawn is a decoy. Their king must stop it, and yours eats the other pawns.',
    steps: ['Activate your king first.', 'Advance the outside pawn to drag the enemy king away.', 'Your king then wins the pawns on the other side.'],
  },
  {
    id: 'lucena', title: 'Lucena position', theme: 'eg_rook', goal: 'win', rating: 1700,
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    idea: 'Build a bridge: drive their king away, put the rook on the fourth rank, then block the checks.',
    steps: ['Check the enemy king one more file away (Rd1+).', 'Bring the rook to the fourth rank (Rd4).', 'Walk the king out; when checks come, interpose the rook.'],
  },
  {
    id: 'philidor', title: 'Philidor defence', theme: 'eg_rook', goal: 'draw', rating: 1600,
    fen: '4k3/8/r7/4PK2/8/8/8/1R6 b - - 0 1',
    idea: 'Keep your rook on your third rank until the pawn advances. Then go behind and give checks.',
    steps: ['Keep the rook on the sixth rank so the white king cannot come forward.', 'When the pawn moves to e6, the king loses its shelter: swing the rook down and check from behind.', 'Keep your king in front of the pawn.'],
  },
  {
    id: 'rook-behind', title: 'Rook behind the passed pawn', theme: 'eg_rook', goal: 'win', rating: 1500,
    fen: 'r7/6k1/8/P7/8/2K5/8/R7 w - - 0 1',
    idea: 'Rooks belong behind passed pawns. Your rook gets stronger with every step, and theirs is stuck in front.',
    steps: ['Push the pawn: every step makes your rook longer and their rook more passive.', 'Bring your king to the pawn (b5-b6) so it can shelter from checks.', 'When their rook has to leave the a-file, the pawn promotes.'],
  },
  {
    id: 'wrong-bishop', title: 'Wrong-coloured bishop', theme: 'eg_draw', goal: 'draw', rating: 1300,
    fen: '7k/8/6KP/8/8/8/8/3B4 b - - 0 1',
    idea: 'If your bishop can\'t guard the corner where the pawn queens, a king in that corner draws.',
    steps: ['Stay in the corner (h8/g8).', 'Just shuffle between the two corner squares.', 'Beware: a stalemate is fine for you, so you have no worries.'],
  },
  {
    id: 'reti', title: 'Réti\'s miracle draw', theme: 'eg_draw', goal: 'draw', rating: 1600,
    fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
    idea: 'Walk diagonally. Your king chases their pawn and helps your own at the same time.',
    steps: ['Walk the king diagonally (Kg7, Kf6, Ke5): diagonal steps cover two jobs at once.', 'If Black chases your c-pawn, your king supports it.', 'If Black pushes the h-pawn, your king catches it.'],
  },
  {
    id: 'q-vs-pawn', title: 'Queen vs. central pawn', theme: 'eg_queen', goal: 'win', rating: 1600,
    fen: '8/8/8/8/8/K7/4pk2/7Q w - - 0 1',
    idea: 'Check until their king steps in front of its own pawn. Each time, bring your king one step closer.',
    steps: ['Give checks or pin the pawn so the king must step onto the promotion square.', 'Use the free tempo to bring your king closer.', 'Repeat until your king helps win the pawn.'],
  },
];

/** Classic endgame tactics (find the moves). Verified by Stockfish in tests/data.test.ts. */
export interface EndgameStudy { id: string; title: string; fen: string; solution: string[]; rating: number; prompt: string; idea: string }
export const ENDGAME_STUDIES: EndgameStudy[] = [
  {
    id: 'breakthrough', title: 'Pawn breakthrough', rating: 1300, fen: '7k/ppp5/8/PPP5/8/8/8/7K w - - 0 1',
    solution: ['b5b6', 'a7b6', 'c5c6', 'b7c6', 'a5a6'],
    prompt: 'Three pawns against three, and Black\'s king is far away. Make a queen.',
    idea: 'Sacrifice the middle pawn (b6!). Whichever way Black takes, the other pawn sacrifice opens a path, and one of your pawns runs to the queening square before Black\'s king can get there.',
  },
  {
    id: 'knight-promotion', title: 'Promote to a knight', rating: 1400, fen: '8/2P1k3/3q4/8/8/8/6P1/6K1 w - - 0 1',
    solution: ['c7c8n', 'e7d7', 'c8d6'],
    prompt: 'Promoting to a queen only draws. Find the winning promotion.',
    idea: 'A new knight on c8 gives check AND attacks the queen on d6 (a fork). After winning the queen, your king and g-pawn beat the lone king.',
  },
  {
    id: 'saavedra', title: 'The Saavedra position', rating: 1900, fen: '8/8/1KP5/3r4/8/8/8/k7 w - - 0 1',
    solution: ['c6c7', 'd5d6', 'b6b5', 'd6d5', 'b5b4', 'd5d4', 'b4b3', 'd4d3', 'b3c2', 'd3d4', 'c7c8r', 'd4a4', 'c2b3'],
    prompt: 'The most famous endgame trick in history. White to move and win.',
    idea: 'Walk the king toward the rook to escape the checks. When Black sets a stalemate trap (if you make a queen, ...Rc4+ and taking the rook is stalemate), promote to a ROOK instead: now you threaten mate on a1 and the rook on a4 as well.',
  },
];
