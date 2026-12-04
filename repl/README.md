# The Natural Number Game on the Lean REPL

nng-verso can play nng4 against the [Lean REPL](https://github.com/leanprover-community/repl) instead
of lean4game's server: live at <https://lean.mathematik.uni-freiburg.de/nng-repl/>, beside the same
site against the Lean Game Server of the HHU at <https://lean.mathematik.uni-freiburg.de/nng-hhu/>.

## The idea

lean4game starts a Lean server per player, which loads the game (about 1.7 GB each on our test
server, see below). The REPL instead keeps the game loaded once, in one process, and plays moves
(tactics) on proof states: each player costs a few MB. The REPL knows nothing of games; the rules of a
level (which tactics and theorems it allows) are the frontend's, the backend is only Lean.

```
browser (site/NNGSite/game.js)  --HTTP-->  repl/bridge.py  --JSON lines-->  REPL processes (import Game)
```

## The pieces

* **`repl/bridge.py`**: an HTTP server (Python standard library only) in front of a pool of REPL
  processes. `/start` takes a context and a statement (`example … := by sorry`) and gives the start
  state, `/step` plays a tactic on a state, `/check` plays a whole proof line by line and answers in
  the form of lean4game's former `Game.getProofState` (steps with goals, diagnostics, `completed`);
  answers are cached, so a proof checked again costs nothing. For a public server: each REPL in a
  bubblewrap sandbox (no network, read-only files), a time limit per request, a memory limit per
  process (restarted when it grows), only the contexts listed in `ALLOWED`, contexts elaborated ahead
  (`WARM`). The settings are at the top of the file. (The same file as `server/bridge.py` of the
  [probability game](https://github.com/pfaffelh/probability-game), which uses it too; it is developed
  there.)
* **`site/NNGSite/context.lean`**: the context of every level (after `import Game`): `namespace
  MyNat`, and two tactics the bridge calls after a proof: `game_hovers` (the goals as tagged text with
  what hovering over each part shows: type, explicit form, docstring; as VS Code's infoview) and
  `game_hints` (lean4game's hints of the level that match the goals now, with the player's names).
* **`site/NNGSite/game.js`**: the client. With the REPL it sends `/start` and `/check` to `lean/`
  beside the site; built with `NNG_SERVER` (and `NNG_GAME`) it talks to a leangame server instead (its
  REST API). The levels, texts and inventories come from nng4's game data (`nng4/.lake/gamedata`,
  written by `lake build` in nng4), rendered by Verso (`site/`).
* **`deploy/`**: how it runs on lean.mathematik.uni-freiburg.de: `nng-repl.sh` builds nng4 and both
  sites and (re)starts the bridge, `nng-repl-bridge.service` is the bridge as a systemd user service
  (one REPL, at most 4 GB). nginx (in the probability game's `server/nginx.conf`) serves the sites and
  passes `/nng-repl/lean/` to the bridge and `/hhu/` to the HHU's server.

## Running it locally

```bash
# nng4 and the REPL at the same Lean version (here v4.36.0)
git submodule update --init nng4 && (cd nng4 && lake exe cache get && lake build)
git clone --branch v4.36.0 https://github.com/leanprover-community/repl ~/repl && (cd ~/repl && lake build)

# the bridge, in nng4 (so that the REPL finds the game), on port 8092
cd nng4 && BASE="import Game" REPL=~/repl/.lake/build/bin/repl python3 -I ../repl/bridge.py 8092

# the site (another shell): built, then served, e.g. with python3 -m http.server in site/_out/html-multi
cd site && lake build && lake exe nng-site
```

`tests/e2e/play.mjs` plays all 79 levels with nng4's sample proofs against it
(`BASE=… BACKEND=http://127.0.0.1:8092 node tests/e2e/play.mjs`).

The protocol, by hand:

```bash
curl -s localhost:8092/start -d '{"context": "namespace MyNat", "statement": "example (x q : ℕ) : 37 * x + q = 37 * x + q"}'
# → {"session": "…", "state": {"id": 0, "goals": ["x q : ℕ\n⊢ 37 * x + q = 37 * x + q"], "solved": false}}
curl -s localhost:8092/check -d '{"session": "…", "proof": "rfl", "hovers": true}'
```

(With `ALLOWED` set, a context must be listed by its SHA-256; without it, any context is accepted.)

## Measurement (2026-10-19, a laptop)

`python3 -I load.py 200` in `nng4`: one REPL process, 200 "players" who each open Tutorial level 2
and play `rw [h]`, `rfl`.

| | |
|---|---|
| loading the game (`import`) | 1.5 s, 1.1 GB |
| 200 players, each with a solved level | 1.14 GB in all (+30 MB) |
| opening a level | 12 ms (median) |
| a move (`rw [h]`, `rfl`) | 1–2 ms |

lean4game starts a Lean process per player (about 1.7 GB each on our test server). With the REPL
the players share the loaded game, and another player costs next to nothing.

That was a first measurement with Lean v4.23.0 (`load.py`). On the server now, the bridge with nng4 and
one REPL takes about 560 MB.
