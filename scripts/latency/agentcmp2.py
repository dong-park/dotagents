import json,glob,os
from datetime import datetime
from collections import defaultdict
P=os.path.expanduser('~/.claude/projects/'+os.getcwd().replace('/','-'))
def ts(r): return datetime.fromisoformat(r['timestamp'].replace('Z','+00:00')).timestamp()
def chars(b):
    t=b.get('type')
    if t=='text':return len(b.get('text',''))
    if t=='thinking':return len(b.get('thinking',''))
    if t=='tool_use':return len(json.dumps(b.get('input',{}),ensure_ascii=False))
    return 0
def run(path):
    rows=[json.loads(l) for l in open(path) if l.strip()]
    rows=[r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
    if len(rows)<2:return None
    msgs=defaultdict(int);tools=0;model=None;toolchars=0;textchars=0
    for r in rows:
        if r['type']=='assistant':
            m=r['message'];model=m.get('model')
            for b in m.get('content',[]):
                c=chars(b);msgs[m.get('id')]+=c
                if b.get('type')=='tool_use':tools+=1;toolchars+=c
                if b.get('type')=='text':textchars+=c
    dur=ts(rows[-1])-ts(rows[0])
    return dict(dur=dur,msgs=len(msgs),chars=sum(msgs.values()),tools=tools,model=model,toolchars=toolchars,textchars=textchars,first=ts(rows[0]))
def p(x,q):
    x=sorted(x);return x[int(len(x)*q)] if x else 0
subs=[]
for f in glob.glob(P+'/*/subagents/agent-*.jsonl'):
    r=run(f)
    if r and r['dur']>5:
        meta=f.replace('.jsonl','.meta.json')
        r['type']=json.load(open(meta)).get('agentType','?') if os.path.exists(meta) else '?'
        subs.append(r)
print('subagent runs',len(subs))
print(' dur p50 %.0fs p90 %.0fs | msgs p50 %d | tools p50 %d | chars p50 %d | sec/1kchar p50 %.1f'%(
 p([s['dur'] for s in subs],.5),p([s['dur'] for s in subs],.9),p([s['msgs'] for s in subs],.5),p([s['tools'] for s in subs],.5),p([s['chars'] for s in subs],.5),p([s['dur']/max(1,s['chars'])*1000 for s in subs],.5)))
g=defaultdict(list)
for s in subs:g[s['type']].append(s)
for t,v in sorted(g.items(),key=lambda x:-len(x[1]))[:10]:
    print('  %-16s n=%3d dur p50=%5.0fs msgs=%3d tools=%3d chars=%6d  model=%s'%(t,len(v),p([s['dur'] for s in v],.5),p([s['msgs'] for s in v],.5),p([s['tools'] for s in v],.5),p([s['chars'] for s in v],.5),v[0]['model']))
# main sessions: per-message wait and chars, and sec per 1k chars
mw=[];mc=[]
for f in sorted(glob.glob(P+'/*.jsonl'),key=os.path.getmtime)[-12:]:
    rows=[json.loads(l) for l in open(f) if l.strip()]
    rows=[r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
    seen={}
    for i,r in enumerate(rows):
        if r['type']!='assistant':continue
        m=r['message'];mid=m['id']
        c=sum(chars(b) for b in m.get('content',[]))
        if mid not in seen:
            seen[mid]=[ts(r)-ts(rows[i-1]) if i else 0,0]
        seen[mid][1]+=c
    for w,c in seen.values():mw.append(w);mc.append(c)
print('main msgs',len(mw),'wait p50 %.1fs chars p50 %d sec/1kchar %.1f'%(p(mw,.5),p(mc,.5),sum(mw)/max(1,sum(mc))*1000))
# subagent per-message wait
sw=[]
for f in glob.glob(P+'/*/subagents/agent-*.jsonl'):
    rows=[json.loads(l) for l in open(f) if l.strip()]
    rows=[r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
    seen=set()
    for i,r in enumerate(rows):
        if r['type']=='assistant' and r['message']['id'] not in seen and i:
            seen.add(r['message']['id']);sw.append(ts(r)-ts(rows[i-1]))
print('sub msgs',len(sw),'wait p50 %.1fs p90 %.1fs'%(p(sw,.5),p(sw,.9)))
# split subagent run time: model wait vs tool exec
mt=0;tt=0;ch=0;tool_by=defaultdict(float)
for f in glob.glob(P+'/*/subagents/agent-*.jsonl'):
    rows=[json.loads(l) for l in open(f) if l.strip()]
    rows=[r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
    seen=set();pend={}
    for i,r in enumerate(rows):
        if r['type']=='assistant':
            m=r['message']
            if m['id'] not in seen and i: seen.add(m['id']);mt+=ts(r)-ts(rows[i-1])
            for b in m['content']:
                ch+=chars(b)
                if b.get('type')=='tool_use':pend[b['id']]=(ts(r),b['name'])
        else:
            c=r['message'].get('content')
            if isinstance(c,list):
                for b in c:
                    if isinstance(b,dict) and b.get('tool_use_id') in pend:
                        t0,n=pend.pop(b['tool_use_id']);d=ts(r)-t0;tt+=d;tool_by[n]+=d
print('sub total: model wait %.0fs (%.1f s/1kchar), tool exec %.0fs'%(mt,mt/max(1,ch)*1000,tt))
for n,d in sorted(tool_by.items(),key=lambda x:-x[1])[:6]:print('  %-12s %.0fs'%(n,d))

# 성공 기준 5: 브리프에 준 경로를 서브에이전트가 다시 Read 한 런 수
import re
PATH_RE=re.compile(r'/[\w./~-]{4,}')
def brief_paths(rows):
    for r in rows:
        if r['type']!='user':continue
        c=r['message'].get('content')
        if isinstance(c,list):
            c=''.join(b.get('text','') for b in c if isinstance(b,dict) and b.get('type')=='text')
        return {os.path.normpath(os.path.expanduser(p)) for p in PATH_RE.findall(c or '')}
    return set()
reread=0;total=0
for f in glob.glob(P+'/*/subagents/agent-*.jsonl'):
    rows=[json.loads(l) for l in open(f) if l.strip()]
    rows=[r for r in rows if 'timestamp' in r and r.get('type') in('user','assistant')]
    if len(rows)<2:continue
    given=brief_paths(rows)
    if not given:continue
    total+=1
    read={os.path.normpath(os.path.expanduser(b['input']['file_path']))
          for r in rows if r['type']=='assistant'
          for b in r['message'].get('content',[])
          if b.get('type')=='tool_use' and b['name']=='Read' and 'file_path' in b.get('input',{})}
    if given & read: reread+=1
print('brief-reread %d/%d runs (%.0f%%)'%(reread,total,reread/max(1,total)*100))
