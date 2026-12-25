"""Picks the app's puzzles from the Lichess puzzle database (CC0, https://database.lichess.org/#puzzles).

  python pick.py <lichess_db_puzzle.csv.zst, or the first few MB of it>

The file is in random order, so its beginning is a fair sample. Needs the packages zstandard and chess.
"""
import collections, csv, io, json, os, random, sys

import chess, zstandard

COUNT = 1000
BANDS = [(700, 1000, 110), (1000, 1200, 150), (1200, 1400, 170), (1400, 1600, 170), (1600, 1800, 150), (1800, 2000, 110), (2000, 2300, 90), (2300, 2800, 50)]
# What a puzzle has to be about. The first ones found name it, so the rarer ideas come first.
IDEAS = ['smotheredMate', 'zugzwang', 'underPromotion', 'interference', 'xRayAttack', 'intermezzo', 'clearance', 'quietMove', 'doubleCheck', 'deflection',
         'attraction', 'capturingDefender', 'trappedPiece', 'skewer', 'discoveredAttack', 'sacrifice', 'backRankMate', 'pin', 'fork', 'defensiveMove',
         'exposedKing', 'advancedPawn', 'promotion', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'kingsideAttack', 'queensideAttack', 'attackingF2F7']
DULL = {'oneMove', 'mateIn1', 'hangingPiece', 'equality'}
OURS = ('Pirc', 'Kings_Indian', 'Modern_Defense', 'Grunfeld', 'Rat_Defense')


def rows(path):
    raw = zstandard.ZstdDecompressor().stream_reader(open(path, 'rb'), read_across_frames=True)
    text = io.TextIOWrapper(raw, encoding='utf8', newline='')
    try:
        yield from csv.DictReader(text)
    except (zstandard.ZstdError, EOFError):
        return


def good(r, popularity=90, plays=700, deviation=90, dull=DULL):
    if None in r.values() or None in r:
        return None   # the last line of a cut file
    themes = set(r['Themes'].split())
    moves = r['Moves'].split()
    if themes & dull or not 4 <= len(moves) <= 12:
        return None   # at least two moves to find
    if int(r['Popularity']) < popularity or int(r['NbPlays']) < plays or int(r['RatingDeviation']) > deviation:
        return None
    ideas = [t for t in IDEAS if t in themes]
    if not ideas:
        return None
    board = chess.Board(r['FEN'])
    for m in moves:
        move = chess.Move.from_uci(m)
        if move not in board.legal_moves:
            return None
        board.push(move)
    phase = next((p for p in ('opening', 'middlegame', 'endgame') if p in themes), 'middlegame')
    return dict(id=r['PuzzleId'], fen=r['FEN'], moves=r['Moves'], rating=int(r['Rating']), themes=ideas[:3] + [phase], idea=ideas[0],
                game=r['GameUrl'].split('lichess.org/')[1], ours=any(o in r['OpeningTags'] for o in OURS), liked=int(r['Popularity']))


def main():
    pool, seen = collections.defaultdict(list), 0
    for r in rows(sys.argv[1]):
        seen += 1
        p = good(r)
        if p:
            band = next((i for i, (lo, hi, _) in enumerate(BANDS) if lo <= p['rating'] < hi), None)
            if band is not None:
                pool[band].append(p)
    print(seen, 'read;', {f'{BANDS[i][0]}+': len(v) for i, v in sorted(pool.items())})
    random.seed(23)
    out = []
    for i, (_, _, want) in enumerate(BANDS):
        # The learner's own openings first, then turn by turn through the ideas, so that no single one fills the set.
        ours = sorted((p for p in pool[i] if p['ours']), key=lambda p: -p['liked'])[:want // 4]
        taken = {p['id'] for p in ours}
        by_idea = collections.defaultdict(list)
        for p in sorted(pool[i], key=lambda p: p['liked']):
            if p['id'] not in taken:
                by_idea[p['idea']].append(p)
        chosen = list(ours)
        while len(chosen) < want and any(by_idea.values()):
            for idea in IDEAS:
                if by_idea[idea] and len(chosen) < want:
                    chosen.append(by_idea[idea].pop())
        out += chosen
    random.shuffle(out)
    assert len(out) >= COUNT and len({p['id'] for p in out}) == len(out), len(out)
    out = out[:COUNT]
    names = sorted({t for p in out for t in p['themes']})
    data = dict(version=1, themes=names, puzzles=[[p['id'], p['fen'], p['moves'], p['rating'], [names.index(t) for t in p['themes']], p['game'], int(p['ours'])] for p in out])
    path = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'puzzles', 'puzzles.json')
    json.dump(data, open(path, 'w', encoding='utf8', newline='\n'), separators=(',', ':'))
    print(len(out), 'written,', os.path.getsize(path) // 1024, 'KB;', sum(p['ours'] for p in out), 'from the learner\'s openings')
    print(collections.Counter(t for p in out for t in p['themes']).most_common())


if __name__ == '__main__':
    main()
