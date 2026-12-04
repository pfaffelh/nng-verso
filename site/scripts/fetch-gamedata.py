#!/usr/bin/env python3
"""Downloads the game data of nng4 from a leangame server (lean4game, its REST API) (by default the Lean Game Server of the
HHU Düsseldorf) into ../nng4/.lake/gamedata, where the site reads it when it is built. So the site
can be built without building nng4 (and Mathlib), and its texts and levels match the game that the
server runs.

The files are written as lean4game's `MakeGame` writes them (`game.json`, `level__<World>__<n>.json`,
`doc__<kind>__<name>.json`), with the theorems also under their former field names (`lemmas`, `lemmaTab`).

Usage: python3 scripts/fetch-gamedata.py [base URL] [target directory]
"""
import json, os, sys, urllib.parse, urllib.request

base = sys.argv[1] if len(sys.argv) > 1 else 'https://adam.math.hhu.de/api/data/leanprover-community/nng4'
target = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'nng4', '.lake', 'gamedata')
os.makedirs(target, exist_ok=True)


RENAME = {'theorems': 'lemmas', 'theoremTab': 'lemmaTab'}


def get(name):
    """`name` is the file name; the API path is derived from it."""
    stem = name.removesuffix('.json')
    if stem.startswith('level__'):
        _, world, level = stem.split('__')
        path = f'level/{world}/{level}'
    elif stem.startswith('doc__'):
        _, kind, item = stem.split('__', 2)
        path = f'doc/{kind.lower()}/{urllib.parse.quote(item)}'
    else:
        path = stem
    with urllib.request.urlopen(f'{base}/{path}', timeout=60) as r:
        data = json.loads(r.read())
    if isinstance(data, dict):
        data = {RENAME.get(k, k): v for k, v in data.items()}
    with open(os.path.join(target, name), 'w') as f:
        json.dump(data, f, ensure_ascii=False)
    return data


game = get('game.json')
inventory = get('inventory.json')
docs = set()
for kind, prefix in [('tactics', 'tactic'), ('lemmas', 'theorem'), ('definitions', 'definition')]:
    docs |= {(prefix, i['name']) for i in inventory.get(kind, [])}
n = 0
for world, size in game['worldSize'].items():
    for level in range(1, size + 1):
        data = get(f'level__{world}__{level}.json')
        n += 1
        for kind, prefix in [('tactics', 'tactic'), ('lemmas', 'theorem'), ('definitions', 'definition')]:
            docs |= {(prefix, i['name']) for i in data.get(kind, [])}
missing = []
for prefix, name in sorted(docs):
    try:
        get(f'doc__{prefix}__{name}.json')
    except Exception:
        missing.append(f'{prefix} {name}')
print(f'{n} levels, {len(docs) - len(missing)} docs from {base}' +
      (f'; not found: {", ".join(missing)}' if missing else ''))
