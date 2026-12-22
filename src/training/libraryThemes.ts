// How the tags of the Lichess puzzle database (CC0) map to ChessMind themes,
// and which openings in the database belong to which opening course. Used by
// scripts/build-puzzle-library.ts and by the app.

/** Lichess tag -> ChessMind theme, most specific first: the first match names the puzzle. */
export const TAG_THEME: [string, string][] = [
  ['smotheredMate', 'smothered'], ['backRankMate', 'back_rank'], ['mateIn1', 'mate_in_1'], ['mateIn2', 'mate_in_2'], ['mateIn3', 'mate_in_3'],
  ['mateIn4', 'mate_long'], ['mateIn5', 'mate_long'],
  ['doubleCheck', 'double_check'], ['zugzwang', 'zugzwang'], ['trappedPiece', 'trapped'], ['interference', 'interference'], ['clearance', 'clearance'],
  ['xRayAttack', 'xray'], ['intermezzo', 'intermezzo'], ['capturingDefender', 'remove_defender'], ['deflection', 'deflection'], ['attraction', 'attraction'],
  ['skewer', 'skewer'], ['discoveredCheck', 'discovered'], ['discoveredAttack', 'discovered'], ['fork', 'fork'], ['pin', 'pin'],
  ['promotion', 'promotion'], ['hangingPiece', 'capture_hanging'], ['quietMove', 'quiet'], ['defensiveMove', 'defense'],
  ['pawnEndgame', 'eg_pawn'], ['rookEndgame', 'eg_rook'], ['bishopEndgame', 'eg_minor'], ['knightEndgame', 'eg_minor'], ['queenEndgame', 'eg_queen'], ['queenRookEndgame', 'eg_queen'],
  ['advancedPawn', 'promotion'], ['sacrifice', 'sacrifice'], ['kingsideAttack', 'king_attack'], ['exposedKing', 'king_attack'], ['attackingF2F7', 'king_attack'], ['queensideAttack', 'king_attack'],
];
export function themeOfTags(tags: string[]): string {
  const s = new Set(tags);
  return TAG_THEME.find(([t]) => s.has(t))?.[1] ?? 'advantage';
}
/** Every ChessMind theme a puzzle trains (a fork that ends in mate trains both). */
export function themesOfTags(tags: string[]): string[] {
  const s = new Set(tags);
  const out = [...new Set(TAG_THEME.filter(([t]) => s.has(t)).map(([, th]) => th))];
  return out.length ? out : ['advantage'];
}

/** One letter per kept tag, so the files stay small. */
export const TAG_CODE: Record<string, string> = Object.fromEntries(
  [...new Set(TAG_THEME.map(([t]) => t)), 'opening', 'middlegame', 'endgame'].map((t, i) => [t, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]]));
export const CODE_TAG: Record<string, string> = Object.fromEntries(Object.entries(TAG_CODE).map(([t, c]) => [c, t]));

/** Opening course -> openings in the puzzle database. */
export const COURSE_TAGS: Record<string, string[]> = {
  italian: ['Italian_Game'], london: ['Queens_Pawn_Game_London_System', 'London_System', 'Queens_Pawn_Game_Accelerated_London_System', 'Indian_Defense_London_System'], caro: ['Caro-Kann_Defense'],
  'e5-black': ['Bishops_Opening', 'Center_Game', 'Danish_Gambit', 'Four_Knights_Game', 'Kings_Pawn_Game'], qgd: ['Queens_Gambit_Declined'], qg: ['Queens_Gambit_Declined', 'Queens_Gambit_Accepted'],
  ruy: ['Ruy_Lopez'], scotch: ['Scotch_Game'], 'anti-sicilian': ['Sicilian_Defense_Alapin_Variation'], french: ['French_Defense'], scandi: ['Scandinavian_Defense'],
  'acc-dragon': ['Sicilian_Defense_Accelerated_Dragon', 'Sicilian_Defense_Hyperaccelerated_Dragon'], kid: ['Kings_Indian_Defense'], slav: ['Slav_Defense', 'Semi-Slav_Defense'], vienna: ['Vienna_Game'], english: ['English_Opening'],
  catalan: ['Catalan_Opening'], 'kings-gambit': ['Kings_Gambit_Accepted', 'Kings_Gambit_Declined', 'Kings_Gambit'], najdorf: ['Sicilian_Defense_Najdorf_Variation'], nimzo: ['Nimzo-Indian_Defense'], grunfeld: ['Grunfeld_Defense'],
  petroff: ['Russian_Game', 'Petrovs_Defense'], pirc: ['Pirc_Defense', 'Modern_Defense'], dutch: ['Dutch_Defense'], dragon: ['Sicilian_Defense_Dragon_Variation'], sveshnikov: ['Sicilian_Defense_Lasker-Pelikan_Variation'],
  'smith-morra': ['Sicilian_Defense_Smith-Morra_Gambit'], evans: ['Italian_Game_Evans_Gambit'], trompowsky: ['Trompowsky_Attack'], reti: ['Reti_Opening', 'Zukertort_Opening'], alekhine: ['Alekhine_Defense'],
  benoni: ['Benoni_Defense'], benko: ['Benko_Gambit'], 'queens-indian': ['Queens_Indian_Defense'],
};
export const BAND_MIN = 400, BAND_MAX = 2700, BAND_STEP = 100;
