/** Capitalise and end with a full stop, without touching a leading move like 'd4'. */
export function sentence(t: string) {
  const s = /^[a-h][1-8]/.test(t) ? t : t.replace(/^./, (x) => x.toUpperCase());
  return /[.!?]$/.test(s) ? s : s + '.';
}
