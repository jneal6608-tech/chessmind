// The coach's bubble used beside every board: a verdict in bold, then one short reason.
import { useEffect, type ReactNode } from 'react';
import type { MoveClass } from '../analysis/types';
import type { Comment } from '../coach/brief';
import { CoachSays } from './Coach';
import { ClassMark } from './ClassMark';
import { Explained } from './Explained';
import { SpeakButton, speak } from './coachUi';

export type Said = Comment & { k?: MoveClass };
export function Says({ c, k = c.k, voice, mark }: { c: Said; k?: MoveClass; voice?: boolean; /** Shown before the text when there is no verdict mark. */ mark?: ReactNode }) {
  const text = `${c.headline} ${c.body}`.trim();
  useEffect(() => { if (voice) speak(text); }, [text]);
  return (
    <div className="flex items-start gap-1">
      <CoachSays className="flex-1" mood={c.mood} size={48}>
        <div className="flex items-start gap-2">{k ? <ClassMark k={k} size={22} /> : mark}<span className="min-w-0"><b className={k ? `cls-${k}` : ''}>{c.headline}</b> <Explained text={c.body} /></span></div>
      </CoachSays>
      <SpeakButton text={text} />
    </div>
  );
}
/** Whose move it is, as a small square. */
export const SideMark = ({ side }: { side: string }) => <span aria-hidden className={`mt-0.5 h-5 w-5 shrink-0 rounded ring-2 ${side === 'b' ? 'bg-ink-950 ring-ink-500' : 'bg-white ring-ink-400'}`} />;
export const sideName = (fen: string) => (fen.split(' ')[1] === 'w' ? 'White' : 'Black');
