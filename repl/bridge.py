"""A backend for proof games on the Lean REPL: Lean gets a context and a statement, and plays moves
(tactics) on proof states. The rules of a game (which tactics and theorems are allowed, hints) are
the frontend's business.

Copied from nng-verso (repl/bridge.py, ee6210b) and grown for a public server: a pool of REPL
processes, each in a sandbox, with a time limit per request and a limit on memory.

    cd ~/lean/journal && BASE="import Journal.Notes.RandDoUnbundled" \
      REPL=~/lean/repl/.lake/build/bin/repl python3 -I bridge.py [port]      (default port 8091)

GET  /health                                             → {"repls", "of", "sessions"}; 503 when no REPL runs

POST /start {"context": "open ProbGame", "statement": "example (p : I) : … = …"}
                                                         → {"session", "state": {"id", "goals", "solved"}}
POST /event {"id", "ev", "world", "level", …}             → 204: what a player did (game.js, track), appended to EVENTS
                                                          with `pref`, the browser's first language (only `fr` of
                                                          `fr-CH,fr;q=0.9`), as the statistics of lean4game have it
POST /check {"session", "proof": "rw [h]\nrfl"}         → the proof state as lean4game's Game.getProofState
                                                           gives it (steps, diagnostics, completed)
                                                           with "hovers": true, the last step also has "hovers": its goals
                                                           as tagged text, with what hovering over each part shows (type,
                                                           explicit form, docstring; by the tactic `game_hovers` of the context)
                                                           with "info": "<tactic>" (one of the context that writes JSON in an info
                                                           message), the last step also has "info": that JSON

Settings (environment):
  BASE       what each REPL loads first (default `import Game`)
  REPL       the REPL binary
  POOL       the number of REPL processes (default 1); a session stays with its process
  TIMEOUT    seconds Lean may take for one request (default 30); then the process is restarted
  MEMORY_GB  a process above this is killed and restarted (default 6); above half of it, it is
             restarted when it is idle, since a REPL keeps every state it has made
  SANDBOX=1  each REPL runs in bubblewrap: no network, the file system read-only and only the
             toolchain, the project and the REPL visible, so that Lean code from visitors (`#eval`
             with IO) can neither reach out nor read the home directory.
             Without it (a developer's machine) only pages of this machine may ask: a request from
             a page elsewhere on the web (its Origin) is refused, since Lean code runs unguarded
  ALLOWED    a file with a SHA-256 of an accepted context per line (`sha256sum Lean/*.lean`);
             without it, any context
  EVENTS     a file to which POST /event appends what players do (one JSON object a line, with the
             time; no address), for server/stats.py; without it, events are dropped
  WARM       a folder of contexts (*.lean): each process elaborates them after its start, in the
             background, so that the first player of a context does not wait for it (some seconds)
  ORIGINS    the pages that may ask, as origins separated by spaces (`https://lean.mathematik.uni-freiburg.de`):
             a request from another site's page is refused (a browser sends the Origin with every
             request to another site). A request without an Origin passes: a script can claim any
             Origin, so this keeps out other web pages, not determined people. Without it, as before
             (with SANDBOX any page)
  SERVERSTATS a file to which the server appends one line a minute: its requests (outcomes, times),
             restarts, memory, CPU, and how many players there are; for serverstats.py

Lean gets each proof as one command (`<statement> := by` and its lines, the REPL's command mode), and
the goals after each line come from Lean's info tree; the REPL's tactic mode (experimental) is not used.
A session keeps no state in its process, so a restarted process loses nothing (its contexts are
elaborated again).
"""
import contextlib, hashlib, json, os, queue, re, signal, subprocess, sys, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPL = os.path.expanduser(os.environ.get('REPL', '~/lean/repl/.lake/build/bin/repl'))
BASE = os.environ.get('BASE', 'import Game')
POOL = int(os.environ.get('POOL', '1'))
TIMEOUT = float(os.environ.get('TIMEOUT', '30'))
MEMORY = float(os.environ.get('MEMORY_GB', '6')) * 2**30
SANDBOX = os.environ.get('SANDBOX') == '1'
ORIGINS = set(os.environ.get('ORIGINS', '').split())
# the contexts this server accepts (SHA-256 of their text, one per line); without the file, any
ALLOWED = ({l.split()[0] for l in Path(os.environ['ALLOWED']).read_text().splitlines() if l.strip() and not l.startswith('#')}
           if os.environ.get('ALLOWED') else None)
