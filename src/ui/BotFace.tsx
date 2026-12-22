// The bots' faces: one robot per strength (colour and headgear), and a look per playing style.
const TONE: Record<string, [string, string]> = {
  l1: ['#f7c631', '#c99a12'], l2: ['#ffa459', '#c96f27'], l3: ['#81b64c', '#5d9948'], l4: ['#26c2a3', '#178a74'], l5: ['#5b9bd5', '#3f78ad'],
  l6: ['#7d8ff0', '#5262bd'], l7: ['#b58bd9', '#855bab'], l8: ['#f06a8a', '#b93d5c'], l9: ['#d9d7d3', '#97948f'],
};
export function BotFace({ level, style = 'balanced', size = 48, nemesis }: { level: string; style?: string; size?: number; nemesis?: boolean }) {
  const [c, d] = nemesis ? ['#fa412d', '#b3271a'] : TONE[level] ?? TONE.l4;
  const n = Number(level.slice(1)) || 4;
  const angry = nemesis || style === 'aggressive', K = '#262421', W = '#f1f0ee';
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0" aria-hidden>
      <rect width="48" height="48" rx="6" fill="#4b4847" />
      {nemesis ? <path d="M10 18L6 6l10 7h16l10-7-4 12z" fill={d} />
        : n >= 9 ? <path d="M12 14l-1-9 7 4 6-6 6 6 7-4-1 9z" fill="#f7c631" />
          : n >= 7 ? <path d="M11 14c0-7 6-10 13-10s13 3 13 10z" fill={d} />
            : <><path d="M23 5h2v8h-2z" fill="#b9b7b4" /><circle cx="24" cy="5.5" r="2.8" fill={n >= 4 ? W : '#fa412d'} /></>}
      <rect x="4.5" y="21" width="5" height="10" rx="2" fill={d} /><rect x="38.5" y="21" width="5" height="10" rx="2" fill={d} />
      <rect x="8" y="12" width="32" height="26" rx="7" fill={c} />
      <path d="M8 31h32a7 7 0 01-7 7H15a7 7 0 01-7-7z" fill={d} opacity=".55" />
      <path d="M14 48v-4a5 5 0 015-5h10a5 5 0 015 5v4z" fill={d} />
      {style === 'tactical' && !nemesis ? <><rect x="11" y="18" width="26" height="8" rx="4" fill={K} /><circle cx="19" cy="22" r="2" fill="#f7c631" /><circle cx="29" cy="22" r="2" fill="#f7c631" /></>
        : <><circle cx="17.5" cy="22" r="4.2" fill={W} /><circle cx="30.5" cy="22" r="4.2" fill={W} /><circle cx={style === 'endgame' ? 17.5 : 18.3} cy={style === 'positional' ? 20.6 : 22.4} r="2" fill={K} /><circle cx={style === 'endgame' ? 30.5 : 29.7} cy={style === 'positional' ? 20.6 : 22.4} r="2" fill={K} /></>}
      {angry && <path d="M12.5 16l9 3.500M35.5 16l-9 3.5" stroke={K} strokeWidth="2.2" strokeLinecap="round" />}
      {style === 'defensive' && !nemesis && <path d="M12.5 18.200h10M25.5 18.200h10" stroke={d} strokeWidth="3.4" />}
      {style === 'endgame' && !nemesis && <path d="M13 22a4.5 4.5 0 009 0 4.5 4.5 0 00-9 0zM26 22a4.5 4.5 0 009 0 4.5 4.5 0 00-9 0zM22 22h4" fill="none" stroke={K} strokeWidth="1.4" />}
      <path d={angry ? 'M18 34q6-4 12 0' : style === 'balanced' ? 'M17 31.500q7 4.5 14 0' : 'M19 32.500h10'} fill="none" stroke={K} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
