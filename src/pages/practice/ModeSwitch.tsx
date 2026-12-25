import { useNavigate } from 'react-router';
import { Segmented } from '@/ui';

export type Mode = 'practice' | 'rated';

/** The two kinds of game against the computer. The chosen opening goes along. */
export function ModeSwitch({ mode, opening }: { mode: Mode; opening: string | null }) {
  const navigate = useNavigate();
  const go = (to: Mode) => {
    const query = new URLSearchParams({ ...(to === 'rated' && { mode: 'rated' }), ...(opening && { opening }) }).toString();
    void navigate(`/spar${query && `?${query}`}`, { replace: true });
  };
  return <Segmented<Mode> label="Kind of game" value={mode} onChange={go} options={[{ value: 'practice', label: 'Practice' }, { value: 'rated', label: 'Rated' }]} />;
}
