import { Link } from 'react-router';
import { NO_FILTER, useReport } from '@/games';
import { ReviewBar } from '../games/ReviewBar';
import s from './today.module.css';

export default function FromGames() {
  const { games, patterns, reviewed } = useReport(NO_FILTER);
  if (!games) return null;
  const top = patterns[0];
  return <section className={s.fromGames}>
    <h2>From your games</h2>
    <p>{top?.title ?? (reviewed ? reviewed + ' games reviewed' : 'Review your games to find mistakes.')}</p>
    <ReviewBar flat />
    <Link to={top?.action?.to ?? '/insights'}>{top?.action?.label ?? 'View insights'}</Link>
  </section>;
}
