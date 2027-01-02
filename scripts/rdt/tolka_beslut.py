#!/usr/bin/env python3
"""Läser Stockholms lokala trafikföreskrifter (beslutstexter med fast mall) till tider.

Steg 2 av 3, se docs/DATAGRANSKNING.md. Körs så här:
  python3 scripts/rdt/hamta_beslut.py ptillaten.json(.gz) beslut/     # hämtar texterna
  python3 scripts/rdt/tolka_beslut.py beslut/ beslut.json             # texter -> tider
  npx tsx scripts/rdt/jamfor-beslut.ts ptillaten.json(.gz) beslut.json  # jämför och skriver ltf-decisions.ts

Allt som inte känns igen hoppas över med en orsak: appen visar då gult eller bara det datan säger.
"""
import collections, json, os, re, sys
WD={'måndag':1,'tisdag':2,'onsdag':3,'torsdag':4,'fredag':5,'lördag':6,'söndag':7}
MON={m:i+1 for i,m in enumerate('januari februari mars april maj juni juli augusti september oktober november december'.split())}
DAY=[(r'vardag(?:ar|en)?,? utom (?:var)?dag(?:ar)? före sön- (?:och|eller) helgdag(?:ar)?','w'),(r'(?:var)?dag(?:ar)? före sön- (?:och|eller) helgdag(?:ar)?','b'),(r'sön- (?:och|eller) helgdag(?:ar)?','r'),(r'alla dagar|dagligen|samtliga dagar','wbr')]
DAY+= [(k+'(?:ar)?',str(v)) for k,v in WD.items()]+[(r'vardag(?:ar)?','wb')]
T=r'(\d{1,2})[.:](\d\d)\s*(?:-|–|till|och)\s*(\d{1,2})[.:](\d\d)'
TOK=re.compile('|'.join([rf'(?P<d{i}>\b{p}\b)' for i,(p,_) in enumerate(DAY)]+[rf'(?P<t>{T})',
  r'(?P<s>(\d{1,2}) ('+'|'.join(MON)+r')\s*(?:-|–|till och med)\s*(\d{1,2}) ('+'|'.join(MON)+r'))',r'(?P<p>jämna veckor|udda veckor)',r'(?P<x>\bklockan\b|\bunder tiden\b|\bdygnet runt\b|\bpå\b|\boch\b|,|\bkl\.?|\s+)']),re.I)
def tider(s):
    """-> [[dagar,start,slut,(säsong),(vecka)]] eller None"""
    s=s.strip().rstrip('.').strip();out=[];day=None;pend=[];i=0;last=None
    while i<len(s):
        m=TOK.match(s,i)
        if not m:return None
        g=m.lastgroup if m.lastgroup else None
        k=next(n for n,v in m.groupdict().items() if v is not None)
        v=m.group(k)
        if k[0]=='d':
            c=DAY[int(k[1:])][1]
            if day and last=='d':day+=c
            else:day=c;pend=[]
            last='d'
        elif k=='t':
            if not day:day='wbr'
            h=re.match(T,v);a,b=int(h[1])*60+int(h[2]),int(h[3])*60+int(h[4])
            if a>1440 or b>1440:return None
            o=[day,a,b or 1440,None,None]
            if b and a>=b and day=='wbr':
                # "klockan 22.00 - 07.00" varje dag: kvällen och morgonen var för sig.
                o[2]=1440;n=[day,0,b,None,None];out.append(n);pend.append(n)
            out.append(o);pend.append(o);last='t'
        elif k=='s':
            h=re.match(r'(\d+) (\w+)\D+?(\d+) (\w+)',re.sub('till och med','-',v))
            if not pend:return None
            for o in pend:o[3]=[MON[h[2].lower()]*100+int(h[1]),MON[h[4].lower()]*100+int(h[3])]
            last='s'
        elif k=='p':
            if not pend:return None
            for o in pend:o[4]=0 if v.lower().startswith('j') else 1
            last='p'
        i=m.end()
    if not out and day and not re.search(r'\d',s):return [[day,0,1440,None,None]]
    if not out or last=='d':return None
    return out
P=re.compile(r'ska(?:ll)? (?:vara|utgöra) (?:en )?(?:ändamålsplats|lastplats)(?: för)? ?(.*?)\.(?= |$)',re.S)
SEN=re.compile(r'(?<=[a-zåäö0-9)])\.+\s*(?=[A-ZÅÄÖ])')
FEE=re.compile(r'(?:och |, )?(?:dock )?mot avgift,?\s*(.*)',re.I)
def meningar(b):
    b=re.sub(r'\s+',' ',b).strip();return [x.strip(' .') for x in SEN.split(b) if x.strip(' .')]
