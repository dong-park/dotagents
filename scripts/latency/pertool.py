import json,glob,os
from datetime import datetime
P=os.path.expanduser('~/.claude/projects/'+os.getcwd().replace('/','-'))
def ts(r): return datetime.fromisoformat(r['timestamp'].replace('Z','+00:00')).timestamp()
def load(f):
    rows=[json.loads(l) for l in open(f) if l.strip()]
    return [r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
def per_tool(rows):
    """segments: from a tool_result row to the next tool_result row = one tool cycle (model wait + tool exec). skip gaps >300s (user idle)."""
    cyc=[];last=None
    for r in rows:
        c=r['message'].get('content')
        if r['type']=='user' and isinstance(c,list) and any(isinstance(b,dict) and b.get('type')=='tool_result' for b in c):
            t=ts(r)
            if last is not None:
                d=t-last
                if 0<d<300:cyc.append(d)
            last=t
        elif r['type']=='user': last=None  # human message breaks the chain
    return cyc
def p(x,q):
    x=sorted(x);return x[int(len(x)*q)] if x else 0
def rep(name,cyc): print('%-12s cycles=%5d  sec/tool p50=%.1f mean=%.1f p90=%.1f'%(name,len(cyc),p(cyc,.5),sum(cyc)/max(1,len(cyc)),p(cyc,.9)))
main=[]
for f in sorted(glob.glob(P+'/*.jsonl'),key=os.path.getmtime)[-12:]: main+=per_tool(load(f))
rep('main',main)
sub=[];byt={}
for f in glob.glob(P+'/*/subagents/agent-*.jsonl'):
    c=per_tool(load(f));sub+=c
    m=f.replace('.jsonl','.meta.json');t=json.load(open(m)).get('agentType','?') if os.path.exists(m) else '?'
    byt.setdefault(t,[]).extend(c)
rep('subagent',sub)
for t,c in sorted(byt.items(),key=lambda x:-len(x[1]))[:8]: rep('  '+t,c)
