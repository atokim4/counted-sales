"""Plants one fault per copy of the app, builds it, scores it. Every copy must fail; the healthy one must pass."""
import os, shutil, subprocess, sys, json
from concurrent.futures import ThreadPoolExecutor
G=os.path.dirname(os.path.abspath(__file__)); P=os.path.dirname(G); C=P+'/.cache'; W=C+'/faults'
F={
 'healthy':[],
 'overlap-twice':[('scripts/import/classify.ts',"group: overlap ? 'overlap' : groupOf(line)","group: groupOf(line)")],
 'cancellations-ignored':[('src/engine/figures.ts','const net = gross + cancelled\n','const net = gross\n')],
 'last-day-cut':[('src/engine/select.ts','days[1] + 1)','days[1])')],
 'months-by-local-clock':[('src/engine/dates.ts','(d.getUTCFullYear() - 2009) * 12 + d.getUTCMonth() - 11','Math.max(0, (d.getFullYear() - 2009) * 12 + d.getMonth() - 11)')],
 'fees-as-products':[('scripts/import/classify.ts',"  if (FEES.has(l.code)) return 'fees'\n",'')],
 'export-ignores-country':[('src/worker.ts','new Blob([...csvChunks(d, lines)]','new Blob([...csvChunks(d, linesFor(d, { ...a.filter, countries: [] }))]')],
}
def one(name):
    d=f'{W}/{name}'; shutil.rmtree(d,ignore_errors=True)
    shutil.copytree(P,d,ignore=shutil.ignore_patterns('node_modules','dist','.git','.cache')); os.symlink(P+'/node_modules',d+'/node_modules')
    for f,a,b in F[name]:
        s=open(f'{d}/{f}').read(); assert a in s,(name,'no such text'); open(f'{d}/{f}','w').write(s.replace(a,b))
    run=lambda *c: subprocess.run(c,cwd=d,capture_output=True,text=True)
    if any(f.startswith('scripts') for f,_,_ in F[name]):
        r=run('node','scripts/import.ts',os.path.abspath(sys.argv[1])); assert r.returncode==0,r.stderr
    r=run('node_modules/.bin/vite','build'); assert r.returncode==0,r.stderr
    r=run('node',P+'/check/score.mjs',d+'/dist',C+'/cases.json',C+'/expected.json',f'{C}/fault-{name}.json','America/Los_Angeles','1')
    shutil.rmtree(d); return name,r.returncode,(r.stdout+r.stderr[-300:]).strip()
with ThreadPoolExecutor(3) as ex: res=list(ex.map(one,F))
for n,c,o in res: print(('noticed ' if c else 'passed  ')+n,'|',o[:260])
ok=all((c==0)==(n=='healthy') and ' right,' in o for n,c,o in res); print('CHECKER OK' if ok else 'CHECKER NOT OK'); sys.exit(not ok)