def decision(b):
    """Ändamålsplatsbeslut -> {k,ban,no,fee,max} eller (None, orsak)."""
    r={'p':None,'ban':[],'no':[],'fee':None,'rate':None,'max':None}
    b=re.sub(r'(\d)\s*-\s*\.?\s*(\d)',r'\1 - \2',b)
    b=re.sub(r'(?<=\d) (Under tiden )',r'. \1',b)
    b=re.sub(r'\b(\d+):[ae] ',r'\1 ',b)
    b=re.sub(r'parkeras (Under|Avgift|Övrig)',r'parkeras. \1',b)
    for s in meningar(b):
        m=re.search(r'ska(?:ll)? (?:vara|utgöra) (?:en )?(ändamålsplats|lastplats)\b(.*)$',s)
        if m:
            if r['p']:return None,'två platser'
            rest=m[2] or '';r['p']='last' if 'last' in m[0] else 'taxi' if 'taxi' in rest else 'skol' if 'skol' in rest else 'stig' if 'avstigning' in rest else 'annat'
            d=min([x.start() for p,_ in DAY for x in [re.search(rf'\b(?:under tiden )?{p}\b',rest)] if x],default=None)
            if d is None and re.search(r'\bklockan \d',rest):d=rest.index('klockan')
            if d is None:
                if re.search(r'\d',rest):return None,'plats: '+rest
                r['ban']=[['wbr',0,1440,None,None]];continue
            t=tider(rest[d:])
            if t is None:return None,'plats: '+rest[d:]
            r['ban']=t;continue
        if re.match(r'(Ändamålsplatsen|Platsen|Lastplatsen) är endast avsedd',s):continue
        m=re.match(r'(?:På |Under )?övrig tid får (?:fordon|fordonet) (?:dock )?parkeras\s*(.*)$',s,re.I)
        if m:
            x=m[1].strip();r['other']=1
            h=re.match(r'under högst (\d+) (tim|min)\w*\.? i följd\s*(.*)',x)
            if h:
                r['max']=int(h[1])*(60 if h[2]=='tim' else 1);x=h[3].strip()
            f=FEE.match(x)
            if f:
                if f[1]:
                    t=tider(f[1])
                    if t is None:return None,'avgift: '+f[1]
                    r['fee']=t
                else:r['fee']='taxa'
                x=''
            if x:
                t=tider(x) if r['max'] else None
                if t is None:return None,'övrig: '+x
                r['maxt']=t
            continue
        m=re.match(r'(?:Under tiden |Under |Parkering är dock förbjuden )(.*?)(?:,? får (?:dock )?fordon (?:dock )?inte parkeras)?$',s)
        if m and ('förbjuden' in s or 'inte parkeras' in s):
            t=tider(m[1])
            if t is None:return None,'förbud: '+m[1]
            r['no']+=t;continue
        m=re.match(r'Avgift (?:ska betalas för parkering )?enligt taxa (\d+)',s)
        if m:r['rate']=int(m[1]);continue
        m=re.match(r'Avgiftsplikten gäller (.*)$',s)
        if m:
            t=tider(m[1])
            if t is None:return None,'avgiftstid: '+m[1]
            r['fee']=t;continue
        if re.match(r'(Parkeringsskiva|P-skiva)',s):r['disc']=1;continue
        return None,'mening: '+s
    if not r['p']:return None,'ingen plats'
    if not r.get('other') and r['ban']!=[['wbr',0,1440,None,None]]:return None,'övrig tid saknas'
    return r,None

def tider_utom(s):
    """tider() plus '…, utom under tiden [udda veckor] 1 maj - 31 oktober'."""
    m=re.match(r'(.*?\d\.\d\d),? utom (?:under )?(?:tiden )?((?:jämna|udda) veckor.*|\d.*)$',s)
    if not m:return tider(s)
    t=tider(m[1]);x=tider('måndag 00.00 - 01.00 '+m[2].replace(':e','').replace(':a',''))
    if t is None or x is None or any(o[3] or o[4] is not None for o in t):return None
    se,p=x[0][3],x[0][4]
    return [o for d,a,b,_,_ in t for o in utom(d,a,b,se,p)]
