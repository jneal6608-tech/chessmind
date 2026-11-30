// Text where chess terms AND moves are tappable: tap a term for a short
// definition, tap a move (Nxf7+, O-O, 12.e5) to read it in plain words. You
// learn the chess language just by reading the coach.
import { useMemo, useState, Fragment } from 'react';
import { GLOSSARY } from '../data/glossary';
import { sanToWords } from '../chess/language';

const TERMS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TERM = `\\b(?:${TERMS.map(esc).join('|')})(?:s|es|ed)?\\b`;
// Moves: piece moves, pawn captures, castling, promotions; plain pawn moves only after a move number ("12.e5", "3...d5").
const MOVE = `(?:(?<![A-Za-z0-9])\\d+\\.(?:\\.\\.)?\\s?)?(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[a-h]x[a-h][1-8](?:=[QRBN])?[+#]?|O-O(?:-O)?[+#]?)(?![a-z0-9])|(?<![A-Za-z0-9])\\d+\\.(?:\\.\\.)?\\s?[a-h][1-8](?:=[QRBN])?[+#]?(?![a-z0-9])`;
const RE = new RegExp(`(${MOVE})|(${TERM})`, 'gi');
const lookup = (w: string) => TERMS.find((t) => t.toLowerCase() === w.toLowerCase().replace(/(es|s|ed)$/, '')) ?? TERMS.find((t) => t.toLowerCase() === w.toLowerCase());

type Part = string | { word: string; term?: string; move?: string };
export function Explained({ text, className = '' }: { text: string; className?: string }) {
  const [open, setOpen] = useState<{ key: string; body: string; title: string } | null>(null);
  const parts = useMemo(() => {
    const out: Part[] = [];
    let last = 0;
    for (const m of text.matchAll(new RegExp(RE.source, 'gi'))) {
      const idx = m.index ?? 0;
      if (m[1]) {
        // Moves are case-sensitive: re-check without the /i flag.
        if (!new RegExp(`^(?:${MOVE})$`).test(m[1])) continue;
        out.push(text.slice(last, idx)); out.push({ word: m[1], move: m[1].replace(/^\d+\.(\.\.)?\s?/, '') });
      } else {
        const term = lookup(m[2]);
        if (!term) continue;
        out.push(text.slice(last, idx)); out.push({ word: m[2], term });
      }
      last = idx + m[0].length;
    }
    out.push(text.slice(last));
    return out;
  }, [text]);
  return (
    <span className={className}>
      {parts.map((p, i) => typeof p === 'string' ? <Fragment key={i}>{p}</Fragment> : (
        <button key={i} type="button" onClick={(e) => {
          e.stopPropagation();
          const key = p.term ?? p.move!;
          setOpen(open?.key === key ? null : p.term ? { key, title: p.term, body: GLOSSARY[p.term] } : { key, title: p.move!, body: sanToWords(p.move!).replace(/^./, (c) => c.toUpperCase()) + '.' });
        }}
          className={p.move ? 'font-mono font-semibold text-ink-100 decoration-brass-400/50 underline decoration-dotted underline-offset-2 hover:text-brass-300' : 'underline decoration-dotted decoration-brass-400/70 underline-offset-2 hover:text-brass-300 cursor-help'}
          title={p.move ? sanToWords(p.move) : 'What does this mean?'}>{p.word}</button>
      ))}
      {open && (
        <span className="mt-1.5 block rounded-lg bg-ink-800 px-3 py-2 text-xs leading-relaxed text-ink-200 ring-1 ring-brass-600/40" onClick={() => setOpen(null)}>
          <b className="text-brass-300 capitalize">{open.title}:</b> {open.body}
        </span>
      )}
    </span>
  );
}
