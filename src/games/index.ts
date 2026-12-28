import { useGames } from './store';

export * from './types';
export { reviewSeconds, useGames } from './store';
export { checkBook } from './book';
export { NO_FILTER, buildReport, filterGames } from './report';
export { useReport } from './useReport';
export { fensOf } from './replay';
export { CAUSE_NAME, CLASSES, CLASS_NAME, CLASS_SIGN, PIECE_NAME } from './names';
export { classOf } from './classes';
export { chanceFor, isMistake } from './judge';
export { compareWithBest } from './compare';
export { withoutAnswer } from './voice';
export { gameRatings } from './rating';
export { classesOf, countClasses, decidedBy, isKey, movesOf, needsNewReview, phaseGrades, type Side } from './summary';
export { annotatedPgn } from './share';
export { gameLink } from './link';
export { findGames, readPgnGames, RECENT, recentGames, type PgnChoice } from './anyGame';
export { mistakeTasks, readDrill, type Drill, type MistakeTask } from './tasks';
export { timesPlayed } from './positions';
export { NEEDED, suggestByAnswers, suggestOpenings, type Candidate, type Suggestion } from './suggest';
export { DEMO } from './demo';

// The first page that needs games loads them.
void useGames.getState().hydrate();
