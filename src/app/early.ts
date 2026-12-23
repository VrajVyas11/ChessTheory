/**
 * The build draws some pages into their files, so they show before the app has started. Links work at once, but buttons and
 * fields don't yet. This does again what the visitor did with them in that moment.
 */
const nameOf = (el: Element): string => `${el.tagName}|${el.getAttribute('aria-label') ?? ''}|${el.textContent}`;

/** To be called right before the app replaces the page. What it returns is to be called right after. */
export function keepEarly(root: HTMLElement): () => void {
  const fields = () => [...root.querySelectorAll('input')];
  // public/before-paint.js notes this one, because it is there long before the app.
  const { pressedEarly } = window as { pressedEarly?: Element };
  const pressed = pressedEarly && root.contains(pressedEarly) ? nameOf(pressedEarly) : null;
  const typed = fields().map((f) => ({ name: nameOf(f), value: f.value, focused: f === document.activeElement })).filter((f) => f.value || f.focused);
  return () => {
    for (const { name, value, focused } of typed) {
      const field = fields().find((f) => nameOf(f) === name);
      if (!field) continue;
      if (value) {
        // React only notices a value that was set past its own setter.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (focused) field.focus();
    }
    if (pressed) [...root.querySelectorAll('button')].find((b) => nameOf(b) === pressed)?.click();
  };
}
