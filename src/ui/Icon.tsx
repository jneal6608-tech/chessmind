// ChessMind's own flat, two-tone icons.
import type { ReactNode } from 'react';

const G = '#81b64c', G2 = '#5d9948', W = '#f1f0ee', S = '#b9b7b4', Y = '#f7c631', O = '#ffa459', R = '#fa412d', B = '#5b9bd5', T = '#26c2a3', P = '#b58bd9', D = '#3a3835', N = '#8b6f4e';
const ICONS = {
  home: <><path d="M4 11v9a1 1 0 001 1h14a1 1 0 001-1v-9l-8-7z" fill={W} /><path d="M1.6 11.4L11.3 3a1 1 0 011.4 0l9.7 8.4-1.7 1.9L12 5.8l-8.7 7.5z" fill={G} /><path d="M10 21v-6h4v6z" fill={N} /></>,
  play: <><path d="M7 21h10v-2.2c0-.5-.3-.8-.8-1L14.6 17l-.9-5.2h1.6V10h-1.5a3.9 3.9 0 10-3.6 0H8.7v1.8h1.6L9.4 17l-1.6.8c-.5.2-.8.5-.8 1z" fill={G} /><path d="M12 3a3.9 3.9 0 00-1.8 7.4h1.3A6 6 0 0112 3zM7 21h10v-1.6H7z" fill={G2} /></>,
  bot: <><rect x="4" y="8" width="16" height="12" rx="3" fill={B} /><rect x="11" y="3" width="2" height="5" fill={S} /><circle cx="12" cy="3.6" r="1.8" fill={Y} /><circle cx="9" cy="13" r="1.8" fill={W} /><circle cx="15" cy="13" r="1.8" fill={W} /><rect x="8.5" y="16.5" width="7" height="1.6" rx=".8" fill={D} /></>,
  nemesis: <><path d="M5 9L3 3l5 3h8l5-3-2 6v6l-4 6H9l-4-6z" fill={R} /><path d="M7 11l4 2-3 1.5zM17 11l-4 2 3 1.5z" fill={W} /><path d="M9 17.5h6l-1 1.7h-4z" fill={D} /></>,
  puzzle: <path d="M9.5 3.6a2.4 2.4 0 014.8 0c0 .6-.2 1-.5 1.4H19a1 1 0 011 1v4.6c-.4-.3-.9-.5-1.5-.5a2.4 2.4 0 000 4.8c.6 0 1.100-.2 1.500-.5V20a1 1 0 01-1 1h-4.700c.3-.4.5-.9.5-1.400a2.400 2.400 0 00-4.800 0c0 .5.2 1 .5 1.400H5a1 1 0 01-1-1v-4.600c.4.3.9.5 1.400.5a2.400 2.400 0 000-4.800c-.5 0-1 .2-1.400.5V6a1 1 0 011-1h5c-.3-.4-.5-.8-.5-1.400z" fill={O} />,
  bolt: <><path d="M14 2L4.500 13.500H11L9.500 22 19.500 10H13z" fill={Y} /><path d="M14 2l-1 8h6.500L9.500 22z" fill={O} opacity=".55" /></>,
  calendar: <><rect x="3" y="4.500" width="18" height="16.500" rx="2.500" fill={W} /><path d="M3 7a2.500 2.500 0 012.500-2.500h13A2.500 2.500 0 0121 7v2.500H3z" fill={R} /><path d="M7 2.500h2v4H7zM15 2.500h2v4h-2z" fill={S} /><rect x="9.500" y="12" width="5" height="5" rx="1" fill={G} /></>,
  sliders: <><path d="M4 6h16v2H4zM4 11h16v2H4zM4 16h16v2H4z" fill={S} /><circle cx="9" cy="7" r="2.800" fill={G} /><circle cx="16" cy="12" r="2.800" fill={Y} /><circle cx="7" cy="17" r="2.800" fill={B} /></>,
  timer: <><circle cx="12" cy="13.500" r="8.500" fill={R} /><circle cx="12" cy="13.500" r="6" fill={W} /><path d="M9.500 1.500h5V4h-5z" fill={S} /><path d="M11.200 9h1.600v5.300l-1.600.6z" fill={D} /></>,
  retry: <><path d="M12 4a8 8 0 107.700 10.200l-2.900-.8A5 5 0 1112 7v3l6-4.500L12 1z" fill={G} /></>,
  brain: <><path d="M11.300 4.500A3.200 3.200 0 005.500 6 3.400 3.400 0 003.300 10a3.600 3.600 0 00.4 5.500 3.400 3.400 0 003.600 4.200 2.700 2.700 0 004-1.200z" fill={P} /><path d="M12.700 4.500A3.200 3.200 0 0118.500 6a3.400 3.400 0 012.200 4 3.600 3.600 0 01-.4 5.500 3.400 3.400 0 01-3.600 4.200 2.700 2.700 0 01-4-1.200z" fill="#d1b1ec" /></>,
  cycle: <><path d="M12 3a9 9 0 018.500 6h-3.200A6 6 0 006.800 9H9.500v3H2V4.500h2.600v2.200A9 9 0 0112 3z" fill={T} /><path d="M12 21a9 9 0 01-8.500-6h3.200a6 6 0 0010.500 0h-2.700v-3H22v7.500h-2.600v-2.200A9 9 0 0112 21z" fill={Y} /></>,
  learn: <><path d="M1.500 9L12 4l10.500 5L12 14z" fill={B} /><path d="M6 12.500V17c0 1.500 3 3 6 3s6-1.500 6-3v-4.500l-6 2.900z" fill="#3f78ad" /><path d="M20.500 10.200h1.500V16h-1.500z" fill={Y} /><circle cx="21.200" cy="16.800" r="1.500" fill={Y} /></>,
  books: <><rect x="3" y="4" width="5" height="17" rx="1" fill={G} /><rect x="9" y="6" width="5" height="15" rx="1" fill={Y} /><rect x="14.800" y="4.600" width="5" height="16.500" rx="1" transform="rotate(-9 17 13)" fill={R} /></>,
  book: <><path d="M12 6c-2-1.700-5-2.300-9-2v14.500c4-.3 7 .3 9 2 2-1.700 5-2.300 9-2V4c-4-.3-7 .3-9 2z" fill={W} /><path d="M12 6c-2-1.700-5-2.300-9-2v14.500c4-.3 7 .3 9 2z" fill={N} /></>,
  tree: <><path d="M5 11h2v2H5zM7 5.500h1.600V19H7zM8.600 5.500H13v1.600H8.600zM8.600 11.200H13v1.600H8.600zM8.600 17.400H13V19H8.600z" fill={S} /><circle cx="4.500" cy="12" r="2.500" fill={G} /><circle cx="16" cy="6" r="3" fill={G} /><circle cx="16" cy="12" r="3" fill={Y} /><circle cx="16" cy="18.300" r="3" fill={R} /></>,
  star: <path d="M12 2l3 6.500 7 .8-5.200 4.800 1.400 7L12 17.600 5.800 21l1.400-7L2 9.300l7-.8z" fill={Y} />,
  king: <><path d="M11 1.500h2v1.700h1.700v2H13V7h-2V5.200H9.300v-2H11z" fill={Y} /><path d="M12 8c3-3 8-1 8 3 0 3-2.500 5-3.500 7h-9C6.500 16 4 14 4 11c0-4 5-6 8-3z" fill={W} /><path d="M6.500 19h11v3h-11z" fill={S} /></>,
  video: <><rect x="2" y="4" width="20" height="16" rx="4" fill={R} /><path d="M10 8.500v7l6-3.500z" fill={W} /></>,
  target: <><circle cx="12" cy="12" r="10" fill={R} /><circle cx="12" cy="12" r="7" fill={W} /><circle cx="12" cy="12" r="4.200" fill={R} /><circle cx="12" cy="12" r="1.500" fill={W} /></>,
  calc: <><rect x="4" y="2" width="16" height="20" rx="2.500" fill={S} /><rect x="6.500" y="4.500" width="11" height="4.500" rx="1" fill={D} /><g fill={G}><rect x="6.500" y="11" width="3" height="3" rx=".7" /><rect x="10.500" y="11" width="3" height="3" rx=".7" /><rect x="6.500" y="15.500" width="3" height="3" rx=".7" /><rect x="10.500" y="15.500" width="3" height="3" rx=".7" /></g><rect x="14.500" y="11" width="3" height="7.500" rx=".7" fill={O} /></>,
  spark: <><path d="M10 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill={T} /><path d="M18.500 2l1 2.700 2.500.8-2.500 1-1 2.500-1-2.500-2.500-1 2.500-.8zM18 15l.9 2.300 2.300.7-2.300.9L18 21l-.8-2.100-2.200-.9 2.200-.7z" fill={Y} /></>,
  eye: <><path d="M1.500 12C4 7.500 7.700 5 12 5s8 2.500 10.500 7c-2.500 4.500-6.200 7-10.500 7S4 16.500 1.500 12z" fill={W} /><circle cx="12" cy="12" r="4.500" fill={B} /><circle cx="12" cy="12" r="2" fill={D} /></>,
  letters: <><rect x="2" y="3" width="20" height="18" rx="3" fill={P} /><path d="M6 16.500L8.700 8h1.700l2.700 8.500h-1.900l-.5-1.700H8.400l-.5 1.700zm2.900-3.300h1.300l-.6-2.300zM14.500 8.200h2l.0 3.300a2.700 2.700 0 110 5h-2z" fill={W} /></>,
  blind: <><path d="M2 8c6-2 14-2 20 0v5c-3 3-7 3-9-1h-2c-2 4-6 4-9 1z" fill={D} stroke={S} strokeWidth="1.200" /><path d="M5 9.500l4 0M15 9.500h4" stroke={S} strokeWidth="1.200" /></>,
  trophy: <><path d="M6 3h12v7a6 6 0 01-12 0z" fill={Y} /><path d="M6 5H2.500c0 4 1.500 6.500 4.500 7zM18 5h3.500c0 4-1.500 6.500-4.500 7z" fill="none" stroke={O} strokeWidth="1.700" /><path d="M10.700 15.500h2.600V19h-2.600z" fill={O} /><path d="M7.500 19h9v2.500h-9z" fill={N} /></>,
  review: <><circle cx="12" cy="12" r="10" fill={G} /><path d="M12 5.500l1.900 4.200 4.600.5-3.400 3.100.9 4.500-4-2.300-4 2.300.9-4.500-3.400-3.100 4.600-.5z" fill={W} /></>,
  film: <><rect x="2.500" y="8.500" width="19" height="12.500" rx="1.500" fill={S} /><path d="M2.300 7.800L20.500 3l1 3.700L3.300 11.500z" fill={D} stroke={W} strokeWidth="1" /><path d="M10 12v5.500l4.700-2.700z" fill={R} /></>,
  stats: <><rect x="3" y="12" width="4.500" height="9" rx="1" fill={Y} /><rect x="9.700" y="7" width="4.500" height="14" rx="1" fill={G} /><rect x="16.500" y="3" width="4.500" height="18" rx="1" fill={B} /></>,
  map: <><rect x="2.500" y="2.500" width="19" height="19" rx="2" fill="#ebecd0" /><path d="M7.200 2.500H12v4.800H7.200zM16.700 2.500h4.800v4.800h-4.800zM2.500 7.300h4.700V12H2.500zM12 7.300h4.700V12H12zM7.200 12H12v4.700H7.200zM16.700 12h4.800v4.700h-4.800zM2.500 16.700h4.700v4.800H4.500a2 2 0 01-2-2zM12 16.700h4.700v4.800H12z" fill="#739552" /><path d="M12 7.300h4.700V12H12z" fill={R} /><path d="M7.200 12H12v4.700H7.200z" fill={Y} /></>,
  mirror: <><ellipse cx="12" cy="9.500" rx="7.500" ry="8" fill={N} /><ellipse cx="12" cy="9.500" rx="5.700" ry="6.200" fill="#cfe4f5" /><path d="M9 6l4-1.500-5 8z" fill={W} /><path d="M10.800 17h2.400v5.500h-2.400z" fill={N} /></>,
  dna: <><path d="M7 2c0 6 10 6 10 11s-10 4-10 9" fill="none" stroke={R} strokeWidth="2.400" strokeLinecap="round" /><path d="M17 2c0 6-10 6-10 11s10 4 10 9" fill="none" stroke={B} strokeWidth="2.400" strokeLinecap="round" /><path d="M8.500 4.500h7M8.500 11.500h7M8.500 19.500h7" stroke={S} strokeWidth="1.500" /></>,
  bulb: <><path d="M12 2a7 7 0 00-4 12.700V17h8v-2.300A7 7 0 0012 2z" fill={Y} /><path d="M8.500 18h7v1.600h-7zM9.500 20.500h5V22h-5z" fill={S} /></>,
  chart: <><path d="M3 3h2v16h16v2H3z" fill={S} /><path d="M6.500 15.500l4-5 3.500 3 5.500-7.500" fill="none" stroke={G} strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" /></>,
  analysis: <><circle cx="10" cy="10" r="7.500" fill={S} /><circle cx="10" cy="10" r="5.300" fill="#cfe4f5" /><path d="M15 16.800l1.800-1.800 5.200 5.200-1.800 1.800z" fill={N} /><path d="M9 7h2v2h2v2h-2v2H9v-2H7V9h2z" fill={G2} /></>,
  chat: <><path d="M3 5a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2h-8l-5 4.500V17H5a2 2 0 01-2-2z" fill={T} /><path d="M7 7.500h10v1.700H7zM7 11h7v1.700H7z" fill={W} /></>,
  devices: <><rect x="2" y="4" width="15" height="11" rx="1.500" fill={S} /><rect x="3.700" y="5.700" width="11.600" height="7.600" fill={B} /><path d="M6 16h8v2H6z" fill={S} /><rect x="15" y="9" width="7" height="12.500" rx="1.500" fill={W} /><rect x="16.200" y="11" width="4.600" height="7.500" fill={G} /></>,
  settings: <><path d="M10 2h4l.6 2.700 1.900.8 2.300-1.500 2.800 2.800-1.500 2.300.8 1.900L23 11.500v3l-2.700.4-.8 1.900 1.500 2.300-2.800 2.400-2.300-1.100-1.900.8L13.500 23h-3l-.6-2.800-1.900-.8-2.300 1.300L3 18.500 4.500 16l-.8-1.900L1 13.500v-3l2.700-.6.8-1.900L3 5.800 5.800 3 8 4.500l1.900-.8z" fill={S} transform="scale(.94) translate(.7 .3)" /><circle cx="12" cy="12" r="3.600" fill="#262522" /></>,
  flag: <><path d="M4.500 2h2v20h-2z" fill={S} /><path d="M6.500 3h14l-3.500 4.700 3.500 4.800h-14z" fill={G} /></>,
  shield: <><path d="M12 2l8.500 3v6.500c0 5-3.700 8.700-8.500 10.500-4.800-1.800-8.500-5.500-8.500-10.500V5z" fill={B} /><path d="M12 2v20c-4.800-1.800-8.500-5.500-8.500-10.500V5z" fill="#3f78ad" /></>,
  fire: <><path d="M12.500 1.500c1 4 6.500 6 6.500 12a7 7 0 01-14 0c0-3 1.500-4.500 2.500-6.500 1 1 1.300 2 1.500 3 2-2 3.500-5 3.500-8.500z" fill={O} /><path d="M12 11c.5 2 3 3 3 5.800a3 3 0 01-6 0c0-1.800 2-3 3-5.800z" fill={Y} /></>,
  more: <><circle cx="5" cy="12" r="2.200" fill={S} /><circle cx="12" cy="12" r="2.200" fill={S} /><circle cx="19" cy="12" r="2.200" fill={S} /></>,
  lock: <><path d="M7 10V7.500a5 5 0 0110 0V10h-2.200V7.500a2.800 2.800 0 00-5.600 0V10z" fill={S} /><rect x="4.500" y="10" width="15" height="11" rx="2" fill={Y} /></>,
  speaker: <><path d="M3 9v6h4l6 5V4L7 9z" fill={S} /><path d="M16 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" fill="none" stroke={S} strokeWidth="2" strokeLinecap="round" /></>,
  check: <><circle cx="12" cy="12" r="10" fill={G} /><path d="M6.800 12.300l3.500 3.500 7-7.300" fill="none" stroke={W} strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" /></>,
  cross: <><circle cx="12" cy="12" r="10" fill={R} /><path d="M8 8l8 8M16 8l-8 8" stroke={W} strokeWidth="2.600" strokeLinecap="round" /></>,
  knight: <><path d="M7 21h11c.3-6 .2-13-6-15.500L10.500 3 9.500 6C7 8 5 11 4.500 14l2 1.700 3-1.700c1-.3 2.200-.5 3-1.500 0 3-4.500 4.500-5.500 8.500z" fill={W} /><circle cx="10.300" cy="8.800" r="1" fill={D} /></>,
  rapid: <><circle cx="12" cy="13" r="8.500" fill={G} /><path d="M12 13V8" stroke={W} strokeWidth="2.200" strokeLinecap="round" /><path d="M10 1.500h4v2.500h-4z" fill={G2} /></>,
  bullet: <path d="M3 21l3-9 9.500-9.500c2-1 4.500-1 6 0 1 1.500 1 4 0 6L12 18z" fill={Y} />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;
export const isIcon = (x: string | undefined): x is IconName => !!x && x in ICONS;
export function Icon({ name, size = 24, className = '' }: { name: IconName; size?: number; className?: string }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden>{ICONS[name]}</svg>;
}
