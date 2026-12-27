"""dump.py WORKBOOK OUT.tsv: the raw cells of both sheets as text, for picking test cases."""
import zipfile,sys,re,html,io
z=zipfile.ZipFile(sys.argv[1])
s=z.read('xl/sharedStrings.xml').decode()
S=[html.unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>',t,re.S))) for t in re.findall(r'<si>(.*?)</si>',s,re.S)]
out=open(sys.argv[2],'w')
for k in (1,2):
    x=z.read(f'xl/worksheets/sheet{k}.xml').decode()
    n=0
    for r in re.finditer(r'<row r="(\d+)"[^>]*>(.*?)</row>',x,re.S):
        d={}
        for m in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)',r[2],re.S):
            v=re.search(r'<v>(.*?)</v>',m[3] or '')
            if v: d[m[1]]=S[int(v[1])] if 't="s"' in m[2] else v[1]
            if v and 't="' in m[2] and 't="s"' not in m[2]: print('TYPE',m[0][:100])
        out.write('\t'.join([str(k),r[1]]+[d.get(c,'').replace('\\','\\\\').replace('\t','\\t').replace('\n','\\n').replace('\r','\\r') for c in 'ABCDEFGH'])+'\n'); n+=1
