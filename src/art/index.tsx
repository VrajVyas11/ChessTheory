const FILES = import.meta.glob<string>('./photos/*.webp', { eager: true, import: 'default' });

export type PhotoName = 'hero' | 'pirc' | 'kings-indian' | 'flank' | 'review' | 'learn' | 'game' | 'mistakes' | 'done' | 'empty';

/** A rendered chess scene that fills its box. The scenes are made by tools/art/render.py. */
export function Photo({ name, className, eager }: { name: PhotoName; className?: string; eager?: boolean }) {
  const src = FILES[`./photos/${name}.webp`];
  return src ? (
    <img src={src} alt="" className={className} width={1600} height={1000} decoding="async" loading={eager ? 'eager' : 'lazy'}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
  ) : <span className={className} style={{ display: 'block', width: '100%', height: '100%', background: 'var(--surf-2)' }} />;
}