WARM = Path(os.environ['WARM']) if os.environ.get('WARM') else None
QUEUE = 8          # requests waiting for one process; beyond that the server is busy
WAIT = 30          # seconds a request waits for its process; beyond that the server is busy, too
BUDGET = 2 * TIMEOUT  # seconds for one request with all its lines; then it ends (asked again, it goes on)
BODY = 256 * 1024   # the largest request (the context, Lean/Rules.lean, is sent with each start: 64 KB since 2026-12-10)
LINES = 300        # the longest proof, in lines (what is kept of a proof grows with the square of it)
RUNS = 400         # the proofs kept for one session; beyond that they are forgotten, and asked again
SESSIONS = 20000   # the sessions kept; beyond that the oldest go
# a page of this machine (its Origin), for a bridge without SANDBOX
LOCAL = re.compile(r'^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$')
EVENTS = Path(os.path.expanduser(os.environ['EVENTS'])) if os.environ.get('EVENTS') else None
events_lock = threading.Lock()
# What the server does, per minute, for comparing it with lean4game's server (serverstats.py): requests
# and their outcomes, how long they took and waited for a process, restarts, memory and CPU, and how many
# players there are; nothing about a single player (the ids of the events are kept only to count them,
# for 5 minutes, in memory).
SERVERSTATS = Path(os.path.expanduser(os.environ['SERVERSTATS'])) if os.environ.get('SERVERSTATS') else None
BUCKETS = (50, 100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000)  # ms: a time counts for the first bucket it is below


def bucket(ms):
    return next((k for k, b in enumerate(BUCKETS) if ms < b), len(BUCKETS))


class Load:
    def __init__(self):
        self.lock = threading.Lock()
        self.seen = {}  # the id of a player (of the events) -> when last seen
        self.cgroup = None
        with contextlib.suppress(OSError, IndexError):
            self.cgroup = Path('/sys/fs/cgroup') / Path('/proc/self/cgroup').read_text().split('\n')[0].split('::', 1)[1].lstrip('/')
        self.reset()

    def reset(self):
        self.requests = {}  # path -> outcome -> count
        self.ms = {}  # path -> counts per bucket
        self.ms_sum, self.ms_max = {}, {}
        self.waits = [0] * (len(BUCKETS) + 1)
        self.restarts = self.kills = 0
        self.repl_max = self.service_max = 0

    def request(self, path, outcome, ms):
        with self.lock:
            self.requests.setdefault(path, {}).setdefault(outcome, 0)
            self.requests[path][outcome] += 1
            if outcome == 'busy':  # (refused at once: not a time Lean took)
                return
            self.ms.setdefault(path, [0] * (len(BUCKETS) + 1))[bucket(ms)] += 1
            self.ms_sum[path] = self.ms_sum.get(path, 0) + round(ms)
            self.ms_max[path] = max(self.ms_max.get(path, 0), round(ms))

    def waited(self, secs):
        with self.lock:
            self.waits[bucket(secs * 1000)] += 1

    def restart(self):
        with self.lock:
            self.restarts += 1

    def kill(self):
        with self.lock:
            self.kills += 1

    def player(self, pid):
        with self.lock:
            self.seen[pid] = time.time()

    def read(self, name):
        with contextlib.suppress(OSError, TypeError):
            return (self.cgroup / name).read_text()
        return None

    def usage(self):
        """The memory of the service (bridge and REPLs, its cgroup) in bytes, and its CPU time in s."""
        mem = self.read('memory.current')
        cpu = re.search(r'usage_usec (\d+)', self.read('cpu.stat') or '')
        return (int(mem) if mem else None), (int(cpu[1]) / 1e6 if cpu else None)

    def run(self):
        """Every 5 seconds the memory, every minute one line."""
        _, cpu0 = self.usage()
        t0 = time.time()
        while True:
            for _ in range(12):
                time.sleep(5)
                repl = sum(w.rss() for w in list(workers) if w.p)
                service, _ = self.usage()
                with self.lock:
                    self.repl_max = max(self.repl_max, repl)
                    self.service_max = max(self.service_max, service or 0)
            service, cpu = self.usage()
            t = time.time()
            meminfo = dict(re.findall(r'(\w+):\s+(\d+)', Path('/proc/meminfo').read_text()))
            with self.lock:
                self.seen = {p: s for p, s in self.seen.items() if t - s < 300}
                line = {
                    't': int(t), 'requests': self.requests, 'ms': self.ms, 'msSum': self.ms_sum, 'msMax': self.ms_max,
                    'wait': self.waits, 'restarts': self.restarts, 'kills': self.kills,
                    'players': len(self.seen), 'sessions': sum(1 for s in list(sessions.values()) if t - s.used < 300),
                    'repls': len(workers), 'replGb': round(repl / 2**30, 2), 'replGbMax': round(self.repl_max / 2**30, 2),
                    'serviceGb': round((service or 0) / 2**30, 2), 'serviceGbMax': round(self.service_max / 2**30, 2),
                    'cpu': round((cpu - cpu0) / (t - t0), 3) if cpu is not None and cpu0 is not None else None,
                    'machineMemory': round(1 - int(meminfo['MemAvailable']) / int(meminfo['MemTotal']), 3),
                    'load1': round(os.getloadavg()[0], 2),
                }
                self.reset()
            cpu0, t0 = cpu, t
            with contextlib.suppress(OSError), SERVERSTATS.open('a') as f:
                f.write(json.dumps(line) + '\n')


