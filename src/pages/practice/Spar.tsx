import { Compass, Flag, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { engineMove } from '@/analysis';
import { Board, playSound } from '@/board';
import { gameEnding, play, turnOf, type Played } from '@/domain/chess';
import { chapterOf, continuations, courseChapters, pathTo } from '@/domain/tree';
import type { RepNode, Repertoire } from '@/domain/types';
import { moveLabel, noteFor, ScoreSheet, squaresOf } from '@/shared';
import { getIndex, sideName, useActive, useLevel, useStore } from '@/store';
import { judge, pickReply } from '@/train';
import { Button, ButtonLink, Segmented } from '@/ui';
import s from './practice.module.css';

const SKILLS = [{ value: 1, label: 'Easy' }, { value: 6, label: 'Club' }, { value: 12, label: 'Strong' }, { value: 20, label: 'Full' }];

export default function Spar() {
  const rep = useActive();
  const [params] = useSearchParams();
  const [game, setGame] = useState(0);
  return <Game key={`${rep.id}${game}`} rep={rep} opening={params.get('opening')} restart={() => setGame((g) => g + 1)} />;
}

function Game({ rep: current, opening, restart }: { rep: Repertoire; opening: string | null; restart: () => void }) {
  const [rep] = useState(current);
  const level = useLevel(rep);
  const coordinates = useStore((st) => st.settings.coordinates);
  const grade = useStore((st) => st.grade);
  const index = useMemo(() => getIndex(rep), [rep]);
  // While in book we follow repertoire nodes; afterwards we only have played moves.
  const [node, setNode] = useState<RepNode | null>(rep.nodes[rep.rootId]!);
  const [moves, setMoves] = useState<Played[]>([]);
  const [bookEnd, setBookEnd] = useState<number | null>(null);
  const [skill, setSkill] = useState(6);
  const [playOn, setPlayOn] = useState(false);
  const [engineError, setEngineError] = useState(false);
  const [miss, setMiss] = useState<{ san: string; right: RepNode } | null>(null);
  const [score, setScore] = useState({ right: 0, wrong: 0 });
  const missedHere = useRef(false);
  const acceptedFen = useRef<string | null>(null);

  const root = rep.nodes[rep.rootId]!;
  const fen = moves[moves.length - 1]?.fen ?? root.fen;
  const ourTurn = turnOf(fen) === rep.color;
  const over = useMemo(() => gameEnding([root.fen, ...moves.map((m) => m.fen)]), [root.fen, moves]);
  const allowed = useMemo(() => openingFilter(rep, opening), [rep, opening]);

  const push = (p: Played, next: RepNode | null) => {
    playSound(p.san.includes('+') || p.san.includes('#') ? 'check' : p.san.includes('x') ? 'capture' : 'move');
    setMoves((m) => [...m, p]);
    setNode(next);
  };

  useEffect(() => {
    if (over || miss) return;
    if (node && bookEnd === null) {
      const book = continuations(rep, node, index).filter((n) => n.level <= level);
      if (!book.length) return setBookEnd(moves.length);
      if (ourTurn) return;
      const t = setTimeout(() => {
        const reply = pickReply(rep, book[0]!.parentId!, (n) => n.level <= level && allowed(n));
        if (reply) push(play(fen, reply.uci)!, reply);
        else setBookEnd(moves.length);
      }, 340);
      return () => clearTimeout(t);
    }
    if (playOn && !ourTurn) {
      let live = true;
      let timer: ReturnType<typeof setTimeout>;
      const wait = new Promise((r) => { timer = setTimeout(r, 240); });
      void Promise.all([engineMove(fen, { skill, depth: skill === 20 ? 22 : 12 }), wait]).then(([uci]) => {
        const p = uci && play(fen, uci);
        if (live && p) push(p, null);
      }).catch(() => {
        if (live) { setEngineError(true); setPlayOn(false); }
      });
      return () => { live = false; clearTimeout(timer); };
    }
  }, [fen, node, ourTurn, bookEnd, playOn, over, miss, rep, index, level, allowed, skill]); // eslint-disable-line

  const onMove = (uci: string) => {
    if (!ourTurn || over || miss || acceptedFen.current === fen || (bookEnd !== null && !playOn)) return;
    const p = play(fen, uci);
    if (!p) return;
    if (!node || bookEnd !== null) {
      acceptedFen.current = fen;
      return push(p, null);
    }
    const v = judge(rep, node, undefined, uci, index);
    if (v?.kind === 'right') {
      acceptedFen.current = fen;
      const missed = missedHere.current;
      grade(rep, node.id, missed ? 'again' : 'good');
      setScore((x) => (missed ? { ...x, wrong: x.wrong + 1 } : { ...x, right: x.right + 1 }));
      missedHere.current = false;
      push(p, v.node);
    } else {
      playSound('bad');
      missedHere.current = true;
      setMiss({ san: p.san, right: continuations(rep, node, index)[0]! });
    }
  };

  const chapter = node && chapterOf(rep, node.id);
  const last = moves[moves.length - 1];
  const inBook = bookEnd === null;
  const total = score.right + score.wrong;
  const tally = `${score.right} of ${total}`;
  return (
    <div className={s.trainer}>
      <div className={s.boardCol}>
        <Board fen={fen} coordinates={coordinates} orientation={rep.color} lastMove={last ? squaresOf(last.uci) : null} onMove={onMove}
          movable={!over && !miss && ourTurn && (inBook || playOn) ? rep.color : null}
          shapes={miss ? { arrows: [{ ...squaresOf(miss.right.uci)!, tone: 'good' }], marks: [] } : undefined} label="Practice game" />
      </div>
      <div className={s.panel}>
        <header className={s.match}>
          <p>Practice game, you play {sideName(rep.color)}</p>
          <h1>{chapter?.name ?? 'Opening moves'}</h1>
        </header>
        <div className={s.coach}>
          {miss ? (
            <div role="alert" className={s.ours}>
              <h2>{miss.san} isn't your move here</h2>
              <p>Your repertoire plays <strong>{moveLabel(miss.right)}</strong>. {noteFor(rep, miss.right).text}</p>
              <Button variant="primary" size="lg" autoFocus onClick={() => setMiss(null)}>Try again</Button>
            </div>
          ) : over ? (
            <><h2>{over === 'checkmate' ? (ourTurn ? 'Checkmate. You lost' : 'Checkmate. You won') : `Draw by ${over}`}</h2><Button variant="primary" size="lg" onClick={restart}>New game</Button></>
          ) : inBook ? (
            <><h2>{ourTurn ? 'Your move' : `${sideName(rep.color === 'white' ? 'black' : 'white')} is replying`}</h2><p>{total ? `${tally} correct so far.` : 'Play your opening. The game pauses when you leave your repertoire.'}</p></>
          ) : !playOn ? (
            <div className={s.ours}>
              <h2>{score.wrong ? `${tally} correct` : score.right ? 'Every opening move was right' : 'No opening moves to practise'}</h2>
              <p>{moves.length ? 'That was the end of your line. Play on against Stockfish, or start a new game.' : 'Add moves in Explore or play against Stockfish.'}</p>
              {engineError && <p role="alert">Stockfish could not reply. Try playing on again.</p>}
              <Segmented label="Stockfish strength" value={skill} onChange={setSkill} options={SKILLS} />
              <div className={s.row}><Button variant="primary" size="lg" onClick={() => { setEngineError(false); setPlayOn(true); }}>Play on</Button><Button size="lg" onClick={restart}>New game</Button></div>
            </div>
          ) : (
            <h2>{ourTurn ? 'Your move' : 'Stockfish is thinking'}</h2>
          )}
        </div>
        {moves.length > 0 && <div className={s.score}><ScoreSheet sans={moves.map((m) => m.san)} firstPly={root.ply + 1} at={moves.length} /></div>}
        <div className={`${s.row} ${s.gameTools}`}>
          {node && <ButtonLink variant="ghost" size="sm" to={`/explore?node=${node.id}`}><Compass size={13.5} />Explore this position</ButtonLink>}
          {(inBook || playOn) && !over && <Button variant="ghost" size="sm" onClick={restart}><RotateCcw size={13.5} />Restart</Button>}
          <ButtonLink variant="ghost" size="sm" to="/practice"><Flag size={13.5} />Stop</ButtonLink>
        </div>
      </div>
    </div>
  );
}

/** Keeps the opponent inside the chosen opening without forcing one move order. */
function openingFilter(rep: Repertoire, opening: string | null): (n: RepNode) => boolean {
  if (!opening) return () => true;
  const inside = new Set<string>();
  for (const c of courseChapters(rep)) {
    if (c.opening !== opening) continue;
    pathTo(rep, c.nodeId).forEach((n) => inside.add(n.id));
  }
  return (n) => inside.has(n.id) || chapterOf(rep, n.id)?.opening === opening;
}
