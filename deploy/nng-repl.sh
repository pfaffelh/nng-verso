#!/usr/bin/env bash
# On the server (without root, on lean.mathematik.uni-freiburg.de beside the probability game, whose nginx
# serves the sites): the Natural Number Game in the style of the probability game
# (https://github.com/pfaffelh/nng-verso, branch main) at /nng-repl/, with a bridge of its own
# (repl/bridge.py as the user service nng-repl-bridge, port 8092; the probability game's
# server/nginx.conf passes /nng-repl/lean/ to it); and the same
# site at /nng-hhu/, built with NNG_SERVER=/hhu: it plays against the Lean Game Server of the HHU
# through the proxy /hhu/ (nginx.conf), so that the two can be compared side by side.
#   ~/lean/nng-repl/          nng-verso, branch main, with its submodule nng4 (built: Lean and the game data)
#   ~/lean/sites/nng-repl/    the built site (Lean: our REPL)
#   ~/lean/sites/nng-hhu/     the same site, Lean: the HHU's server
#   ~/lean/nng-repl-allowed.txt, ~/lean/nng-repl-contexts/   the context the bridge accepts, and elaborates ahead
# The REPL is the one of the probability game (~/lean/repl, at the Lean version of its journal); nng4
# must have the same Lean version.
# Usage: ~/lean/nng-repl/deploy/nng-repl.sh   (--start the first time; the first time of all, clone
# the repository into ~/lean/nng-repl)
set -euo pipefail
L=$HOME/lean
export PATH=$HOME/bin:$HOME/.elan/bin:$PATH
N=$L/nng-repl
[ -d $N ] || git clone -q https://github.com/pfaffelh/nng-verso.git $N
# bash reads a script while it runs it: after the update, the rest is done by the new version
if [ -z "${NNG_PULLED:-}" ]; then
  git -C $N fetch -q origin && git -C $N checkout -q -B main origin/main
  NNG_PULLED=1 exec $N/deploy/nng-repl.sh "$@"
fi
git -C $N submodule update -q --init nng4
if [ "$(cat $N/nng4/lean-toolchain)" != "$(cat $L/repl/lean-toolchain)" ]; then
  echo "nng4 ($(cat $N/nng4/lean-toolchain)) and the REPL ($(cat $L/repl/lean-toolchain)) differ in their Lean version" >&2; exit 1
fi
# nng4 (Mathlib from the cache); MakeGame writes the game data, which the site reads
(cd $N/nng4 && lake exe cache get >/dev/null && lake build > $L/sites/build-nng4.log 2>&1) || { grep -E '^error' $L/sites/build-nng4.log | head -20; exit 1; }
(cd $N/site && lake build > $L/sites/build-nng-repl.log 2>&1) || { grep -E '^error' $L/sites/build-nng-repl.log | head -20; exit 1; }
# the site rendered into ~/lean/sites/$1 (replaced as a whole), with the environment given after it
render() {
  local name=$1; shift
  rm -rf $N/site/_out/html-multi && (cd $N/site && env "$@" lake exe nng-site > /dev/null)
  rm -rf $L/sites/$name.new && cp -r $N/site/_out/html-multi $L/sites/$name.new
  rm -rf $L/sites/$name.old && { [ -d $L/sites/$name ] && mv $L/sites/$name $L/sites/$name.old || true; } && mv $L/sites/$name.new $L/sites/$name && rm -rf $L/sites/$name.old
}
render nng-repl NNG_SERVER=
render nng-hhu NNG_SERVER=/hhu NNG_GAME=leanprover-community/nng4
ctx=$N/site/NNGSite/context.lean
sha256sum $ctx > $L/nng-repl-allowed.txt
rm -rf $L/nng-repl-contexts && mkdir -p $L/nng-repl-contexts && cp $ctx $L/nng-repl-contexts/$(sha256sum $ctx | cut -c1-16).lean

mkdir -p ~/.config/systemd/user && cp $N/deploy/nng-repl-bridge.service ~/.config/systemd/user/
systemctl --user daemon-reload
stamp=$(cat $L/nng-repl-allowed.txt $N/repl/bridge.py $N/deploy/nng-repl-bridge.service $L/repl/.lake/build/bin/repl | sha256sum)-$(git -C $N/nng4 rev-parse HEAD)
if [ "${1:-}" = --start ]; then
  systemctl --user enable nng-repl-bridge && systemctl --user restart nng-repl-bridge && echo "$stamp" > $L/nng-repl-bridge.stamp
elif [ "$stamp" != "$(cat $L/nng-repl-bridge.stamp 2>/dev/null)" ]; then
  systemctl --user restart nng-repl-bridge && echo "$stamp" > $L/nng-repl-bridge.stamp
else
  echo "bridge unchanged: not restarted"
fi
systemctl --user --no-pager status nng-repl-bridge | grep -E '●|Active' || true