load = Load()


# the fields of an event, and what each may be
EVENT_FIELDS = {
    'id': lambda v: isinstance(v, str) and re.fullmatch(r'[0-9a-f]{16,32}', v),
    'ev': lambda v: v in ('open', 'time', 'board', 'solved', 'line', 'wrong', 'tips'),
    'world': lambda v: isinstance(v, str) and re.fullmatch(r'[\w-]{1,60}', v),
    'level': lambda v: isinstance(v, int) and 0 <= v <= 200,
    'lang': lambda v: v in ('en', 'de'),
    'secs': lambda v: isinstance(v, int) and 0 <= v <= 86400,
    'done': lambda v: isinstance(v, bool), 'ok': lambda v: isinstance(v, bool),
    'view': lambda v: v in ('board', 'proof'),
    'tac': lambda v: isinstance(v, str) and len(v) <= 120, 'msg': lambda v: isinstance(v, str) and len(v) <= 200,
}


def preferred_language(header):
    """The primary language of the browser's first language in `Accept-Language`, e.g. `fr` for
    `fr-CH,fr;q=0.9,en;q=0.8`, or `unknown`: as lean4game's statistics (server/src/stats.ts there)."""
    ranked = []
    for n, part in enumerate((header or '').split(',')):
        tag, _, q = part.strip().partition(';q=')
        try:
            weight = float(q) if q else 1.0
        except ValueError:
            weight = 0.0
        if tag and tag != '*' and weight > 0:
            ranked.append((-weight, n, tag))
    if not ranked:
        return 'unknown'
    primary = min(ranked)[2].split('-')[0]
    return primary.lower() if re.fullmatch(r'[A-Za-z]{2,3}', primary) else 'unknown'


def event(raw, languages=''):
    """Appends one event of a player to EVENTS: only the known fields, each as it may be, and the
    browser's first language from `languages` (the header Accept-Language)."""
    if not EVENTS:
        return
    req = json.loads(raw)
    if not isinstance(req, dict) or not all(k in req for k in ('id', 'ev', 'world', 'level')):
        return
    ev = {'t': int(time.time())} | {k: v for k, v in req.items() if k in EVENT_FIELDS and EVENT_FIELDS[k](v)}
    if not all(k in ev for k in ('id', 'ev', 'world', 'level')):
        return
    ev['pref'] = preferred_language(languages)
    load.player(ev['id'])
    with events_lock, EVENTS.open('a') as f:
        f.write(json.dumps(ev, ensure_ascii=False) + '\n')
IDLE = 3 * 3600    # a session not used for this long is forgotten


def command():
    """How a REPL is started: with the environment of `lake env` in the project (the current
    directory), in bubblewrap if SANDBOX."""
    env = dict(line.split('=', 1) for line in
               subprocess.run(['lake', 'env', 'env'], capture_output=True, text=True, check=True).stdout.splitlines() if '=' in line)
    keep = {k: v for k, v in env.items() if k.startswith(('LEAN', 'LAKE', 'ELAN')) or k in ('PATH', 'LD_LIBRARY_PATH')}
    if not SANDBOX:
        return [REPL], {**os.environ, **keep}
    sysroot, project, repl = env['LEAN_SYSROOT'], os.getcwd(), os.path.dirname(os.path.realpath(REPL))
    # (not --die-with-parent: it ties the sandbox to the thread that started it, and a request's
    # thread ends; the server kills its processes when it ends, see `stop`)
    args = ['bwrap', '--unshare-all', '--clearenv',
            '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
            '--symlink', 'usr/bin', '/bin', '--proc', '/proc', '--dev', '/dev', '--size', str(64 * 2**20), '--tmpfs', '/tmp',
            '--ro-bind', sysroot, sysroot, '--ro-bind', project, project, '--ro-bind', repl, repl, '--chdir', project,
            '--setenv', 'HOME', '/tmp']
    for k, v in keep.items():
        args += ['--setenv', k, v]
    return args + [os.path.realpath(REPL)], None


