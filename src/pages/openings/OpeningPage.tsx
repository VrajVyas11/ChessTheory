import { ArrowLeft } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { MiniBoard } from '@/board';
import { CATALOGUE, loadShipped, peekShipped, type ShippedOpening } from '@/content';
import { formatLine } from '@/domain/chess';
import type { Repertoire } from '@/domain/types';
import { shapesFor, squaresOf } from '@/shared';
import { useStore } from '@/store';
import { Badge, Button, ButtonLink, Empty } from '@/ui';
import { AddButton } from './AddButton';
import { groupOf, numbered } from './groups';
import { ModelGames } from './ModelGames';
import { OpeningPuzzles } from './OpeningPuzzles';
import { commonSlips, mainLines } from './overview';
import s from './openings.module.css';

/** What an opening is about, for people who are choosing one or found it in a search. */
export default function OpeningPage() {
  const { id } = useParams();
  const opening = CATALOGUE.find((o) => o.id === id);
  if (!opening) return <Empty title="This opening doesn’t exist" action={<ButtonLink to="/openings" variant="primary">See all openings</ButtonLink>} />;
  return <Page key={opening.id} opening={opening} />;
}

function Page({ opening: o }: { opening: ShippedOpening }) {
  const added = useStore((st) => !!st.repertoires[o.id]);
  const [rep, setRep] = useState(() => peekShipped(o.id));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (rep || failed) return;
    let gone = false;
    loadShipped(o.id).then((r) => { if (!gone) setRep(r); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [o.id, rep, failed]);
  const alike = CATALOGUE.filter((x) => x.color === o.color && x.id !== o.id && groupOf(x) === groupOf(o)).slice(0, 6);
  return (
    <article className={s.page}>
      <header className={s.hero}>
        <span className={s.board}><MiniBoard fen={o.fen} orientation={o.color} lastMove={squaresOf(o.last)} label={`${o.name}, the position after ${numbered(o.moves)}`} /></span>
        <div>
          <Link to="/openings" className={s.back}><ArrowLeft size={14} aria-hidden="true" />All openings</Link>
          <h1>{o.name}</h1>
          <p className={s.moves}>{numbered(o.moves)}</p>
          <p className={s.lead}><strong>{o.tagline}.</strong> {o.about}</p>
          <p className={s.facts}><Badge>For {o.color === 'white' ? 'White' : 'Black'}</Badge><Badge>{o.style}</Badge><span>{o.chapters} chapters · {o.lines} lines</span></p>
          <div className={s.actions}><AddButton opening={o} added={added} size="lg" /><OpeningPuzzles id={o.id} /></div>
        </div>
      </header>
      {rep ? <Contents rep={rep} opening={o} />
        : failed ? <Empty title="The chapters didn’t load" action={<Button onClick={() => setFailed(false)}>Try again</Button>}>Check your connection.</Empty>
        : <p role="status" className={s.wait}>Loading the chapters…</p>}
      <ModelGames opening={o} title={`Master games in the ${o.name}`} />
      {alike.length > 0 && (
        <section className={s.group} aria-labelledby="alike">
          <h2 id="alike">Similar openings</h2>
          <ul className={s.alike}>
            {alike.map((x) => <li key={x.id}><Link to={`/openings/${x.id}`}>
              <span className={s.board}><MiniBoard fen={x.fen} orientation={x.color} lastMove={squaresOf(x.last)} /></span>
              <span><strong>{x.name}</strong>{x.tagline}</span>
            </Link></li>)}
          </ul>
        </section>
      )}
    </article>
  );
}

function Contents({ rep, opening }: { rep: Repertoire; opening: ShippedOpening }) {
  const main = useMemo(() => mainLines(rep), [rep]);
  const slips = useMemo(() => commonSlips(rep), [rep]);
  return <>
    <section className={s.group} aria-labelledby="chapters">
      <h2 id="chapters">Variations and plans</h2>
      <ol className={s.variations}>
        {rep.chapters.map((c) => {
          const node = rep.nodes[c.nodeId]!;
          const line = main.get(c);
          return <li key={c.id}>
            <span className={s.board}><MiniBoard fen={node.fen} orientation={rep.color} lastMove={squaresOf(node.uci)} shapes={c.shapes && shapesFor(node.fen, c.shapes)} /></span>
            <div>
              <h3>{c.name}</h3>
              <p>{c.summary}</p>
              <ul>{c.plans.map((x) => <li key={x}>{x}</li>)}</ul>
              {line && <p className={s.line}><strong>Main line</strong> {formatLine(line.sans)}</p>}
            </div>
          </li>;
        })}
      </ol>
    </section>
    {slips.length > 0 && (
      <section className={s.group} aria-labelledby="mistakes">
        <div className={s.groupHead}>
          <h2 id="mistakes">Common mistakes in the {opening.name}</h2>
          <p>What club players often play here, and the better move. Checked with Stockfish.</p>
        </div>
        <ul className={s.slips}>
          {slips.map((x) => <li key={x.node.id}>
            <span className={s.board}><MiniBoard fen={x.node.fen} orientation={rep.color} lastMove={squaresOf(x.node.uci)} /></span>
            <div>
              <h3>{x.mistake.san} instead of {x.better}</h3>
              <p>After {x.path}, {Math.max(1, Math.round(x.mistake.share * 100))}% of club players choose {x.mistake.san}. It costs about {(x.mistake.loss / 100).toFixed(1)} pawns.</p>
              <p className={s.line}>{x.line}</p>
            </div>
          </li>)}
        </ul>
      </section>
    )}
  </>;
}