def utom(d,a,b,se,p):
    """Tiden d a-b alla veckor utom i säsongen se (och veckorna p, 0 jämna 1 udda)."""
    sista=lambda m:31 if m in(1,3,5,7,8,10,12) else 30 if m!=2 else 29
    nxt=lambda k:k+1 if k%100<sista(k//100) else (k//100%12+1)*100+1
    prv=lambda k:k-1 if k%100>1 else (lambda m:m*100+sista(m))((k//100-2)%12+1)
    return ([[d,a,b,[nxt(se[1]),prv(se[0])],None]] if se else [])+([[d,a,b,se,1-p]] if p is not None else [])
ALW=[['wbr',0,1440,None,None]]
def limit(s):
    m=re.search(r'(?:under )?högst (\d+) (tim|min|dygn)\w*\.?(?: ?i ?följd)?',s)
    if not m:return s,None
    return (s[:m.start()]+s[m.end():]).strip(' ,'),int(m[1])*{'tim':60,'min':1,'dygn':1440}[m[2]]
def parking(b):
    """Parkeringsbeslut för vanliga fordon -> {no, max, maxt, only} eller (None, orsak)."""
    r={'no':[],'max':None,'maxt':[],'only':None,'who':None,'rest':None,'disc':0}
    b=re.sub(r'\b(\d+):[ae] ',r'\1 ',b)
    b=re.sub(r'(?<=\d) (Under tiden |Parkering |Stannande |Avgift|Övrig|Förbudet|Tillåtelsen)',r'. \1',b)
    b=re.sub(r'(parkeras|följd|00|avgift|maj|oktober) (Under|Avgift|Övrig|Parkering|Förbudet|Tillåtelsen)',r'\1. \2',b)
    b=re.sub(r'\bunder (och|under tiden)\b',lambda m:'och' if m[1]=='och' else 'under tiden',b).replace('gäller parkering och under dock högst','gäller under högst')
    b=b.replace('får -f får','får')
    forb=False;tid=None
    def setmax(n,t):
        if r['max'] and r['max']!=n:raise ValueError('två tidsgränser')
        r['max']=n;r['maxt']+=t or []
    def clean(x):
        x=re.sub(r'^(?:och |dock |endast )+','',x.strip(' ,'));return x
    try:
        for s in meningar(b):
            if re.match(r'(Avgift\b|Avgiftsplikten|Betalning|Parkeringsavgift)',s):continue
            if re.match(r'(Parkeringsskiva|P-skiva|Markering|Tiden, avrundad)',s):r['disc']=1;continue
            if re.match(r'(Uppställning|Tillåtelsen ger inte rätt)',s):continue
            m=re.match(r'Parkering är dock tillåten (.*)$',s)
            if m:
                # Undantag från ett förbud på samma tid, t.ex. "torsdag 00-06 jämna veckor 1 maj - 31 oktober".
                x=m[1];inv=' utom ' in x and bool(re.search(r'\d utom ',x))
                t=tider(re.sub(r'(?<=\d) utom ',' ',x).replace('under tiden ',''))
                if t is None or len(t)!=1:return None,'undantag: '+x
                d,a,b_,se,p=t[0];fore=len(r['no']);r['no']=[o for o in r['no'] if o[:3]!=[d,a,b_]]
                if len(r['no'])==fore:return None,'undantag utan förbud: '+m[1]
                r['no']+=[[d,a,b_,se,p]] if inv else utom(d,a,b_,se,p);continue
            m=re.match(r'(?:(?:Stannande eller p|P)arkering är (?:dock )?förbjuden|Under tiden)\s*(.*?)(?:,? får (?:dock )?fordon (?:dock )?inte parkeras)?$',s)
            if m and ('förbjuden' in s or 'inte parkeras' in s):
                x=re.sub(r'^(?:under tiden )+','',m[1]);t=tider_utom(x)
                if t is None and re.match(r'\d+ [a-z]+ - \d+ [a-z]+$',x):t=tider_utom('klockan 00.00 - 24.00 '+x)
                if t is None:return None,'förbud: '+m[1]
                r['no']+=t;continue
            m=re.match(r'(?:Under )?övrig tid får (?:dock )?(?:fordon|fordonet) (inte )?(?:dock )?parkeras\s*(.*)$',s,re.I)
            if m:
                r['rest']='nej' if m[1] else 'ja';x,n=limit(m[2])
                x=re.sub(r'(?:och )?(?:dock )?mot avgift.*$','',x).strip(' ,')
                if x:return None,'övrig: '+x
                if n:return None,'övrig tid med tidsgräns'
                continue
            m=re.match(r'Förbudet gäller (.*)$',s)
            if m and forb:
                t=tider_utom(m[1])
                if t is None:return None,'förbudstid: '+m[1]
                r['no']+=t;forb='tid';continue
            m=re.match(r'(?:Tillåtelsen(?: att parkera)?|(Tidsbegränsningen|Villkoret)) gäller (.*)$',s)
            if m:
                if m[1]:
                    # "… högst 30 min i följd. Tidsbegränsningen gäller vardagar 07-19."
                    t=tider(clean(m[2]))
                    if t is None or not r['max'] or r['maxt']:return None,'villkorstid: '+m[2]
                    r['maxt']=t;continue
                x,n=limit(m[2]);x=clean(x);t=None
                if x:
                    t=tider(x)
                    if t is None:return None,'tillåtelse: '+x
                    tid=t
                if n:setmax(n,t)
                continue
            m=re.search(r'får (endast |enbart )?(.*?)\s*\b(inte )?parkeras\b\s*(.*)$',s)
            if m and r['who'] is None:
                r['who']=((m[1] or '')+m[2]).strip()
                if r['who']!='fordon':return None,'bara för: '+r['who'][:60]
                if m[3]:forb=True
                x,n=limit(m[4]);f=re.search(r'(?:och )?mot avgift(.*)$',x)
                svans=f[1] if f else ''
                if f:x=x[:f.start()]
                x=clean(x);t=None
                # "högst 2 tim i följd mot avgift vardagar 07-19 … Övrig tid får fordon parkeras": tiderna gäller även tidsgränsen.
                if not x and n and svans and re.search(r'övrig tid får (?:dock )?fordon',b,re.I):x=clean(svans)
                if x:
                    t=tider(x)
                    if t is None:return None,'tillåtelse: '+x
                    if forb:r['no']+=t;forb='tid'
                    else:tid=t
                if n:setmax(n,t)
                continue
            return None,'mening: '+s
    except ValueError as e:return None,str(e)
    if r['who'] is None:return None,'ingen tillåtelse'
    if forb is True:r['no']=ALW
    if tid and r['rest']=='nej':r['only']=tid
    elif tid and r['rest'] is None and not r['max']:return None,'övrig tid saknas'
    return r,None


def text(fil):
    """Beslutsmeningarna ur en hämtad text: efter "följande." fram till ikraftträdandet."""
    t=open(fil,encoding='utf-8').read();b=t.partition('\n')[2]
    m=re.search(r'följande[.:]?\s*(.*?)(?:Denna (?:författning|föreskrift)|Publicerat\b|Dessa föreskrifter|$)',b,re.S)
    return re.sub(r'\s+',' ',m[1] if m else '').strip()
def kod(ts):
    """Tider -> "w:420-1140@1101-515~1;…" (formatet i ltf-decision.ts)."""
    return ';'.join(f"{d}:{a}-{b}"+(f"@{se[0]}-{se[1]}" if se else '')+(f"~{p}" if p is not None else '') for d,a,b,se,p in ts)
def utanfor(only):
    """Tiderna då det INTE är tillåtet, när beslutet bara tillåter vissa tider."""
    if any(se or p is not None for _,_,_,se,p in only):return None
    if any(c.isdigit() for d,*_ in only for c in d):return None
    out=[]
    for c in 'wbr':
        at=0
        for a,b in sorted((a,b) for d,a,b,_,_ in only if c in d):
            if a>at:out.append([c,at,a,None,None])
            at=max(at,b)
        if at<1440:out.append([c,at,1440,None,None])
    return out
def tolka(b):
    """-> (kod, orsak). Kod: "slag|inte för vanliga bilar|städning|tidsgräns[,tider]"."""
    if 'ändamålsplats' in b or 'lastplats' in b.lower():
        r,e=decision(b)
        if not r:return None,e
        k={'last':'l','taxi':'t','skol':'s','stig':'a','annat':'o'}[r['p']]
        if any(a>=b for ts in (r['ban'],r['no'],r.get('maxt') or []) for _,a,b,_,_ in ts):return None,'tid över midnatt'
        mx=f"{r['max'] or ''}"+(','+kod(r['maxt']) if r.get('maxt') else '')
        return f"{k}|{kod(r['ban'])}|{kod(r['no'])}|{mx}",None
    r,e=parking(b)
    if not r:return None,e
    ban=[]
    if r['only']:
        ban=utanfor(r['only'])
        if ban is None:return None,'tillåten vissa tider'
    if any(a>=b for ts in (ban,r['no'],r['maxt']) for _,a,b,_,_ in ts):return None,'tid över midnatt'
    mx=(str(r['max'])+(','+kod(r['maxt']) if r['maxt'] else '')) if r['max'] else ''
    return f"{'x' if ban else 'p'}|{kod(ban)}|{kod(r['no'])}|{mx}",None

if __name__=='__main__':
    ut={};fel=collections.Counter()
    for f in sorted(os.listdir(sys.argv[1])):
        k,e=tolka(text(os.path.join(sys.argv[1],f)))
        ut[f[:-4]]={'kod':k} if k else {'fel':e}
        if e:fel[e[:90]]+=1
    json.dump(ut,open(sys.argv[2],'w'),ensure_ascii=False)
    print(len(ut),'beslut,',sum('kod' in v for v in ut.values()),'tolkade')
    for k,v in fel.most_common(25):print('  ',v,k)
