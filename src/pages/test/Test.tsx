import { useCallback, useState } from 'react';
import { useLocation, useNavigationType, useSearchParams } from 'react-router';
import { Result } from './Result';
import { Session } from './Session';
import { Setup } from './Setup';
import type { Plan, State } from './useTest';

/** The last result, for somebody who looks at a missed position and comes back. */
let kept: { at: string; result: State } | null = null;

export default function Test() {
  const { key } = useLocation();
  // Coming here again, also from the menu during a test, starts with the choice of what to test.
  return <Screen key={key} at={key} />;
}

type Stage = { name: 'setup' } | { name: 'run'; plan: Plan; id: number } | { name: 'result'; result: State };

function Screen({ at }: { at: string }) {
  const [params] = useSearchParams();
  const back = useNavigationType() === 'POP';
  const [stage, setStage] = useState<Stage>(() => (back && kept?.at === at ? { name: 'result', result: kept.result } : { name: 'setup' }));
  const run = useCallback((plan: Plan) => setStage((s) => ({ name: 'run', plan, id: s.name === 'run' ? s.id + 1 : 1 })), []);
  const show = useCallback((result: State) => {
    // Ended before the first answer: there is nothing to show.
    if (!result.answers.length) return setStage({ name: 'setup' });
    kept = { at, result };
    setStage({ name: 'result', result });
  }, [at]);

  if (stage.name === 'run') return <Session key={stage.id} plan={stage.plan} onEnd={show} />;
  if (stage.name === 'result') return <Result state={stage.result} onPlan={run} onNew={() => { kept = null; setStage({ name: 'setup' }); }} />;
  return <Setup params={params} onStart={run} />;
}
