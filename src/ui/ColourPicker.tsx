import { useState, type CSSProperties } from 'react';
import { fromHsv, isHex, toHsv, type Hsv } from '@/theme';
import { inputClass } from '.';
import s from './ColourPicker.module.css';

const SLIDERS = [{ key: 'h', label: 'Hue', max: 359 }, { key: 's', label: 'Strength', max: 100 }, { key: 'v', label: 'Brightness', max: 100 }] as const;

/** Three sliders, a field for the code, and colours to start from. `value` is #rrggbb. */
export function ColourPicker({ label, value, suggestions, onChange }: { label: string; value: string; suggestions: readonly string[]; onChange: (hex: string) => void }) {
  // Grey has no hue and black no strength, so the sliders remember where they were.
  const [hsv, setHsv] = useState(() => toHsv(value));
  const [typed, setTyped] = useState<string | null>(null);
  if (fromHsv(hsv) !== value.toLowerCase()) setHsv(toHsv(value));
  const slide = (part: Partial<Hsv>) => {
    const next = { ...hsv, ...part };
    setHsv(next);
    setTyped(null);
    onChange(fromHsv(next));
  };
  const track = {
    h: 'linear-gradient(90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
    s: `linear-gradient(90deg, ${fromHsv({ ...hsv, s: 0 })}, ${fromHsv({ ...hsv, s: 100 })})`,
    v: `linear-gradient(90deg, #000, ${fromHsv({ ...hsv, v: 100 })})`,
  };
  const type = (text: string) => {
    setTyped(text);
    const hex = `#${text.trim().replace(/^#/, '')}`.toLowerCase();
    if (isHex(hex)) onChange(hex);
  };
  return (
    <div className={s.picker} role="group" aria-label={label}>
      {SLIDERS.map(({ key, label: name, max }) => (
        <label key={key} className={s.slider}><span>{name}</span>
          <input type="range" min={0} max={max} value={Math.round(hsv[key])} style={{ '--track': track[key], '--now': key === 'h' ? fromHsv({ h: hsv.h, s: 100, v: 100 }) : value } as CSSProperties}
            onChange={(e) => slide({ [key]: Number(e.target.value) })} />
        </label>
      ))}
      <div className={s.row}>
        <label className={s.code}><span>Code</span>
          <input className={inputClass} value={typed ?? value} spellCheck={false} maxLength={7} onChange={(e) => type(e.target.value)} onBlur={() => setTyped(null)} /></label>
        <div className={s.swatches} role="group" aria-label="Suggestions">
          {suggestions.map((hex) => <button key={hex} type="button" aria-label={`Use ${hex}`} aria-pressed={hex === value} style={{ background: hex }} onClick={() => { setTyped(null); onChange(hex); }} />)}
        </div>
      </div>
    </div>
  );
}
