"""Picks puzzles for each shipped opening from the Lichess puzzle database (CC0, https://database.lichess.org/#puzzles).

  python openings.py <lichess_db_puzzle.csv.zst, or the first 70 MB of it> <games.jsonl>

A tag says roughly which opening a game was. To be sure, the game itself is fetched from Lichess (kept in games.jsonl for the
next run) and replayed: a puzzle belongs to an opening only when its game went through that opening before the puzzle began, and
when the solver has the learner's colour. Needs the packages zstandard and chess.
"""
import collections, itertools, json, os, random, re, sys, time, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import chess

from pick import DULL, good, rows

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src')
WANT, ENOUGH = 45, 30
# Puzzles are taken from these in turn, so every opening has easy and hard ones.
BANDS = [(600, 1000), (1000, 1300), (1300, 1550), (1550, 1800), (1800, 2800)]
OPENING_PLIES = 24
ROUND = 100
# For an opening with too few: a little less liked, or played less often.
RELAXED = dict(popularity=80, plays=150, deviation=100, dull=DULL - {'equality'})

SICILIAN = '^Sicilian_Defense'
# Opening: (tags to look at, ways to be sure). A way is a list of moves whose position the game has to reach, or, after an @, pieces that
# have to stand there together at some moment: "Pd4" a white pawn, "nf6" a black knight, ".c7" no pawn. No way at all means the catalogue's moves.
OPENINGS = {
    'black-pirc-kid': ('^(Pirc|Kings_Indian|Old_Indian|East_Indian|Modern|Rat)_Defense|^(Indian_Defense|Queens_Pawn_Game|English_Opening|Zukertort_Opening|Trompowsky|Torre|London)', ['@ pc7 pd6 pe7 pg6 nf6']),
    'italian': ('^Italian_Game', []),
    'ruy-lopez': ('^Ruy_Lopez', []),
    'scotch': ('^Scotch_Game', []),
    'vienna': ('^Vienna_|^Bishops_Opening_Vienna', []),
    'kings-gambit': ('^Kings_Gambit', []),
    'alapin': (SICILIAN + '_.*Alapin', []),
    'french-advance': ('^French_Defense_Advance', []),
    'caro-advance': ('^Caro-Kann_Defense_Advance', []),
    'queens-gambit': ('^(Queens_Gambit|Slav_Defense|Semi-Slav|Tarrasch_Defense)', []),
    'london': ('London', ['@ Pc2 Pd4 Pe3 Bf4 Nb1']),
    'catalan': ('^Catalan', ['@ Pc4 Pd4 Pg3 pd5 pe6 nf6']),
    'english': ('^English_Opening', []),
    'fried-liver': ('Two_Knights_Defense', []),
    'evans-gambit': ('Evans_Gambit', []),
    'scotch-gambit': ('Scotch_Gambit|Haxo|Italian_Game_Two_Knights', []),
    'four-knights': ('^(Four_Knights_Game|Scotch_Game)', ['e4 e5 Nf3 Nc6 Nc3 Nf6 d4', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nc3']),
    'bishops-opening': ('^Bishops_Opening|^Vienna_|^Italian_Game', []),
    'open-sicilian': (SICILIAN, ['@ Nd4 Pe4 Pc2 .d2 .c7 .c5']),
    'grand-prix': (SICILIAN + '_(Grand_Prix|Closed|McDonnell)', ['@ Pe4 Pf4 Nc3 pc5 Pg2 .d4']),
    'smith-morra': (SICILIAN + '_Smith-Morra', []),
    'french-nc3': ('^French_Defense_(Winawer|Classical|Rubinstein|Steinitz|Paulsen|Burn|Ma?cCutcheon|Alekhine-Chatard)', []),
    'french-tarrasch': ('^French_Defense_(Tarrasch|Rubinstein)', []),
    'caro-classical': ('^Caro-Kann_Defense_(Main_Line|Classical|Karpov|Tartakower|Bronstein|Campomanes|Gurgenidze|Finnish|Modern|Alekhine|von_Hennig|Rasa)', ['e4 c6 d4 d5 Nc3', 'e4 c6 d4 d5 Nd2 dxe4 Nxe4']),
    'caro-panov': ('^Caro-Kann_Defense_.*Panov', []),
    'e4-others': ('^(Scandinavian|Pirc|Modern|Alekhine|Nimzowitsch|Owen)_Defense', ['e4 d5 exd5', 'e4 d6 d4', 'e4 g6 d4', 'e4 Nf6 e5', 'e4 Nc6 d4', 'e4 b6 d4']),
    'indian-defences': ('Indian_Defense|^(Grunfeld|Neo-Grunfeld|Benoni_Defense|Benko|Bogo)', []),
    'jobava-london': ('Jobava|Veresov|Chigorin', ['@ Pc2 Pd4 Nc3 Bf4']),
    'trompowsky': ('^Trompowsky', []),
    'colle': ('Colle|^Queens_Pawn_Game_Zukertort|^Indian_Defense_Knights', ['@ Pd4 Pe3 Nf3 Bd3 Bc1 Pc3 pd5', '@ Pd4 Pe3 Nf3 Bd3 Bc1 Pc2 pd5']),
    'reti': ('^(Reti|Zukertort|English)_Opening', []),
    'kings-indian-attack': ('Kings_Indian_Attack|^(Reti|Hungarian)_Opening', ['@ Pc2 Pd3 Pg3 Nf3 Bg2']),
    'rossolimo': (SICILIAN + '_(Nyezhmetdinov|Rossolimo|Moscow|Canal)', ['e4 c5 Nf3 Nc6 Bb5', 'e4 c5 Nf3 d6 Bb5+']),
    'closed-sicilian': (SICILIAN + '_Closed', []),
    'caro-fantasy': ('^Caro-Kann_Defense_(Maroczy|Fantasy)', []),
    'torre-attack': ('Torre', ['@ Pd4 Nf3 Bg5 nf6 Pc2', '@ Pd4 Nf3 Bg5 nf6 Pc3']),
    'najdorf': (SICILIAN + '_Najdorf', []),
    'dragon': (SICILIAN + '_(Accelerated_)?Dragon', ['@ Nd4 Nc3 Pe4 Pc2 pd6 pg6 nf6 .c7 .c5']),
    'caro-kann': ('^Caro-Kann_Defense', []),
    'french': ('^French_Defense', []),
    'scandinavian': ('^Scandinavian_Defense', []),
    'open-games': ('^(Italian_Game|Ruy_Lopez|Scotch_Game|Four_Knights|Vienna|Kings_Gambit|Bishops_Opening|Danish|Center_Game|Ponziani|Kings_Pawn_Game)', []),
    'petrov': ('^(Russian_Game|Petrovs_Defense)', []),
    'queens-gambit-declined': ('^Queens_Gambit_Declined', ['@ Pc4 Pd4 pc7 pd5 pe6']),
    'slav': ('^Slav_Defense', ['@ Pc4 Pd4 pc6 pd5 pe7']),
    'nimzo-indian': ('^Nimzo-Indian', ['@ Pc4 Pd4 Nc3 bb4 nf6 pe6']),
    'grunfeld': ('Grunfeld_Defense', ['@ Pc4 Pd4 nf6 pg6 pd5']),
    'dutch': ('^Dutch_Defense', ['@ Pd4 pf5 pg6 nf6', 'd4 f5 Bg5', 'd4 f5 Nc3', 'd4 f5 e4']),
    'benko': ('^Benko', ['@ Pc4 Pd5 pb5 pc5 nf6']),
    'sveshnikov': (SICILIAN + '_(Lasker-Pelikan|Sveshnikov)', []),
    'accelerated-dragon': (SICILIAN + '_(Hyper)?[Aa]ccelerated', []),
    'classical-sicilian': (SICILIAN + '_(Classical|Richter|Sozin|Boleslavsky)', []),
    'scheveningen': (SICILIAN + '_(Scheveningen|Keres)', ['@ Nd4 Nc3 Pe4 Pc2 pd6 pe6 nf6 pa7 .c7 .c5']),
    'taimanov': (SICILIAN + '_(Taimanov|Paulsen)', ['@ Nd4 Pe4 pe6 pd7 nc6 .c7 .c5 Pc2', '@ Nd4 Pe4 pe6 pd7 nc6 .c7 .c5 Pc4']),
    'kan': (SICILIAN + '_Kan', []),
    'alekhine': ('^Alekhine_Defense', []),
    'modern': ('^Modern_Defense', ['@ pg6 bg7 ng8 pc7 pe7']),
    'philidor': ('^Philidor_Defense', ['@ Pe4 Nf3 pe5 pd6 pc7 pf7 .c4']),
    'berlin': ('^Ruy_Lopez.*Berlin', []),
    'marshall': ('^Ruy_Lopez_(Marshall|Closed|Morphy)', ['@ Pe4 pa6 pe5 nc6 nf6 be7 .d2', '@ Pe4 pa6 pe5 nc6 nf6 be7 Pd2']),
    'winawer': ('^French_Defense_Winawer', []),
    'kings-indian': ('^Kings_Indian_Defense', ['@ Pc4 Pd4 pd6 pg6 nf6 bg7']),
    'semi-slav': ('^Semi-Slav', ['@ Pc4 Pd4 pc6 pd5 pe6 nf6']),
    'queens-gambit-accepted': ('^Queens_Gambit_Accepted', []),
    'tarrasch-defence': ('Tarrasch_Defense', ['@ Pc4 Pd4 pc5 pd5 pe6']),
    'queens-indian': ('Queens_Indian', ['@ Pc4 Pd4 Nf3 pb6 pe6 nf6']),
    'bogo-indian': ('^Bogo', ['d4 Nf6 c4 e6 Nf3 Bb4+']),
    'modern-benoni': ('^Benoni_Defense', []),
    'budapest': ('Budapest', []),
    'stonewall': ('^Dutch_Defense', ['@ Pd4 pd5 pe6 pf5']),
    'against-the-english': ('^(English|Zukertort|Reti)_Opening|^Kings_Indian_Attack', ['c4 e5', 'Nf3 d5']),
    'two-knights': ('^Italian_Game_Two_Knights', []),
    'open-ruy-lopez': ('^Ruy_Lopez_(Open|Morphy)', []),
    'ragozin': ('Ragozin|^Queens_Gambit_Declined_Three_Knights|^Nimzo-Indian', ['@ Pc4 Pd4 Nc3 Nf3 pd5 pe6 bb4 nf6']),
}


def replay(moves):
    """Every position of a game from its first move on."""
    board = chess.Board()
    for san in moves:
        board.push_san(san)
        yield board


def test_of(way, moves):
    if not way.startswith('@'):
        *_, goal = (b.epd() for b in replay(way.split() if way else moves))
        return lambda b: b.epd() == goal
    parts = way[1:].split()
    pieces = [(chess.parse_square(p[1:]), chess.Piece.from_symbol(p[0])) for p in parts if p[0] != '.']
    empty = [chess.parse_square(p[1:]) for p in parts if p[0] == '.']

    def stands(b):
        return all(b.piece_at(s) == piece for s, piece in pieces) and all(b.piece_type_at(s) != chess.PAWN for s in empty)
    return stands


def fetch(ids, path):
    """The moves of the games, 300 at a time, as the Lichess API allows without an account."""
    held = {}
    if os.path.exists(path):
        for line in open(path, encoding='utf8'):
            g = json.loads(line)
            held[g['id']] = g['moves'].split()
    missing = [i for i in ids if i not in held]
    print(len(missing), 'games to fetch', flush=True)
    with open(path, 'a', encoding='utf8') as out:
        for at in range(0, len(missing), 300):
            ask = urllib.request.Request('https://lichess.org/api/games/export/_ids?tags=false', data=','.join(missing[at:at + 300]).encode(), headers={'Accept': 'application/x-ndjson', 'Content-Type': 'text/plain'})
            for attempt in range(4):
                try:
                    with urllib.request.urlopen(ask, timeout=60) as answer:
                        got = [json.loads(line) for line in answer]
                    break
                except OSError as problem:
                    print('again:', problem, flush=True)
                    time.sleep(20 * (attempt + 1))
            else:
                raise SystemExit('Lichess did not answer. Run this again later: what was fetched is kept.')
            for g in got:
                if g.get('variant') == 'standard' and 'initialFen' not in g:
                    out.write(json.dumps(dict(id=g['id'], moves=g['moves'])) + '\n')
                    held[g['id']] = g['moves'].split()
            out.flush()
            time.sleep(2)
    return held


def game_of(p):
    """Its id, and how many moves had been played when the puzzle begins."""
    path, ply = p['game'].split('#')
    return path.split('/')[1], int(ply)


def came_from(p, games, tests):
    id, ply = game_of(p)
    if id not in games:
        return False
    found = False
    board = None
    for board in replay(games[id][:ply - 1]):
        found = found or board.ply() <= OPENING_PLIES and any(test(board) for test in tests)
    # The position has to be the puzzle's own, or the game isn't the right one.
    return found and board.fen().split()[:2] == p['fen'].split()[:2]


def in_turn(pool):
    """The best liked of each band, then the second best of each, and so on."""
    liked = sorted(pool, key=lambda p: (p['tier'], -p['liked'], p['id']))
    bands = [[p for p in liked if low <= p['rating'] < high] for low, high in BANDS]
    return [p for row in itertools.zip_longest(*bands) for p in row if p]


def choose(pool, want):
    out, used = [], set()
    for p in in_turn(pool):
        # The same trap from another game teaches nothing new.
        if len(out) < want and not {p['at'], p['moves']} & used:
            used |= {p['at'], p['moves']}
            out.append(p)
    return out


def main():
    catalogue = {o['id']: o for o in json.load(open(os.path.join(ROOT, 'content', 'catalogue.json'), encoding='utf8'))}
    assert set(catalogue) == set(OPENINGS), set(catalogue) ^ set(OPENINGS)
    first = {p[0] for p in json.load(open(os.path.join(ROOT, 'puzzles', 'puzzles.json'), encoding='utf8'))['puzzles']}
    wanted = [(id, catalogue[id]['color'] == 'white', re.compile(tags), [test_of(w, catalogue[id]['moves']) for w in ways or ['']]) for id, (tags, ways) in OPENINGS.items()]

    pools, seen = collections.defaultdict(list), 0
    for r in rows(sys.argv[1]):
        seen += 1
        if not r['OpeningTags'] or r['PuzzleId'] in first:
            continue
        strict = good(r)
        p = strict or good(r, **RELAXED)
        if not p or not BANDS[0][0] <= p['rating'] < BANDS[-1][1]:
            continue
        p['tier'] = 0 if strict else 1
        p['at'] = r['FEN'].split()[0]
        white = r['FEN'].split()[1] == 'b'   # the opponent moves first
        for id, side, tags, _ in wanted:
            if side == white and any(tags.search(t) for t in r['OpeningTags'].split()):
                pools[id].append(p)
    print(seen, 'read;', {i: len(pools[i]) for i in OPENINGS}, flush=True)

    # Games are fetched a round at a time until an opening has enough to choose from or none are left.
    queue, fits = {id: in_turn(pools[id]) for id in OPENINGS}, collections.defaultdict(list)
    while any(queue.values()):
        now = {id: queue[id][:ROUND] for id in OPENINGS}
        games = fetch(list(dict.fromkeys(game_of(p)[0] for part in now.values() for p in part)), sys.argv[2])
        for id, _, _, tests in wanted:
            fits[id] += [p for p in now[id] if came_from(p, games, tests)]
            queue[id] = [] if len(choose(fits[id], WANT)) == WANT else queue[id][ROUND:]

    out, counts = {}, {}
    for id in OPENINGS:
        chosen = choose([p for p in fits[id] if not p['tier']], WANT)
        if len(chosen) < ENOUGH:
            chosen = choose(fits[id], ENOUGH)
        counts[id] = len(chosen)
        for p in chosen:
            out.setdefault(p['id'], (p, []))[1].append(id)
    ids = list(OPENINGS)
    names = sorted({t for p, _ in out.values() for t in p['themes']})
    puzzles = [[p['id'], p['fen'], p['moves'], p['rating'], [names.index(t) for t in p['themes']], p['game'], [ids.index(i) for i in of]] for p, of in sorted(out.values(), key=lambda x: x[0]['id'])]
    for name, data in ('openings.json', dict(version=1, themes=names, openings=ids, puzzles=puzzles)), ('openingCounts.json', {k: n for k, n in counts.items() if n}):
        path = os.path.join(ROOT, 'puzzles', name)
        json.dump(data, open(path, 'w', encoding='utf8', newline='\n'), separators=(',', ':'))
        print(name, os.path.getsize(path) // 1024, 'KB')
    print(len(out), 'puzzles;', counts)
    print('fewer than 15:', {k: n for k, n in counts.items() if n < 15})


if __name__ == '__main__':
    main()
