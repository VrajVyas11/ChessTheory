/** How strong Stockfish plays, as its own skill level from 0 to 20. */
export const SKILLS = [{ value: 1, label: 'Easy' }, { value: 6, label: 'Club' }, { value: 12, label: 'Strong' }, { value: 20, label: 'Full' }];
/** How deep it looks at a level. */
export const depthFor = (skill: number): number => (skill === 20 ? 22 : 12);
