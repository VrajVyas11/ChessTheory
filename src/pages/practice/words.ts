/** Keeps "3…d5" on one row. */
export const unbroken = (text: string): string => text.replace(/(\d…)(?=\S)/g, '$1\u2060');