def errors_of(r):
    return [m['data'] for m in r.get('messages', []) if m.get('severity') == 'error']


class Repl:
    """One REPL process; one request at a time. It is restarted when it takes too long, ends, or
    grows too large; `generation` counts the starts."""

    def __init__(self, n):
        self.n, self.generation, self.waiting = n, 0, 0
        self.lock = threading.RLock()
        self.count = threading.Lock()  # for `waiting`: requests come in threads
        self.p = None
        with self.lock:
            self.start()

    def start(self):
        if self.p:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(self.p.pid, signal.SIGKILL)
            self.p.wait()
        cmd, env = COMMAND
        # (stderr, a panic or a stack overflow of Lean, with the server's own: the journal of the service)
        self.p = subprocess.Popen(cmd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  text=True, bufsize=1, start_new_session=True)
        self.out = queue.Queue()
        threading.Thread(target=lambda p, q: ([q.put(l) for l in p.stdout], q.put(None)), args=(self.p, self.out), daemon=True).start()
        self.generation += 1
        if self.generation > 1:
            load.restart()
        self.contexts = {}
        t0 = time.time()
        self.base = self.ask({'cmd': BASE}, 900)['env']
        print(f"{time.strftime('%H:%M:%S')} REPL {self.n} started (generation {self.generation}, {time.time() - t0:.0f} s)", flush=True)
        if WARM:
            threading.Thread(target=self.warm, args=(self.generation,), daemon=True).start()

    def warm(self, generation):
        """The contexts of WARM elaborated, one at a time (a request waits for one context at most)."""
        t0, n = time.time(), 0
        for f in sorted(WARM.glob('*.lean')):
            with contextlib.suppress(Exception), self.lock:
                if self.generation != generation:
                    return
                self.context(f.read_text())
                n += 1
        print(f"{time.strftime('%H:%M:%S')} REPL {self.n}: {n} contexts ready ({time.time() - t0:.0f} s)", flush=True)

    @contextlib.contextmanager
    def use(self):
        """The process for one request: waits for it, and restarts it afterwards if it has grown.
        Every request counts for the queue, a line of a proof as well as a new statement; and none
        waits longer than WAIT (the game asks again for a while, then says that Lean is busy)."""
        with self.count:
            if self.waiting >= QUEUE:
                raise OverflowError('Lean is busy, please try again in a moment')
            self.waiting += 1
        try:
            t = time.time()
            if not self.lock.acquire(timeout=WAIT):
                raise OverflowError('Lean is busy, please try again in a moment')
            load.waited(time.time() - t)
            try:
                yield self
                if self.rss() > MEMORY / 2:
                    print(f"{time.strftime('%H:%M:%S')} REPL {self.n} at {self.rss() / 2**30:.1f} GB: restart", flush=True)
                    self.start()
            finally:
                self.lock.release()
        finally:
            with self.count:
                self.waiting -= 1

    def rss(self):
        """The memory of the process and its children (its process group): their own memory
        (RssAnon), not the .olean files they map, which all processes share."""
        total = 0
        for stat in Path('/proc').glob('[0-9]*/stat'):
            with contextlib.suppress(OSError, IndexError, ValueError, TypeError):
                if int(stat.read_text().rsplit(')', 1)[1].split()[2]) == self.p.pid:  # the process group
                    status = (stat.parent / 'status').read_text()
                    total += int(re.search(r'RssAnon:\s*(\d+)', status)[1]) * 1024
        return total

    def context(self, code):
        """The environment of a context (Lean code after the base), elaborated once per process."""
        if ALLOWED is not None and hashlib.sha256(code.encode()).hexdigest() not in ALLOWED:
            raise PermissionError('this server does not accept this context')
        if code not in self.contexts:
            r = self.ask({'cmd': code, 'env': self.base}) if code.strip() else {'env': self.base}
            if errors_of(r):
                raise ValueError('the context has errors: ' + '; '.join(errors_of(r)))
            self.contexts[code] = r['env']
        return self.contexts[code]

    def ask(self, obj, timeout=None):
        with self.lock:
            if self.p.poll() is not None:  # killed while idle (by `watch`)
                self.start()
                raise TimeoutError('Lean was restarted, please try again')
            self.p.stdin.write(json.dumps(obj) + '\n\n')
            self.p.stdin.flush()
            deadline, lines = time.time() + (timeout or TIMEOUT), []
            while True:
                try:
                    line = self.out.get(timeout=max(0, deadline - time.time()))
                except queue.Empty:
                    line = 'timeout'
                if line in (None, 'timeout'):
                    print(f"{time.strftime('%H:%M:%S')} REPL {self.n}: {'took too long' if line else 'ended'}, restart", flush=True)
                    if timeout:  # the base itself does not load: give up
                        raise RuntimeError('the REPL does not start')
                    self.start()
                    raise TimeoutError('Lean took too long (more than %d s)' % TIMEOUT if line else 'Lean ended unexpectedly')
                if line.strip() == '' and lines:
                    return json.loads(''.join(lines))
                if line.strip():
                    lines.append(line)


