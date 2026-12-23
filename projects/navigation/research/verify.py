"""Check archived results and optionally compare a repeat, ignoring elapsed times."""
import csv, json, hashlib, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
out=root/'results'
engine_hash=hashlib.sha256((root/'src'/'engine.js').read_bytes()).hexdigest()
def read(path):
    with path.open(encoding='utf-8-sig') as f:
        return [{k:v for k,v in row.items() if k not in ('planMs','ms')} for row in csv.DictReader(f)]
totals=dict(frames=0,checked=0,violations=0)
verified={}
for name,num in [('missions',2381),('stress',1440),('platforms',216)]:
    fn=name+'.csv'
    a=read(out/fn)
    assert len(a)==num,(fn,len(a))
    if len(sys.argv)>1:
        b=read(Path(sys.argv[1])/fn)
        assert len(b)==num,(fn,len(b))
        for i,(row,repeat) in enumerate(zip(a,b)):
            assert row==repeat,(name,i+2,{k:(v,repeat[k]) for k,v in row.items() if v!=repeat[k]})
        verified[name]=num
    for k in totals:totals[k]+=sum(int(row[k]) for row in a)
    for r in a:
        d,e,t,z,j=(int(r[k]) for k in ('D','E','T','R','J'))
        w=[int(r[k]) for k in ('wd','we','wt','wr')] if name=='missions' else [5 if name=='platforms' else 1,4,2,1]
        assert j==sum(price*x for price,x in zip(w,[100*d,e,t,100*z]))
        assert e<=round(float(r.get('battery',200))*100)
        assert (r['ok']=='1')==(r['reason']=='solved')
assert totals==dict(frames=243068,checked=106309,violations=0),totals
if verified:
    data={'engineSHA256':engine_hash,
          'dynamicsSHA256':hashlib.sha256((root/'src'/'dynamics.js').read_bytes()).hexdigest(),
          'sha256': {path:hashlib.sha256((root/path).read_bytes()).hexdigest()
                     for path in ['src/challenges.js','tests/audit.js','research/benchmark.js','research/stress.js',
                                  'research/platforms.js','research/verify.py',
                                  *('results/'+name+'.csv' for name in verified)]},
          'sensing':'square',
          'repeatMatchesExcludingTiming':verified,**totals}
    (out/'replication.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
print('Scores, budgets and counts verified.',totals,'Repeated rows',verified)

