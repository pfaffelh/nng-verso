"""What the server did: the lines that bridge.py writes every minute to SERVERSTATS, summed up per day
(or hour), for comparing the REPL with lean4game's server. On the server:

    python3 serverstats.py ~/lean/pg-server.jsonl [--since 2026-12-16] [--hour] [--json]

Per day: the minutes recorded; the requests to /check and /start, and how many of them were refused as
busy, ran into a timeout or failed in the server; how long a /check took (median, 95 %, the longest; the
median and 95 % as the bound of their time class, e.g. < 200 ms) and how long requests waited for a
process (95 %); the players (the most in one minute, counted over the 5 minutes before; only for games
that send events) and the sessions used in 5 minutes; the memory of the REPLs and of the whole service
(the most), the CPU of the service (in cores: on average, and the most in one minute); REPL restarts and
kills (above MEMORY_GB).
"""
import argparse, json, sys, time
from collections import defaultdict

BUCKETS = (50, 100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000)  # as in bridge.py


def quantile(counts, q):
    """The bound of the time class in which the quantile q of the counts lies, e.g. '< 200'."""
    n = sum(counts)
    if not n:
        return '—'
    seen = 0
    for k, c in enumerate(counts):
        seen += c
        if seen >= q * n:
            return f'< {BUCKETS[k]}' if k < len(BUCKETS) else f'≥ {BUCKETS[-1]}'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('file')
    ap.add_argument('--since', help='only from this day on (YYYY-MM-DD)')
    ap.add_argument('--hour', action='store_true', help='per hour instead of per day')
    ap.add_argument('--json', action='store_true', help='the sums as JSON')
    a = ap.parse_args()
    t0 = time.mktime(time.strptime(a.since, '%Y-%m-%d')) if a.since else 0
    fmt = '%Y-%m-%d %H:00' if a.hour else '%Y-%m-%d'
    per = defaultdict(lambda: {'minutes': 0, 'check': 0, 'start': 0, 'busy': 0, 'timeout': 0, 'server': 0,
                               'checkMs': [0] * (len(BUCKETS) + 1), 'checkMsMax': 0, 'checkMsSum': 0,
                               'wait': [0] * (len(BUCKETS) + 1), 'players': 0, 'sessions': 0, 'replGbMax': 0,
                               'serviceGbMax': 0, 'cpu': [], 'restarts': 0, 'kills': 0})
    for raw in open(a.file, encoding='utf-8'):
        try:
            m = json.loads(raw)
        except ValueError:
            continue
        if m.get('t', 0) < t0:
            continue
        p = per[time.strftime(fmt, time.localtime(m['t']))]
        p['minutes'] += 1
        for path, outcomes in m.get('requests', {}).items():
            n = sum(outcomes.values())
            if path == '/check':
                p['check'] += n
            elif path == '/start':
                p['start'] += n
            for kind in ('busy', 'timeout', 'server'):
                p[kind] += outcomes.get(kind, 0)
        for k, c in enumerate(m.get('ms', {}).get('/check', [])):
            p['checkMs'][k] += c
        p['checkMsMax'] = max(p['checkMsMax'], m.get('msMax', {}).get('/check', 0))
        p['checkMsSum'] += m.get('msSum', {}).get('/check', 0)
        for k, c in enumerate(m.get('wait', [])):
            p['wait'][k] += c
        for key in ('players', 'sessions', 'replGbMax', 'serviceGbMax'):
            p[key] = max(p[key], m.get(key) or 0)
        if m.get('cpu') is not None:
            p['cpu'].append(m['cpu'])
        p['restarts'] += m.get('restarts', 0)
        p['kills'] += m.get('kills', 0)
    if a.json:
        json.dump({k: v | {'cpu': round(sum(v['cpu']) / len(v['cpu']), 3) if v['cpu'] else None,
                           'cpuMax': max(v['cpu'], default=None)} for k, v in sorted(per.items())}, sys.stdout, indent=1)
        print()
        return
    print(f"{'':<16} {'min':>4} {'checks':>6} {'starts':>6} {'busy':>4} {'t/o':>3} {'err':>3}  "
          f"{'check ms: med':>13} {'95%':>8} {'max':>6}  {'wait 95%':>8}  {'pl':>3} {'ses':>3}  "
          f"{'REPL GB':>7} {'all GB':>6}  {'CPU':>4} {'max':>4}  {'restarts':>8} {'kills':>5}")
    for k, p in sorted(per.items()):
        cpu = p['cpu']
        print(f"{k:<16} {p['minutes']:>4} {p['check']:>6} {p['start']:>6} {p['busy']:>4} {p['timeout']:>3} {p['server']:>3}  "
              f"{quantile(p['checkMs'], 0.5):>13} {quantile(p['checkMs'], 0.95):>8} {p['checkMsMax']:>6}  "
              f"{quantile(p['wait'], 0.95):>8}  {p['players']:>3} {p['sessions']:>3}  "
              f"{p['replGbMax']:>7.1f} {p['serviceGbMax']:>6.1f}  "
              f"{(sum(cpu) / len(cpu) if cpu else 0):>4.2f} {max(cpu, default=0):>4.2f}  {p['restarts']:>8} {p['kills']:>5}")


if __name__ == '__main__':
    sys.exit(main())