def watch():
    """Kills a process that grows beyond MEMORY while it works; its request then restarts it."""
    while True:
        time.sleep(2)
        for w in workers:
            if w.p and w.rss() > MEMORY:
                print(f"{time.strftime('%H:%M:%S')} REPL {w.n} above {MEMORY / 2**30:.0f} GB: killed", flush=True)
                load.kill()
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(w.p.pid, signal.SIGKILL)
        for sid, s in list(sessions.items()):
            if time.time() - s.used > IDLE:
                sessions.pop(sid, None)


def stop(*_):
    """Ends the server and its processes."""
    for w in workers:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(w.p.pid, signal.SIGKILL)
    os._exit(0)


def worker():
    """The process with the fewest waiting requests."""
    w = min(workers, key=lambda w: w.waiting)
    if w.waiting >= QUEUE:
        raise OverflowError('Lean is busy, please try again in a moment')
    return w


class Session:
    """A statement in a context. Each proof is given to Lean as one command, `<statement> := by` and its
    lines (the REPL's command mode; its tactic mode is experimental, and drops Lean's messages in
    places); the goals after each line come from Lean's info tree."""

    def __init__(self, context, statement):
        self.context, self.statement = context, statement
        self.head = statement + ' := by'
        self.first = self.head.count('\n') + 2  # the line of the first tactic in the command
        self.worker, self.used = worker(), time.time()
        self.runs = {}  # tactics (a tuple) → what Lean says about them, see `lean`
        with self.worker.use():
            self.begin()

    def begin(self):
        """The statement with `sorry` as its proof: the goal before the first line."""
        w = self.worker
        r = w.ask({'cmd': self.head + '\n  sorry', 'env': w.context(self.context)})
        if errors_of(r) or not r.get('sorries'):
            raise ValueError('the statement has errors: ' + '; '.join(errors_of(r)))
        self.start = {'id': 0, 'goals': [r['sorries'][0]['goal']], 'solved': False}

    def lean(self, tactics, tails=(), deadline=None):
        """What Lean says about the tactics, one per line: `after[k]`, the goals after line k (None where
        Lean has no step for it); `errors`, line → its error messages; `infos`, line → its info
        messages; `sorry`; and `tails`, tail → its JSON, for tactics of the context that write JSON in
        an info message after the last line (`game_hovers`, `game_hints …`), when the lines have no
        error. Kept for the session, the shorter proofs before the first error with it."""
        # (a tail the context does not have: Lean cannot read the proof with it, and says only that)
        known = tuple(t for t in tails if (self.context, t) not in UNREADABLE)
        if known != tuple(tails):
            res = self.lean(tactics, known, deadline)
            res['tails'].update({t: None for t in tails if t not in known})
            return res
        res = self.runs.get(tactics)
        if res is not None and all(t in res['tails'] for t in tails):
            return res
        if res is None and not tactics and not tails:
            return {'after': [], 'errors': {}, 'infos': {}, 'sorry': False, 'tails': {}}
        if res is not None and res['errors']:
            return res  # (the tails would not run on the state after the lines)
        if deadline and time.time() > deadline:
            raise TimeoutError('Lean took too long (more than %d s)' % BUDGET)
        w, lines, n = self.worker, list(tactics) + list(tails), len(tactics)
        r = w.ask({'cmd': self.head + ''.join('\n  ' + t for t in lines), 'env': w.context(self.context), 'infotree': 'original'})
        after = [None] * len(lines)

        def walk(node):
            # (the outermost step that begins a line: `a <;> b` before its `a`; not the sequence of all lines)
            nd = node.get('node') or {}
            rng = (nd.get('stx') or {}).get('range')
            if node.get('kind') == 'TacticInfo' and rng and rng['start']['column'] == 2 \
                    and not (nd.get('name') or '').startswith(('Lean.Parser.Tactic.tacticSeq', 'Lean.Parser.Term.byTactic')):
                k = rng['start']['line'] - self.first
                if 0 <= k < len(lines) and after[k] is None:
                    after[k] = nd.get('goalsAfter', [])
            for c in node.get('children') or []:
                walk(c)
        for t in r.get('infotree') or []:
            walk(t)
        errors, infos, out, sorry = {}, {}, {}, False
        bad = [lines[k] for m in r.get('messages', []) if m.get('severity') == 'error' and m['data'] == 'unknown tactic'
               and n <= (k := m['pos']['line'] - self.first) < len(lines)]
        if bad:
            UNREADABLE.update((self.context, t) for t in bad)
            return self.lean(tactics, tails, deadline)
        for m in r.get('messages', []):
            k, text, sev = m['pos']['line'] - self.first, m['data'], m.get('severity')
            if sev == 'warning' and "declaration uses 'sorry'" in text:
                sorry = True
            elif sev == 'error':
                # (the goals left at the end: the proof is not done yet, no error of a line)
                if text.startswith('unsolved goals') and k < 0:
                    continue
                k = min(max(k, 0), len(lines) - 1) if lines else 0
                # (a line Lean cannot read at its end, `apply` or `exact foo ≤`: the error stands where the next line
                # begins, which is a tail of ours; it belongs to the last line. Dropped, the line counted as taken and the
                # proof as done, a playthrough 2026-12-30)
                if n <= k and n and re.match(r'(unexpected|expected)', text):
                    k = n - 1
                if k < n and text not in errors.setdefault(k, []):  # (`a <;> b` says it once per goal)
                    errors[k].append(text)
            elif sev == 'info':
                if k < n:
                    infos.setdefault(k, []).append(text)
                elif k < len(lines):
                    out[lines[k]] = text
        for k, es in errors.items():
            # (after a line Lean cannot read, the goals it leaves are no news)
            if len(es) > 1:
                errors[k] = [e for e in es if not e.startswith('unsolved goals')] or es
        res = {'after': after[:n], 'errors': errors, 'infos': infos, 'sorry': sorry, 'tails': {}}
        if not errors:
            for t in tails:
                try:
                    res['tails'][t] = json.loads(out[t]) if t in out else None
                except ValueError:
                    res['tails'][t] = None
        if len(self.runs) > RUNS:
            self.runs.clear()
        self.runs[tactics] = res
        # (the proofs before the first error: their goals are known now, their tails not)
        e = min(errors) if errors else n
        for m in range(e + 1 if errors else n):
            if tactics[:m] not in self.runs:
                self.runs[tactics[:m]] = {'after': after[:m], 'errors': {}, 'infos': {k: v for k, v in infos.items() if k < m},
                                          'sorry': any(re.search(r'\b(sorry|admit)\b', t) for t in tactics[:m]), 'tails': {}}
        return res

    def check(self, proof, hovers=False, info=None, deadline=None):
        """The whole proof, line by line, as lean4game's Game.getProofState answers. With `hovers`, the
        last step has `hovers`: its goals with what hovering over their parts shows (the tactic
        `game_hovers` of the context). With `info` (a tactic of the context that writes JSON, as
        `game_hints "World" 2`), the last step has `info`: that JSON for its state. A proof with an
        error stops at its first error, with the goals before that line."""
        tactics, index = [], []
        for i, line in enumerate(proof.split('\n')):
            tactic = re.sub(r'^\s*·\s*', '', line).strip()
            if tactic and not tactic.startswith('--'):
                tactics.append(tactic)
                index.append(i)
        tactics = tuple(tactics)
        tails = tuple((['game_hovers'] if hovers else []) + ([info] if info else []))
        # (a line that ends where its term has not ended, `apply`, `exact foo ≤`, `rw [h,`: Lean reads the next line, a
        # tail of ours, as the rest of it, and took the line with no word, a playthrough 2026-12-30; not sent to Lean)
        cut = next((k for k, t in enumerate(tactics) if INCOMPLETE.search(t)), None)
        if cut is None:
            res = self.lean(tactics, tails, deadline)
        else:
            res = dict(self.lean(tactics[:cut], tails, deadline))
            res['errors'] = {**res['errors'], cut: ['unexpected end of input: this line is not finished']} if cut not in res['errors'] else res['errors']
        goals = lambda gs: [{'goal': {'text': g}, 'hints': []} for g in gs]
        steps = [{'line': 0, 'goals': goals(self.start['goals']), 'diags': []}]
        cur = self.start['goals']

        def extras(done):
            # (hovers and info of the state after the first `done` lines)
            if cur and tails:
                r = self.lean(tactics[:done], tails, deadline)
                if hovers:
                    steps[-1]['hovers'] = r['tails'].get('game_hovers')
                if info:
                    steps[-1]['info'] = r['tails'].get(info)
        for k, tactic in enumerate(tactics):
            i = index[k]
            if k in res['errors']:
                line = proof.split('\n')[i]
                steps.append({'line': i + 1, 'goals': goals(cur), 'diags': [{
                    'severity': 1, 'range': {'start': {'line': i, 'character': 0}, 'end': {'line': i, 'character': len(line)}},
                    'message': {'text': '\n'.join(res['errors'][k])}}]})
                extras(k)
                return {'steps': steps, 'diagnostics': [], 'completed': False}
            if res['after'][k] is not None:
                cur = res['after'][k]
            steps.append({'line': i + 1, 'goals': goals(cur), 'diags': [], 'infos': res['infos'].get(k, [])})
        extras(len(tactics))
        return {'steps': steps, 'diagnostics': [], 'completed': not cur and not res['sorry']}


