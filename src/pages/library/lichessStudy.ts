/** Reads a Lichess study by its link. Lichess lets every website read public studies. */

export interface StudyLink { study: string; chapter?: string }
export interface Study {
  pgn: string;
  /** The name of the study, or of the one chapter that was asked for. */
  name: string;
  /** Chapters left out because they are chess variants. */
  variants: number;
}

/** An error whose message is written for the user. */
export class StudyError extends Error {}

const LINK = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/(?:[a-z]{2}\/)?(?:api\/)?study\/(?:embed\/)?([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?(?:\.pgn)?\/?(?:[?#]\S*)?$/;

/** Null when the text is not the address of a study. */
export function readStudyLink(text: string): StudyLink | null {
  const found = LINK.exec(text.trim());
  return found && { study: found[1]!, ...(found[2] && { chapter: found[2] }) };
}
/** One address and nothing else, so certainly no PGN. */
export const isLink = (text: string): boolean => /^(?:https?:\/\/|(?:www\.)?lichess\.org\/)\S+$/i.test(text.trim());

/** A long opening study has about one megabyte. Beyond this the preview would take minutes. */
export const MAX_BYTES = 4 * 1024 * 1024;
/** Lichess writes a long study piece by piece, so only silence counts as a lost connection. */
const SILENCE_MS = 20_000;

export async function fetchStudy({ study, chapter }: StudyLink, signal?: AbortSignal): Promise<Study> {
  const control = new AbortController();
  const stop = () => control.abort();
  signal?.addEventListener('abort', stop, { once: true });
  if (signal?.aborted) stop();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => { clearTimeout(timer); timer = setTimeout(stop, SILENCE_MS); };
  try {
    wait();
    const res = await fetch(`https://lichess.org/api/study/${study}${chapter ? `/${chapter}` : ''}.pgn?clocks=false`, {
      signal: control.signal, headers: { Accept: 'application/x-chess-pgn' }, credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (!res.ok) throw new StudyError(problem(res.status, !!chapter));
    return cleaned(await readText(res, wait), !!chapter);
  } catch (e) {
    if (e instanceof StudyError || signal?.aborted) throw e;
    throw new StudyError(control.signal.aborted ? 'Lichess took too long to answer. Try again in a moment.' : 'Lichess can’t be reached. Check your connection and try again.');
  } finally {
    control.abort();
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

function problem(status: number, chapter: boolean): string {
  if (status === 401 || status === 403) return 'This study is private, or its owner has turned off sharing and export. Ask the owner to change that, or import a PGN file.';
  if (status === 404) return chapter ? 'Lichess has no such study or chapter. Check the link.' : 'Lichess has no study at this address. Check the link.';
  if (status === 429) return 'Lichess is limiting requests right now. Wait a minute and try again.';
  return `Lichess isn’t answering properly right now (error ${status}). Try again in a few minutes.`;
}

async function readText(res: Response, onData: () => void): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    onData();
    size += value.length;
    if (size > MAX_BYTES) throw new StudyError('This study is too large to import at once. Open one chapter on Lichess and paste its link.');
    text += decoder.decode(value, { stream: true });
  }
}

function cleaned(text: string, one: boolean): Study {
  const chapters = text.split(/^(?=\[Event )/m).filter((c) => c.trim());
  const standard = chapters.filter((c) => /^(standard|from position|chess960)$/i.test(header(c, 'Variant') ?? 'standard'));
  if (!chapters.length) throw new StudyError('This study is empty.');
  if (!standard.length) throw new StudyError('This study only has chess variants. Only standard chess can be imported.');
  const [study, chapter] = [header(standard[0]!, 'StudyName'), header(standard[0]!, 'ChapterName')];
  return { pgn: standard.join(''), name: (one && study && chapter ? `${study}: ${chapter}` : study) ?? 'Lichess study', variants: chapters.length - standard.length };
}
const header = (chapter: string, name: string): string | undefined => new RegExp(`^\\[${name} "((?:[^"\\\\]|\\\\.)*)"\\]`, 'm').exec(chapter)?.[1]?.replace(/\\(.)/g, '$1');
