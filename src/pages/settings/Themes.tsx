import { Plus, Shuffle, Trash2 } from 'lucide-react';
import { memo, useState, type CSSProperties } from 'react';
import { useStore } from '@/store';
import { basicTheme, isDark, randomColours, pickTheme, themeOf, THEMES, themeTokens, type Theme, type ThemeColours } from '@/theme';
import { Button, Dialog, Field, inputClass } from '@/ui';
import { ColourPicker } from '@/ui/ColourPicker';
import s from './themes.module.css';

const PARTS: { key: keyof ThemeColours; label: string; use: string }[] = [
  { key: 'page', label: 'Background', use: 'The page, the cards and the text. A dark colour makes a dark theme.' },
  { key: 'primary', label: 'Main', use: 'The main button and whatever is selected.' },
  { key: 'secondary', label: 'Second', use: 'Progress, links and the other buttons.' },
];
const suggestionsFor = (key: keyof ThemeColours) => THEMES.map((t) => t[key]);

/** Ready-made themes, and the user's own, which can be changed right here. The whole app shows every change at once. */
export function Themes() {
  const settings = useStore((st) => st.settings);
  const own = settings.themes;
  const update = useStore((st) => st.updateSettings);
  const now = themeOf(settings.theme, own);
  const mine = own.find((t) => t.id === now.id);
  const [asking, setAsking] = useState(false);
  const fallback = basicTheme(isDark(now.page));

  const make = () => {
    const names = new Set(own.map((t) => t.name));
    let name = 'My theme';
    for (let n = 2; names.has(name); n++) name = `My theme ${n}`;
    const theme: Theme = { ...now, id: `own-${Date.now().toString(36)}`, name };
    update({ themes: [...own, theme], theme: theme.id });
  };
  const change = (part: Partial<Theme>) => update({ themes: own.map((t) => (t.id === now.id ? { ...t, ...part } : t)) });
  const remove = () => { setAsking(false); update({ themes: own.filter((t) => t.id !== now.id), theme: fallback.id }); };

  return (
    <section className={s.section} aria-labelledby="set-theme-heading">
      <header><h2 id="set-theme-heading">Theme</h2><p>Pick one, or start from it and make your own. The sun or moon next to the logo switches between your last light and dark theme.</p></header>
      <div className={s.grid} role="radiogroup" aria-labelledby="set-theme-heading">
        {[...THEMES, ...own].map((t) => (
          <label key={t.id} className={s.theme}>
            <input type="radio" name="theme" className="sr-only" checked={t.id === now.id} onChange={() => update(pickTheme(settings, t.id))} />
            <Thumb page={t.page} primary={t.primary} secondary={t.secondary} /><strong>{t.name || 'No name'}</strong>
          </label>
        ))}
        <button type="button" className={s.make} onClick={make}><span><Plus size={20} aria-hidden="true" /></span><strong>Make your own</strong></button>
      </div>
      {mine && <Editor key={mine.id} theme={mine} onChange={change} onDelete={() => setAsking(true)} />}
      <Dialog open={asking} title="Delete this theme" onClose={() => setAsking(false)}>
        <p>“{mine?.name || 'No name'}” will be gone, and the app goes back to {fallback.name}.</p>
        <div className={s.actions}><Button onClick={() => setAsking(false)}>Cancel</Button><Button variant="danger" onClick={remove}>Delete theme</Button></div>
      </Dialog>
    </section>
  );
}

/** The app in small, in the theme's own colours. */
const Thumb = memo(function Thumb({ page, primary, secondary }: ThemeColours) {
  const { 'color-scheme': _scheme, ...tokens } = themeTokens({ page, primary, secondary });
  return <span className={s.thumb} style={tokens as CSSProperties} aria-hidden="true"><i className={s.rail}><b /><b /><b /></i><i className={s.card}><b /><b /><em /><u /></i></span>;
});

function Editor({ theme, onChange, onDelete }: { theme: Theme; onChange: (part: Partial<Theme>) => void; onDelete: () => void }) {
  const [part, setPart] = useState<keyof ThemeColours>('page');
  const { label, use } = PARTS.find((p) => p.key === part)!;
  return (
    <div className={s.editor}>
      <Field label="Name"><input className={inputClass} value={theme.name} maxLength={30} onChange={(e) => onChange({ name: e.target.value })} /></Field>
      <div className={s.parts} role="radiogroup" aria-label="Colour to change">
        {PARTS.map((p) => (
          <label key={p.key}><input type="radio" name="theme-part" className="sr-only" checked={p.key === part} onChange={() => setPart(p.key)} />
            <i style={{ background: theme[p.key] }} />{p.label}</label>
        ))}
      </div>
      <p>{use}</p>
      <ColourPicker key={part} label={`${label} colour`} value={theme[part]} suggestions={suggestionsFor(part)} onChange={(hex) => onChange({ [part]: hex })} />
      <p>If a colour would make something hard to read, the app uses a slightly lighter or darker one there.</p>
      <div className={s.actions}>
        <Button variant="ghost" onClick={onDelete}><Trash2 size={14} aria-hidden="true" />Delete theme</Button>
        <Button onClick={() => onChange(randomColours(isDark(theme.page)))}><Shuffle size={14} aria-hidden="true" />Surprise me</Button>
      </div>
    </div>
  );
}
