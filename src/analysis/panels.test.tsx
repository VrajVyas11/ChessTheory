import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { START_FEN } from '@/domain/chess';
import { __resetDatabaseForTests } from './database';
import { DatabasePanel } from './DatabasePanel';
import { __resetEngineForTests } from './engine';
import { EnginePanel } from './EnginePanel';
import { EvalBar } from './EvalBar';

type Listener = (ev: unknown) => void;

class FakeWorker {
  static latest: FakeWorker | null = null;
  sent: string[] = [];
  private listeners = new Map<string, Set<Listener>>();

  constructor() {
    FakeWorker.latest = this;
  }

  addEventListener(type: string, fn: Listener) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: Listener) {
    this.listeners.get(type)?.delete(fn);
  }

  postMessage(cmd: string) {
    this.sent.push(cmd);
  }

  terminate() {}

  emit(data: string) {
    for (const fn of this.listeners.get('message') ?? []) fn({ data });
  }

  crash(message = 'Boom') {
    for (const fn of this.listeners.get('error') ?? []) fn({ message });
  }
}

const origWorker = globalThis.Worker;

beforeEach(() => {
  FakeWorker.latest = null;
  (globalThis as unknown as { Worker: typeof Worker }).Worker = FakeWorker as unknown as typeof Worker;
  __resetEngineForTests();
  __resetDatabaseForTests();
  localStorage.clear();
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

afterEach(() => {
  __resetEngineForTests();
  __resetDatabaseForTests();
  (globalThis as unknown as { Worker: typeof Worker }).Worker = origWorker;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('EvalBar', () => {
  it('renders score and flips end based on orientation', () => {
    const { rerender } = render(<EvalBar cp={150} orientation="white" />);
    const meter = screen.getByRole('meter');
    expect(meter).toHaveAttribute('aria-valuetext', '+1.5');
    expect(screen.getByText('+1.5').className).toContain('evalBottom');

    rerender(<EvalBar cp={150} orientation="black" />);
    expect(screen.getByText('+1.5').className).toContain('evalTop');

    rerender(<EvalBar cp={-9900} mate={-3} orientation="white" />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '−M3');
    expect(screen.getByText('−M3').className).toContain('evalTop');

    // The bar is too narrow for a decimal here, but the whole score is still read out.
    rerender(<EvalBar cp={1070} orientation="white" />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '+10.7');
    expect(screen.getByText('+10')).toBeInTheDocument();
  });
});

describe('EnginePanel', () => {
  it('toggles engine, shows lines, plays first move on click, and previews shapes on hover/focus', async () => {
    const onPlay = vi.fn();
    const onShapes = vi.fn();
    render(<EnginePanel fen={START_FEN} onPlay={onPlay} onShapes={onShapes} />);

    const toggle = screen.getByRole('switch', { name: 'Engine analysis' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    const w = FakeWorker.latest!;
    act(() => {
      w.emit('uciok');
      w.emit('readyok');
      w.emit('info depth 12 multipv 1 score cp 35 pv e2e4 e7e5 g1f3');
      w.emit('info depth 12 multipv 2 score cp 20 pv d2d4 d7d5 c2c4');
    });

    expect(screen.getByText('Depth 12')).toBeInTheDocument();
    expect(screen.getByText('+0.3')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Play d4/i })).toBeInTheDocument());

    const moveBtn = screen.getByRole('button', { name: /Play e4/i });
    fireEvent.mouseEnter(moveBtn);
    expect(onShapes).toHaveBeenLastCalledWith({
      arrows: [{ from: 'e2', to: 'e4', tone: 'plan' }],
      marks: [],
    });

    // Another line shows its own first move; leaving it goes back to the best one.
    fireEvent.mouseEnter(screen.getByRole('button', { name: /Play d4/i }));
    expect(onShapes).toHaveBeenLastCalledWith({ arrows: [{ from: 'd2', to: 'd4', tone: 'plan' }], marks: [] });
    fireEvent.mouseLeave(screen.getByRole('button', { name: /Play d4/i }));
    expect(onShapes).toHaveBeenLastCalledWith({ arrows: [{ from: 'e2', to: 'e4', tone: 'plan' }], marks: [] });

    fireEvent.focus(moveBtn);
    expect(onShapes).toHaveBeenLastCalledWith({
      arrows: [{ from: 'e2', to: 'e4', tone: 'plan' }],
      marks: [],
    });

    fireEvent.click(moveBtn);
    expect(onPlay).toHaveBeenCalledWith('e2e4');
  });

  it('never shows the last position\'s lines or arrow after a move', async () => {
    const onShapes = vi.fn();
    const view = render(<EnginePanel fen={START_FEN} onShapes={onShapes} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Engine analysis' }));
    const w = FakeWorker.latest!;
    act(() => {
      w.emit('uciok');
      w.emit('readyok');
      w.emit('info depth 12 multipv 1 score cp 35 pv e2e4 e7e5');
    });
    expect(await screen.findByRole('button', { name: /Play e4/i })).toBeInTheDocument();
    expect(screen.getByText('White to move')).toBeInTheDocument();

    view.rerender(<EnginePanel fen="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" onShapes={onShapes} />);
    expect(screen.queryByRole('button', { name: /Play/ })).toBeNull();
    expect(screen.getByText('Black to move')).toBeInTheDocument();
    expect(onShapes).toHaveBeenLastCalledWith({ arrows: [], marks: [] });

    act(() => {
      w.emit('info depth 13 multipv 1 score cp 35 pv g1f3'); // still about the old position
      w.emit('bestmove e2e4');
      w.emit('info depth 8 multipv 1 score cp -30 pv c7c5 g1f3');
    });
    expect(await screen.findByRole('button', { name: /Play c5/i })).toBeInTheDocument();
    expect(onShapes).toHaveBeenLastCalledWith({ arrows: [{ from: 'c7', to: 'c5', tone: 'plan' }], marks: [] });
  });

  it('shows error and lets user retry after worker crash', () => {
    render(<EnginePanel fen={START_FEN} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Engine analysis' }));
    act(() => {
      FakeWorker.latest!.emit('uciok');
      FakeWorker.latest!.emit('readyok');
      FakeWorker.latest!.crash('Engine crashed');
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/stopped unexpectedly/i);
    const oldWorker = FakeWorker.latest;
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(FakeWorker.latest).not.toBe(oldWorker);
  });
});

describe('DatabasePanel', () => {
  it('debounces requests, renders rows with known check and Not covered badge, and plays clicked move', async () => {
    const onPlay = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          white: 400,
          draws: 300,
          black: 300,
          opening: { eco: 'A00', name: 'Starting Position' },
          moves: [
            { uci: 'e2e4', san: 'e4', white: 250, draws: 150, black: 100 },
            { uci: 'd2d4', san: 'd4', white: 140, draws: 140, black: 180 },
            { uci: 'c2c4', san: 'c4', white: 10, draws: 10, black: 20 },
          ],
        }),
        { status: 200 },
      ),
    );

    render(<DatabasePanel fen={START_FEN} known={['e2e4']} onPlay={onPlay} />);

    await waitFor(() => expect(screen.getByText('Starting Position')).toBeInTheDocument());

    const e4Btn = screen.getByRole('button', { name: /e4, 50%, 500 games, in repertoire/i });
    const d4Btn = screen.getByRole('button', { name: /d4, 46%, 460 games, not covered/i });
    const c4Btn = screen.getByRole('button', { name: /c4, 4%, 40 games/i });

    expect(e4Btn).toBeInTheDocument();
    expect(d4Btn).toHaveTextContent('Not covered');
    expect(c4Btn).not.toHaveTextContent('Not covered');

    fireEvent.click(d4Btn);
    expect(onPlay).toHaveBeenCalledWith('d2d4');
  });

  it('keeps old rows dimmed while loading next tab and shows 401 guidance', async () => {
    let resolveMasters!: (r: Response) => void;
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            white: 100,
            draws: 0,
            black: 0,
            moves: [{ uci: 'e2e4', san: 'e4', white: 100, draws: 0, black: 0 }],
          }),
          { status: 200 },
        ),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveMasters = resolve;
          }),
      );

    render(<DatabasePanel fen={START_FEN} />);
    await waitFor(() => expect(screen.getByText('e4')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('radio', { name: 'Masters' }));
    // Old row stays rendered and dimmed while new tab loads.
    const list = screen.getByRole('list', { name: 'Database moves' });
    expect(list.className).toContain('dbDimmed');
    expect(screen.getByText('e4')).toBeInTheDocument();

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await act(async () => {
      resolveMasters(new Response('', { status: 401 }));
    });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Settings/i));
  });

  it('shows empty state when database has zero games', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ white: 0, draws: 0, black: 0, moves: [] }), { status: 200 }),
    );
    render(<DatabasePanel fen={START_FEN} />);
    await waitFor(() => expect(screen.getByText(/No games found/i)).toBeInTheDocument());
  });
});
