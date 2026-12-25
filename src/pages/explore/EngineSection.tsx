import type { MouseEvent, Ref } from 'react';
import { EnginePanel } from '@/analysis';
import type { Shapes } from '@/domain/types';
import { useStore } from '@/store';

const SWITCH = '[role="switch"]';

/** The panel owns its on/off switch, so the keyboard shortcut presses that switch. */
export const toggleEngine = (section: HTMLElement | null) => section?.querySelector<HTMLElement>(SWITCH)?.click();

interface Props {
  ref: Ref<HTMLDivElement>; hidden: boolean; fen: string; startOn?: boolean;
  onPlay: (uci: string) => void; onShapes: (s: Shapes) => void; onScore: (cp: number | null, mate: number | null) => void; onToggle: (on: boolean) => void;
}

/** Stays mounted behind the other tabs so the engine keeps running. */
export function EngineSection({ ref, hidden, fen, startOn, onPlay, onShapes, onScore, onToggle }: Props) {
  const seconds = useStore((st) => st.settings.engineSeconds);
  const onClick = (e: MouseEvent) => {
    const button = (e.target as Element).closest(SWITCH);
    if (button) onToggle(button.getAttribute('aria-checked') !== 'true'); // still the state before this click
  };
  return <div ref={ref} hidden={hidden} onClick={onClick}><EnginePanel fen={fen} startOn={startOn} seconds={seconds} onPlay={onPlay} onShapes={onShapes} onScore={onScore} /></div>;
}
