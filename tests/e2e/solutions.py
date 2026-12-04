#!/usr/bin/env python3
"""The sample proofs of nng4's levels (the proofs of their `Statement`s, without `Hint`s and
`Branch`es), one tactic per line as the game takes them, into solutions.json: {World: {level: [lines]}}.
Usage: python3 tests/e2e/solutions.py"""
import json, re
from pathlib import Path
here = Path(__file__).resolve().parent
levels = here.parent.parent / 'nng4' / 'Game' / 'Levels'
game = json.loads((here.parent.parent / 'nng4' / '.lake' / 'gamedata' / 'game.json').read_text())
out = {}
for world in game['worldSize']:
    out[world] = {}
for f in sorted(f for w in out for f in (levels / w).glob('L*.lean')):
    src = f.read_text()
    w = re.search(r'^World "([^"]+)"', src, re.M); n = re.search(r'^Level (\d+)', src, re.M)
    if not w or not n or w.group(1) not in out or int(n.group(1)) > game['worldSize'][w.group(1)]:
        continue
    m = re.search(r'^Statement\b.*?:= by[ \t]*\n(.*?)(?=^\S|\Z)', src, re.M | re.S)
    if not m:
        continue
    body = re.sub(r'Hint\s*(\([^)]*\)\s*)?"(?:[^"\\]|\\.)*"', '', m.group(1), flags=re.S)
    lines, skip = [], None
    for l in body.split('\n'):
        if not l.strip():
            continue
        ind = len(l) - len(l.lstrip())
        if skip is not None and ind > skip:
            continue
        skip = None
        t = l.strip()
        if t == 'Branch':
            skip = ind; continue
        t = re.sub(r'^·\s*', '', t)
        if t.startswith('--') or not t:
            continue
        lines.append(t)
    out[w.group(1)][int(n.group(1))] = lines
(here / 'solutions.json').write_text(json.dumps(out, ensure_ascii=False, indent=1))
print({w: len(v) for w, v in out.items()}, sum(len(v) for v in out.values()))