COMMAND = None
# a tactic line that is not finished: a tactic that needs a term, bare, or a line ending in a sign that needs one after it
INCOMPLETE = re.compile(r'^(apply|exact|refine|use|exists|rw|rewrite|simp_rw|nth_rw|obtain|have|show|specialize|change|calc|by_cases)$'
                        r'|(?<!\bat )\*$|[≤<=≠+\-/∧∨↔→∘⊔⊓∪∩∈∉⊆,(\[⟨←|]$|:=$|<;>$')
UNREADABLE = set()  # (context, tail): tails a context does not have
workers = []
sessions = {}


class Handler(BaseHTTPRequestHandler):
    def origin_ok(self):
        """In the sandbox any page may ask (the public server). Without it, only a page of this
        machine: Lean code would run unguarded for any page the developer has open in a browser. With
        ORIGINS, only those pages; a request without an Origin (not from a web page of another site:
        a browser sends the Origin with every request to another site) passes, as a script can claim
        any Origin anyway."""
        o = self.headers.get('Origin')
        if ORIGINS:
            return not o or o in ORIGINS
        return SANDBOX or not o or bool(LOCAL.match(o))

    def cors(self):
        o = self.headers.get('Origin')
        if ORIGINS:
            if o not in ORIGINS:
                return
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')
        elif SANDBOX:
            self.send_header('Access-Control-Allow-Origin', '*')
        elif o and LOCAL.match(o):
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')
        else:
            return
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

    def do_GET(self):
        """/health: how many REPLs run, for server/deploy.sh and for whoever watches the server."""
        if self.path != '/health':
            self.send_response(404)
            self.end_headers()
            return
        alive = sum(1 for w in workers if w.p and w.p.poll() is None)
        body = json.dumps({'repls': alive, 'of': POOL, 'sessions': len(sessions)}).encode()
        self.send_response(200 if alive else 503)
        self.cors()
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def answer(self, obj, code=200):
        # one line per request: when, what, the outcome, how long
        bad = [(st['line'], d['message']['text']) for st in obj.get('steps', []) for d in st['diags'] if d.get('severity') == 1]
        outcome = (obj['error'].get('message', '') if 'error' in obj
                   else f"= {obj['result']}" if 'result' in obj
                   else f"error in line {bad[0][0]}: {bad[0][1]}" if bad
                   else 'solved' if obj.get('completed') or obj.get('state', {}).get('solved') else 'ok')
        outcome = ' '.join(outcome.split())[:90]
        # (no address of the visitor: the user, 2026-12-05)
        print(f"{time.strftime('%H:%M:%S')} {getattr(self, 'what', self.path)} → {outcome} ({(time.time() - getattr(self, 't0', time.time())) * 1000:.0f} ms)", flush=True)
        load.request(self.path.split('?')[0][:20], obj['error'].get('kind', 'error') if 'error' in obj
                     else 'lean error' if bad else 'solved' if outcome == 'solved' else 'ok',
                     (time.time() - getattr(self, 't0', time.time())) * 1000)
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.cors()
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.t0, self.what = time.time(), self.path
        try:
            n = int(self.headers.get('Content-Length', 0))
            if n > BODY:
                return self.answer({'error': {'kind': 'size', 'message': 'the request is too large'}}, 413)
            raw = self.rfile.read(n) or b'{}'
            if not self.origin_ok():
                return self.answer({'error': {'kind': 'origin', 'message': 'this server answers only the pages of the games' if ORIGINS else 'this server answers only pages of this machine'}}, 403)
            if self.path == '/event':
                # (quietly: no line in the log, no answer but 204; a broken event is dropped)
                with contextlib.suppress(Exception):
                    event(raw, self.headers.get('Accept-Language', ''))
                self.send_response(204)
                self.cors()
                self.end_headers()
                return
            req = json.loads(raw)
            self.what = f"{self.path} {req.get('statement', '')[:50] or (req.get('proof') or '').strip().replace(chr(10), '; ')[:60]}"

            if self.path == '/start':
                if len(sessions) >= SESSIONS:
                    for old in sorted(sessions, key=lambda k: sessions[k].used)[:SESSIONS // 4]:
                        sessions.pop(old, None)
                sid = uuid.uuid4().hex[:12]
                sessions[sid] = Session(req.get('context', ''), req['statement'])
                return self.answer({'session': sid, 'state': sessions[sid].start})
            s = sessions.get(req.get('session'))
            if not s:
                return self.answer({'error': {'kind': 'session', 'message': 'unknown session'}}, 404)
            s.used = time.time()
            with s.worker.use():
                if self.path == '/check':
                    if (req.get('proof') or '').count('\n') >= LINES:
                        return self.answer({'error': {'kind': 'size', 'message': 'the proof is too long'}}, 413)
                    info = req.get('info')
                    if info is not None and (not isinstance(info, str) or '\n' in info or len(info) > 200):
                        return self.answer({'error': {'kind': 'info', 'message': 'info: one tactic'}}, 400)
                    return self.answer(s.check(req.get('proof', ''), bool(req.get('hovers')), info, self.t0 + BUDGET))
            self.answer({'error': {'kind': 'path', 'message': self.path}}, 404)
        except PermissionError as e:
            self.answer({'error': {'kind': 'context', 'message': str(e)}}, 403)
        except OverflowError as e:
            self.answer({'error': {'kind': 'busy', 'message': str(e)}}, 503)
        except TimeoutError as e:
            self.answer({'error': {'kind': 'timeout', 'message': str(e)}}, 200)
        except ValueError as e:
            # (a statement that Lean cannot read, e.g. a gap of the game filled with a term of a wrong
            # type: an answer, not a failure of the server, so that the game does not ask again)
            if str(e).startswith('the statement has errors'):
                self.answer({'error': {'kind': 'statement', 'message': str(e).removeprefix('the statement has errors: ')}}, 200)
            # (a context Lean cannot read on this server: its fault; and a request that is no JSON: an
            # answer in both cases, the connection was closed without one until 2026-12-19)
            elif str(e).startswith('the context has errors'):
                self.answer({'error': {'kind': 'server', 'message': str(e)[:600]}}, 500)
            else:
                self.answer({'error': {'kind': 'request', 'message': 'the request cannot be read'}}, 400)
        except Exception as e:  # a request that cannot be answered must not end the server
            self.answer({'error': {'kind': 'server', 'message': f'{type(e).__name__}: {e}'}}, 500)

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8091
    COMMAND = command()
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    starting = [threading.Thread(target=lambda n=n: workers.append(Repl(n))) for n in range(POOL)]
    for t in starting:
        t.start()
    for t in starting:
        t.join()
    workers.sort(key=lambda w: w.n)
    if not workers:
        # (no REPL started, e.g. the base does not build: end, so that the service shows it and starts again)
        print('no REPL started: giving up', flush=True)
        sys.exit(1)
    if len(workers) < POOL:
        print(f'only {len(workers)} of {POOL} REPLs started', flush=True)
    threading.Thread(target=watch, daemon=True).start()
    if SERVERSTATS:
        threading.Thread(target=load.run, daemon=True).start()
    print(f"{len(workers)} REPL{'s' if len(workers) > 1 else ''}{' in bubblewrap' if SANDBOX else ''}, at http://127.0.0.1:{port}/", flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
