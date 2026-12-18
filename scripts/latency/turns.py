import json,glob,os
from datetime import datetime
P=os.path.expanduser('~/.claude/projects/'+os.getcwd().replace('/','-'))
def ts(r): return datetime.fromisoformat(r['timestamp'].replace('Z','+00:00')).timestamp()
solo=[];par=[];parn=[]
def scan(f):
    rows=[json.loads(l) for l in open(f) if l.strip()]
    rows=[r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
    # group assistant rows by message id; turn = prev row ts -> last tool_result ts for that msg's tool_uses
    i=0
    while i<len(rows):
        r=rows[i]
        if r['type']!='assistant': i+=1;continue
        mid=r['message']['id'];t0=ts(rows[i-1]) if i else None;ids=set();j=i
        while j<len(rows) and rows[j]['type']=='assistant' and rows[j]['message']['id']==mid:
            for b in rows[j]['message'].get('content',[]):
                if b.get('type')=='tool_use':ids.add(b['id'])
            j+=1
        if not ids or t0 is None: i=j;continue
        # find tool_result rows
        k=j;tend=None;got=0
        while k<len(rows) and got<len(ids):
            c=rows[k]['message'].get('content')
            if rows[k]['type']=='user' and isinstance(c,list):
                for b in c:
                    if isinstance(b,dict) and b.get('tool_use_id') in ids: got+=1;tend=ts(rows[k])
                if not any(isinstance(b,dict) and b.get('type')=='tool_result' for b in c): break
            k+=1
        if got==len(ids) and tend and 0<tend-t0<300:
            d=(tend-t0)/len(ids)
            (solo if len(ids)==1 else par).append(d)
            if len(ids)>1: parn.append(len(ids))
        i=j
for f in glob.glob(P+'/*.jsonl')+glob.glob(P+'/*/subagents/agent-*.jsonl'): scan(f)
def p(x,q): x=sorted(x);return x[int(len(x)*q)] if x else 0
print('solo turns n=%d  sec/tool p50=%.1f mean=%.1f'%(len(solo),p(solo,.5),sum(solo)/max(1,len(solo))))
print('parallel turns n=%d tools/turn p50=%d  sec/tool p50=%.1f mean=%.1f'%(len(par),p(parn,.5),p(par,.5),sum(par)/max(1,len(par))))
