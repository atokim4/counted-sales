"""slow.py ROOT_PID ON_MS OFF_MS: lets a process tree run only ON of every ON+OFF ms (what DevTools' slowdown does not do for workers). Ends when the root is gone; always resumes."""
import os, signal, sys, time
root, on, off = int(sys.argv[1]), float(sys.argv[2])/1e3, float(sys.argv[3])/1e3
def tree():
    kids = {}
    for p in os.listdir('/proc'):
        if p.isdigit():
            try: f = open(f'/proc/{p}/stat').read().rsplit(')', 1)[1].split(); kids.setdefault(int(f[1]), []).append(int(p))
            except OSError: pass
    out, todo = [], [root]
    while todo: x = todo.pop(); out.append(x); todo += kids.get(x, [])
    return out
def send(ps, s):
    for p in ps:
        try: os.kill(p, s)
        except ProcessLookupError: pass
ps = tree(); n = 0
signal.signal(signal.SIGTERM, lambda *_: sys.exit())
try:
    while os.path.exists(f'/proc/{root}'):
        n += 1
        if n % 40 == 0: ps = tree()
        send(ps, signal.SIGSTOP); time.sleep(off); send(ps, signal.SIGCONT); time.sleep(on)
finally: send(ps, signal.SIGCONT)
