/* Experimental project scale on the existing Streets camera. Never scan, pin,
   import a session, read message bodies, or turn an actor into a project. */
'use strict';
window.wayzEvolutions=(()=>{
  const metrics={indexed:0,layouts:0,painted:0,projects:0,reads:0,hits:0};
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  const date=t=>new Date(t*1000).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const kinds=new Map(Object.entries({component:'Contains',rebuild:'Rebuilt as',lesson:'Informed',
    fork:'Forked as',variant:'Variant',adaptation:'Adapted by',engine:'Powers',parallel:'Parallel work',
    continuation:'Continued as',reuse:'Reused by',integration:'Integration'}));
  const clean=(s,n=80)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x1f]/.test(s)?s.trim():'';
  const array=(v,max=80)=>Array.isArray(v)?v.slice(0,max):[];
  let generation=0,scope='',ready=false,failed=false,entries=[],facts={},selected='',opening='',loadedAt=0;
  let read,refresh,summaries=new WeakMap(),boardsSize=0,opaque=false,timer=0,pending='',flight=0;
  const cache=new Map();
  // Counters are a separate observation window. Never add them to Atlas totals.
  const number=(v,limit=1e6)=>Number.isFinite(v)?Math.max(0,Math.min(limit,Math.floor(v))):0;
  const recent=new Map();
  let period=null,offset=0;
  // Stable within one snapshot. No session identifiers, paths or message bodies.
  const archive=new Map(),pairs=new Map();
  let universe=null;
  function readMemory(doc){
    archive.clear();pairs.clear();universe=null;
    if(doc?.memory?.version!==1||!period)return;
    const totals={Claude:0,Codex:period.mapped+period.unassigned,shared:0,first:period.from};
    for(const row of array(doc.memory.sessions,4000)){
      if(!Array.isArray(row))continue;
      const [engine,a,b,members]=row;
      if(!['Claude','Codex'].includes(engine)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||
        a<1||a>b||b>period.to||engine==='Codex'&&b>=period.from)continue;
      const links=new Map();
      for(const entry of array(members,72)){
        if(!Array.isArray(entry)||!clean(entry[0])||!Number.isSafeInteger(entry[1])||entry[1]<0||
          engine==='Claude'&&entry[1]===0)continue;
        links.set(entry[0],number(entry[1]));
      }
      if(!links.size)continue;
      totals[engine]++;totals.first=Math.min(totals.first,a);
      if(links.size>1)totals.shared++;
      for(const [name,edits] of links){
        if(!archive.has(name))archive.set(name,[]);
        const peers=[...links.keys()].filter(k=>k!==name);
        archive.get(name).push({engine,since:a,last:b,edits,peers,parent:-1,side:false,
          topic:peers.length?'Shared work with '+peers.slice(0,2).join(', '):edits?'Indexed edits':'Named session'});
        for(const k of peers)if(name<k){
          const pair=JSON.stringify([name,k]);pairs.set(pair,(pairs.get(pair)||0)+1);
        }
      }
    }
    for(const records of archive.values())records.sort((a,b)=>b.last-a.last);
    universe=totals;
  }
  const trackList=n=>n?.sessions||n?.recent?.tracks||[];
  const dated=n=>n.lab&&Number.isFinite(n.observed)&&n.name!=='Unassigned';
  function memoryLines(ctx,n,at,y,scale){
    if(!n.memory?.length)return;
    const c=palette();ctx.save();ctx.globalAlpha*=.9;
    let prev=Infinity;
    for(const row of n.memory){
      const x=at(row.last);
      if(prev-x<1.8)continue;
      const r=scale*(row.peers.length?3.3:2.45);
      ctx.fillStyle=row.engine==='Claude'?c.claude:c.active;
      ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.fill();
      prev=x;
    }
    ctx.restore();
  }
  function sharedEvidence(ctx,p,at,y,small){
    const n=p.s;
    if(!p.branch||!n.memory)return;
    const rows=n.memory.filter(t=>p.branch===n.name?t.peers.length:t.peers.includes(p.branch));
    if(!rows.length)return;
    const c=palette(),radius=small?4.2:5.6;
    ctx.save();ctx.strokeStyle=c.claude;ctx.fillStyle=c.edge;ctx.lineWidth=1.65;
    let last=Infinity;
    for(const t of rows){
      const x=at(t.last);
      if(last-x<radius*2+1)continue;
      last=x;
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
      mark(ctx,x,y,c.claude,2.3);
    }
    ctx.restore();
  }
  function lifetime(ctx,t,y,at,color){
    // Endpoints are a session's first and last observations, not a timesheet.
    const x=at(t.since),end=at(t.last);
    if(end-x>7){
      ctx.save();ctx.strokeStyle=color;ctx.lineWidth=1.15;ctx.setLineDash([2,5]);ctx.globalAlpha*=.48;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(end,y);ctx.stroke();ctx.restore();
      mark(ctx,x,y,color,3.6,true);
    }
    mark(ctx,end,y,color,4.6);
  }
  // Local corrections are scoped to this board and landmark revision. They
  // never alter a transcript or shift the parent indices of existing tracks.
  const reviewKey=()=> 'wayz-lab-decisions-v1/'+scope;
  function choices(){
    try{return new Map(JSON.parse(localStorage.getItem(reviewKey())||'[]'));}catch{return new Map();}
  }
  function decision(index,name){
    const values=choices();
    if(name)values.set(index,name);else values.delete(index);
    localStorage.setItem(reviewKey(),JSON.stringify([...values]));
    activity(facts);
  }
  function reviewRows(){
    const source=facts.activity?.items?.find(t=>t.project==='Unassigned')?.tracks||[];
    const map=choices();
    return source.map((t,i)=>({index:i,assigned:map.get(i)||'',since:t.since,last:t.last,
      sent:number(t.sent),calls:number(t.calls),windows:number(t.windows)})).sort((a,b)=>b.since-a.since);
  }
  function reviewed(items){
    if(!universe||!scope)return items;
    const decisions=choices();
    if(!decisions.size)return items;
    const groups=new Map(items.map(c=>[c.project,[...c.tracks]]));
    const pending=groups.get('Unassigned')||[];
    groups.set('Unassigned',[]);
    pending.forEach((t,i)=>{
      const label=decisions.get(i),known=label&&label!=='Unassigned'&&(groups.has(label)||archive.has(label)||
        facts.districts?.some(d=>d.projects?.some(p=>p.name===label)));
      if(known){
        if(!groups.has(label))groups.set(label,[]);
        groups.get(label).push({...t,topic:'Confirmed assignment',why:'Confirmed here',parent:-1,side:false});
        period.mapped++;period.unassigned--;
      }else groups.get('Unassigned').push({...t,side:false,parent:-1});
    });
    return [...groups].map(([project,tracks])=>({project,tracks}));
  }
  function activity(doc){
    recent.clear();period=null;readMemory(null);
    const a=doc?.activity;
    if(!Number.isSafeInteger(a?.start)||!Number.isSafeInteger(a?.end)||a.start<1||a.end<=a.start||a.end-a.start>31*86400)return;
    period={from:a.start,to:a.end,total:number(a.considered),unassigned:number(a.unassigned),missing:number(a.unavailable),
      mapped:number(a.counted),days:Math.ceil((a.end-a.start)/86400)};
    readMemory(doc);
    for(const city of reviewed(array(a.items,100))){
      if(!clean(city?.project))continue;
      const tracks=[];
      for(const t of array(city.tracks,120)){
        if(!clean(t?.topic)||!Number.isFinite(t.last)||!Number.isFinite(t.since)||t.since>t.last||t.last>a.end||t.last<a.start-300)continue;
        const why=clean(t.why,40),rank=number(t.rank,200);
        tracks.push({topic:t.topic,why,rank,coarse:!t.runs?.length,segments:stretches({...t,bins:array(t.bins,28).map(v=>number(v,384))},a.start,a.end),parent:Number.isInteger(t.parent)?t.parent:-1,side:t.side===true,sent:number(t.sent),replies:number(t.replies),
          calls:number(t.calls),windows:number(t.windows),since:t.since,last:t.last,bins:array(t.bins,28).map(v=>number(v,384))});
      }
      if(!tracks.length)continue;
      const sum=k=>tracks.reduce((v,t)=>v+t[k],0);
      const main=tracks.find(t=>!t.side&&!['Workspace only','Unassigned'].includes(t.why));
      const rest=tracks.filter(t=>t!==main);
      const thread=rest.find(t=>t.side&&t.topic!=='Side conversation')||rest[0];
      recent.set(city.project,{tracks,main,thread,sent:sum('sent'),replies:sum('replies'),calls:sum('calls'),
        last:Math.max(...tracks.map(t=>t.last)),weight:Math.min(1,(main?.rank||tracks[0].rank)*.009+Math.log2(tracks.length)*.055)});
    }
  }
  const kindOf=(r,t)=>t===r.main?'A plot':t.why==='Workspace only'?'Possible':t.why==='Unassigned'?'Preview':t.side?'B plot':'Also';
  const windows=t=>t.windows+' active window'+(t.windows===1?'':'s');
  function headline(n){
    const r=n.recent;
    if(!r||!r.main)return '';
    const branch=r.tracks.find(t=>t.side&&t.topic!=='Side conversation'&&t.topic!==r.main.topic);
    if(branch)return 'B  ·  '+branch.topic;
    return 'A  ·  '+r.main.topic;
  }
  const limit=h=>Math.max(2,Math.min(5,Math.floor((h-320)/85)));
  function pager(m,z,layout){
    const n=selected&&z>2.1&&layout.find(p=>p.s.id===selected)?.s;
    if(!n)return null;
    const count=trackList(n).length,size=limit(m.h);
    if(count<=size)return null;
    if(offset>=count)offset=0;
    return {from:offset+1,to:Math.min(count,offset+size),count,size};
  }
  function shift(page,step){offset=clamp(offset+step*page.size,0,Math.floor((page.count-1)/page.size)*page.size);}
  const subtitle=r=>{
    const weak=r.tracks.filter(t=>t.why==='Workspace only').length;
    const count=r.tracks.length-weak;
    return count+' chat'+(count===1?'':'s')+(weak?' + '+weak+' possible':'')+' · '+r.sent+' sent';
  };
  const stamp=s=>[s.id,s.events.length,s.last,s.events.at(-1)?.n].join('/');
  function unchanged(boards){
    return boardsSize===boards.size&&[...boards.values()].every(s=>summaries.get(s)?.stamp===stamp(s))&&
      (!ready||Date.now()-loadedAt<(failed?30000:180000));
  }
  function pause(){clearTimeout(timer);pending='';selected='';opaque=false;}
  function reset(){
    generation++;pause();activity(null);scope='';opening='';entries=[];facts={};cache.clear();
    ready=failed=false;loadedAt=0;refresh=read=null;summaries=new WeakMap();
  }
  async function evidence(s,e){
    if(!e)return {};
    const res=await fetch('/landmark?'+new URLSearchParams({key:window.LIVE,map:s.id,n:e.n,download:0}));
    if(!res.ok)throw Error();
    const doc=await res.json();
    if(doc?.schema!=='wayz.lab/1')throw Error();
    return doc;
  }
  function start(s,api,again){
    const e=able('landmarks')&&(s.assets||[]).filter(e=>e.kind==='landmark'&&e.asset?.name==='wayz-lab.json'&&
      e.asset.size>0&&e.asset.size<=262144&&Number.isSafeInteger(e.n)).at(-1);
    const id=s.id+'@'+(e?.n||0);
    if(id!==scope){
      reset();scope=id;opening=new URL(location.href).searchParams.get('district')||'';
    }
    read=api;refresh=again;
    if(flight===generation||ready&&Date.now()-loadedAt<(failed?30000:180000))return;
    const ticket=flight=generation;
    const pages=async()=>{
      const all=new Map();
      for(let offset=0;ticket===generation;){
        const part=await api('catalog',{kind:'Ours',basis:'activity',limit:80,offset});
        for(const row of part.rows)if(row.id&&row.name&&['Project','Product'].includes(row.kind))all.set(row.id,row);
        offset+=part.rows.length;
        if(!part.rows.length||offset>=part.total)break;
        await new Promise(resolve=>setTimeout(resolve,28));
      }
      return [...all.values()];
    };
    Promise.allSettled([pages(),evidence(s,e)]).then(([rows,doc])=>{
      if(ticket!==generation)return;
      if(rows.status==='fulfilled')entries=rows.value;
      if(doc.status==='fulfilled'){facts=doc.value;activity(facts);}
      failed=rows.status==='rejected'||doc.status==='rejected';
      flight=0;ready=true;loadedAt=Date.now();refresh?.();
    });
  }
  // Only a complete title, an explicit membership or a declared drive ID assigns work.
  function drive(s,here,preview){
    let d=summaries.get(s);const old=d;
    if(d?.stamp!==stamp(s)||d.here!==here){
      const t=s.ended||s.now(),g=s.graph(t),rows=[...g.places.values()];
      const states=rows.map(p=>s.latest(p.id,t)?.op);
      const reached=states.filter(op=>op==='arrive').length;
      const active=states.filter(op=>op==='drive'||op==='step').length;
      const blocked=states.filter(op=>op==='block').length;
      metrics.indexed+=Math.max(0,s.events.length-(d?.count||0));
      d={id:s.id,here,name:g.title||'Untitled drive',type:'Drive',born:s.t0,stamp:stamp(s),count:s.events.length,
        rows,opens:rows.filter(p=>p.opens).map(p=>({id:p.opens,title:p.title})),
        files:(s.assets||[]).map(e=>e.asset).filter(f=>f.name!=='wayz-lab.json'),
        sub:here?'Current drive':'Drive',detail:reached+'/'+rows.length+' reached'+(active?' · '+active+' driving':'')+
          (blocked?' · '+blocked+' blocked':''),ratio:reached/Math.max(1,rows.length)};
      if(here){
        const touched=!old?.trail||old.tail!==s.events[old.count-1]||
          s.events.slice(old.count).some(e=>['place','drop','change','map','area','way','take'].includes(e.o.op));
        d.tail=s.events.at(-1);
        if(touched){d.trail=preview(s,g,t);metrics.layouts++;}
        else{
          d.trail=old.trail;
          const colour=id=>{
            const op=s.latest(id,t)?.op;
            return op==='arrive'?'#269266':op==='block'?'#c34354':['drive','step'].includes(op)?'#2761da':'#7686a1';
          };
          for(const p of d.trail.points)p.colour=colour(p.id);
          for(const l of d.trail.lines)l.colour=colour(l.id);
        }
      }
      summaries.set(s,d);
    }
    return d;
  }
  function bucket(c){
    const n=c.name;
    if(c.members||c.ownership==='Included by you')return 'Your projects';
    if(/(?:^|[-_ ])(?:temp|copy|backup|proof|handoff|freshness|cache|test|archive|tmp)(?:$|[-_ ])/i.test(n)||
       ['Development folder','Edited workspace','Recorded edits'].includes(c.ownership))return 'Workspace previews';
    if(/speech|mouth|voice|audio|talk|record|sound|music|guitar|song|mic-|dictat/i.test(n))return 'Sound & speech';
    if(/phone|android|ios|watch|droid|mobile|keyboard/i.test(n))return 'Mobile';
    if(/canvas|image|video|design|draw|photo|film|paint|visual|animation/i.test(n))return 'Creative tools';
    if(/agent|genie|claude|codex|assistant|llm/i.test(n))return 'Agents';
    return c.group==='Creations'?'Lab projects':c.group||'Projects';
  }
  function drives(current,boards,preview,data){
    boardsSize=boards.size;
    const ctx=data.context||{},known=[...boards.values()].map(s=>drive(s,current===s,preview));
    for(const [id,ref] of Object.entries(ctx.refs||{})){
      const card=data.cards?.[ref];
      if(!boards.has(id)&&card?.kind==='Drive'&&card.name)known.push({id,name:card.name,card,born:0,
        sub:'Preview',type:'Drive',detail:card.events!=null?card.events+' events':'Explore phases'});
    }
    const byName=new Map(),assigned=new Map(),byRef=new Map(),projects=[];
    for(const c of entries){
      if(!byName.has(c.name))byName.set(c.name,[]);
      byName.get(c.name).push(c);
    }
    function add(c,area,info={},cards=[c],order=99){
      const component=clean(info.component),name=clean(info.name)||c.name;
      const d={id:'lab:'+c.id+(component?'/'+component:''),type:'Project',lab:true,name,area,order,component,
        proof:clean(info.proof,360),snapshot:clean(info.snapshot,78),cards:component?[]:cards,card:component?null:c,source:component?null:c.id,drives:[],
        sub:component?'Component':area==='Workspace previews'?'Preview':cards.length>1?cards.length+' editions':'Project',
        detail:clean(info.note)||[c.stamp,c.ownership].filter(Boolean).join(' · ')};
      if(d.snapshot){
        const h=history(d);
        const count=h?.rows&&!h.missing&&!h.uncounted?h.rows.length:Number.parseInt(d.snapshot,10);
        if(Number.isFinite(count))d.detail=d.detail.replace(/\d+ sessions?$/,count+' session'+(count===1?'':'s'));
      }
      d.recent=recent.get(name);d.memory=archive.get(name);
      const credible=d.recent?.tracks.filter(t=>t.why!=='Workspace only')||[];
      // A shared working directory is context, never a dated extension of
      // this project's road. Keep it available after stronger evidence.
      d.recentEnd=credible.length?Math.max(...credible.map(t=>t.last)):0;
      if(d.memory){
        const possible=d.recent?.tracks.filter(t=>t.why==='Workspace only')||[];
        const tracks=[...credible,...d.memory,...possible];
        d.sessions=tracks.map(t=>t.engine||!t.side?t:{...t,parent:tracks.indexOf(d.recent.tracks[t.parent])});
      }
      // Freeze positions to the first dated evidence, not the last update or
      // a date fetched on a subsequent zoom. A snapshot is a lower bound.
      if(facts.chronology===true||d.recent){
        const birth=number(info.createdAt,32503680000),start=number(info.observed,32503680000);
        const seen=Math.min(...credible.map(t=>t.since));
        d.days=array(info.commitDays,370).filter(day=>Array.isArray(day)&&day.length===3&&
          day.every(Number.isSafeInteger)&&day[0]>0&&day[0]<=day[1]&&day[1]<=(period?.to||32503680000)&&day[2]>0)
          .sort((a,b)=>a[0]-b[0]);
        const historyStart=d.memory?Math.min(...d.memory.map(t=>t.since)):Infinity;
        d.observed=Math.min(birth||Infinity,start||Infinity,seen,d.days[0]?.[0]??Infinity,historyStart);
        d.dateKind=birth&&birth===d.observed?'created':start&&start===d.observed||d.days[0]?.[0]===d.observed?'evidence':'partial';
        d.dating=d.dateKind==='created'?'Recorded creation':d.dateKind==='partial'?'First activity in the Codex window':start===d.observed?clean(info.dating,90)||'Dated evidence':'First commit in sample';
        if(d.memory&&d.observed===historyStart&&birth!==historyStart){
          d.dateKind='evidence';d.dating='First indexed session start · exact edit time unknown';
        }
      }
      if(c.preview){d.sample=true;d.sub='Session preview';d.card=null;d.cards=[];d.source=null;}
      const xy=array(info.position,4);
      if(xy.length===4&&xy.every(x=>Number.isFinite(x)&&x>=0&&x<=100))d.xy=xy;
      if(d.recent)d.detail=subtitle(d.recent);
      projects.push(d);
      if(!component)for(const item of cards)byRef.set(item.id,d);
      for(const id of array(info.drives))if(clean(id))assigned.set(id,d);
      return d;
    }
    function source(name){
      const matches=byName.get(clean(name))||[];
      return matches.length===1?matches[0]:matches.find(c=>c.path==='~/Creations/'+name);
    }
    for(const [i,area] of array(facts.districts,32).entries()){
      if(!clean(area?.name))continue;
      for(const info of array(area.projects,32)){
        const alias=clean(info?.name);
        const c=source(info?.source)||(info?.preview&&recent.has(alias)?{id:'preview:'+alias,name:alias,preview:true}:null);
        if(!c||!clean(info.component)&&byRef.has(c.id))continue;
        const cards=[...new Set([c,...array(info.also,12).map(source).filter(a=>a&&!byRef.has(a.id))])];
        add(c,area.name,info,cards,i);
      }
    }
    for(const c of entries)if(!byRef.has(c.id))add(c,bucket(c));
    const named=new Set(projects.map(p=>p.name));
    for(const k of archive.keys())if(!named.has(k)){
      add({id:'indexed:'+k,name:k,preview:true},'Lab history',{name:k});
    }
    for(const [id,name] of Object.entries(ctx.projects||{}))if(!byRef.has(id)&&name)
      add({id,name,ownership:'Defined by you'},'Your projects');
    const titles=new Map();
    for(const d of projects)for(const k of new Set([key(d.name),...d.cards.map(c=>key(c.name))]))
      if(k.length>=4)titles.set(k,titles.has(k)?null:d);
    const plain=[],owner=new Map();
    for(const d of known){
      const members=(ctx.memberships?.[d.id]||[]).map(k=>byRef.get(k)).filter(Boolean);
      const parent=assigned.get(d.id)||members[0]||titles.get(key(d.name));
      if(parent){
        for(const p of new Set([parent,...members]))p.drives.push(d);
        if(d.here)Object.assign(parent,{id:d.id,here:true,trail:d.trail,ratio:d.ratio,detail:d.detail,sub:'Current project',born:d.born});
        owner.set(d.id,parent);
      }else{
        const n={...d,area:d.here?'Current work':'Other drives',order:d.here?1:100,drives:[d]};
        plain.push(n);owner.set(d.id,n);
      }
    }
    for(const p of [...projects,...plain]){
      p.opens=p.drives.flatMap(d=>d.opens||[]).map(o=>({...o,id:owner.get(o.id)?.id})).filter(o=>o.id&&o.id!==p.id);
      p.files=p.drives.flatMap(d=>d.files||[]);
      p.search=[p.area,...(p.memory||[]).map(t=>t.engine),p.recent?'Codex':'',...(p.recent?.tracks||[]).map(t=>t.topic),...p.cards?.map(c=>c.name)||[],...p.drives.flatMap(d=>[d.name,...(d.rows||[]).map(r=>r.title)])].join(' ');
      if(p.drives.length&&!p.here&&p.lab)p.detail=p.drives.length+' mapped '+(p.drives.length===1?'drive':'drives');
    }
    metrics.projects=projects.length;
    return [...projects,...plain];
  }
  function related(list,data,edits,suggest,query){
    const g=Relations.build(list,data,edits,false),names=new Map();
    for(const n of list)names.set(n.name,names.has(n.name)?null:n);
    function connect(a,b,kind,label,reason){
      if(!a||!b||a===b||!reason||g.lookup.get(a.id).some(e=>e.kind===kind&&e.ids.includes(b.id)))return;
      const edge={from:a.id,to:b.id,kind,label,reason,ids:[a.id,b.id]};
      g.links.push(edge);for(const id of edge.ids)g.lookup.get(id).push(edge);
    }
    for(const f of array(facts.links,200))if(kinds.has(f?.kind))
      connect(names.get(f.from),names.get(f.to),f.kind,kinds.get(f.kind),clean(f.proof,360));
    for(const [pair,count] of pairs){
      const [left,right]=JSON.parse(pair);
      connect(names.get(left),names.get(right),'shared','Shared edits',count+' indexed Claude session'+(count===1?'':'s')+' with edits in both projects. This does not establish ancestry.');
    }
    // Only indexed edits in both projects qualify. Workspace presence is insufficient.
    const editsByActor=new Map(),drives=new Map();
    for(const n of list){
      for(const d of n.drives){
        connect(drives.get(d.id),n,'project','Shared drive','Explicitly grouped in both projects');
        drives.set(d.id,n);
      }
      for(const row of history(n)?.rows||[])if(row.edits){
        connect(editsByActor.get(row.actor),n,'shared','Shared edits','The same indexed session edited both projects. Order is unknown.');
        editsByActor.set(row.actor,n);
      }
    }
    // Titles provide context for the inspector only, never ancestry or project membership.
    const main=list.find(n=>n.here),terms=new Map();
    for(const n of list){
      n.context=[];const k=n.name.toLowerCase();
      if(k.length>=5&&names.get(n.name)&&n!==main)terms.set(k,n);
    }
    if(main)for(const d of main.drives)for(const row of d.rows||[]){
      const title=row.title||'',example=/\b(example|e\.g\.|for instance|such as)\b|לדוגמ[אה]|למשל|כדוגמ[אה]/i.test(title);
      const words=title.toLowerCase().match(/[\p{L}\p{N}_-]+/gu)||[];
      for(let i=0;i<words.length;i++)for(let len=1;len<=3&&i+len<=words.length;len++){
        const n=terms.get(words.slice(i,i+len).join(' '));if(!n||main.context.some(a=>a.n===n))continue;
        main.context.push({n,example});n.context.push({n:main,example});
      }
    }
    if(period)for(const row of array(facts.activity.cross,64))if(Array.isArray(row))
      connect(names.get(row[0]),names.get(row[1]),'side','Side conversation','A side conversation continued under another named topic.');
    g.visible=g.links.filter(e=>!['group','file','project'].includes(e.kind));
    const keep=new Set(main?[main.id,...g.peers(main.id)]:[]);
    g.order=list.filter(n=>n.lab||keep.has(n.id)||query||n.context.length);
    return g;
  }
  function summary(g){
    const main=g.order.find(n=>n.here),count=main?.drives.find(d=>d.here)?.rows.length;
    if(universe)return universe.Claude+' Claude · '+universe.Codex+' Codex';
    if(period&&recent.size)return period.days+' days · '+period.mapped+' grouped · '+period.unassigned+' unassigned';
    return (count?count+' stops · ':'')+(!ready?'Finding projects…':failed?'Partial index · retrying':metrics.projects+' places · '+g.visible.length+' links');
  }
  const cacheKey=n=>(n.cards||[]).map(c=>c.id+'@'+c.stamp).join('/');
  function history(n){return cache.get(cacheKey(n));}
  function unpack(records){
    const rows=new Map(),phases=[];
    let missing=0,commits=0,uncounted=0;
    for(const {value:r} of records){
      if(!r?.phases){missing++;continue;}
      commits+=r.totals?.Commit||0;
      for(const phase of r.phases){
        phases.push({t:phase.toTime,title:phase.title,source:phase.source});
        let seen=0;
        for(const item of phase.items||[]){
          if(item.kind!=='Session'||!item.actor)continue;
          seen++;
          const edits=Number(/^(\d+) indexed edits\b/.exec(item.text)?.[1])||0;
          const old=rows.get(item.actor);
          const engine=item.actor.split(' · ')[0];
          const focus=edits?clean(item.text.split(' · ')[1],64):'';
          const row={actor:item.actor,engine,t:Math.max(item.t,old?.t||0),edits:edits+(old?.edits||0),
            focus:[...new Set([...(old?.focus||[]),focus].filter(Boolean))]};
          rows.set(item.actor,row);
        }
        uncounted+=Math.max(0,(phase.counts?.Session||0)-seen);
      }
    }
    return {rows:[...rows.values()].sort((a,b)=>a.t-b.t),phases:phases.sort((a,b)=>a.t-b.t),
      commits,missing,uncounted,at:Date.now()};
  }
  function load(n){
    if(!n?.cards?.length||!read)return;
    const id=cacheKey(n),item=cache.get(id);
    if(item&&(item.loading||Date.now()-item.at<(item.missing?15000:180000))){metrics.hits++;return;}
    const token=generation;
    cache.set(id,{...item,loading:true});metrics.reads+=n.cards.length;
    // At most two editions are inspected at once. Nothing else is subscribed.
    const queue=n.cards.map(c=>c.id),results=[];
    async function next(){
      while(queue.length&&generation===token){
        try{results.push({value:await read('phases',{source:queue.shift()})});}
        catch{results.push({});}
      }
    }
    Promise.all([next(),next()]).then(()=>{
      if(token!==generation)return;
      cache.set(id,unpack(results));
      while(cache.size>24)cache.delete(cache.keys().next().value);
      refresh?.();
    });
  }
  function select(n,immediate=true){
    if(!n?.lab)return;
    if(n.id!==selected)offset=0;
    selected=n.id;
    if(pending===n.id&&!immediate)return;
    clearTimeout(timer);pending=n.id;
    if(immediate)load(n);else timer=setTimeout(()=>{if(selected===n.id)load(n);},220);
  }
  function destination(list){
    if(!ready||!opening)return;
    const wanted=opening;opening='';
    return list.find(p=>p.s.lab&&!p.s.here&&key(p.s.name)===key(wanted));
  }
  function line(r){
    return r.engine+' · '+date(r.t)+' · '+(r.edits?r.edits+' indexed edits':'Workspace only');
  }
  function describe(n){
    const h=history(n);
    if(n.sample)return 'Session preview · not a mapped drive';
    if(n.component)return 'Component · history belongs to its parent';
    if(!h||h.loading)return n.snapshot?n.snapshot+' · refreshing…':'Loading indexed sessions…';
    if(h.missing&&!h.phases.length)return 'History unavailable · select again to retry';
    const count=h.rows.length;
    return (count?count+' session'+(count===1?'':'s'):'No indexed sessions')+
      ' · '+h.phases.length+' phases'+(h.commits?' · '+h.commits+' commits':'')+(h.missing||h.uncounted?' · partial':'');
  }
  function details(a,body,open,explore,focus){
    const {btn,text}=director;
    if(Number.isFinite(a.observed))body.append(text(date(a.observed)+' · '+a.dating+(a.dateKind==='partial'?' · Partial window':a.dateKind==='created'?'':' · Earliest evidence, creation unknown'),'p','av-hint'));
    if(a.memory?.length){
      const claude=a.memory.filter(t=>t.engine==='Claude').length;
      body.append(text('Project history · '+a.memory.length+' earlier records','b'),
        text(claude+' Claude · '+(a.memory.length-claude)+' Codex · '+a.memory.reduce((s,t)=>s+t.edits,0).toLocaleString()+' indexed edits. Diamonds mark session updates. A shared session counts once across the lab.','p','av-hint'));
    }
    if(a.recent?.tracks.some(t=>t.why==='Topic family'))body.append(text('Grouped by an explicit topic in the session name. No repository or ancestry was inferred.','p','av-hint'));
    if(a.days?.length)body.append(text(daySummary(a)+' · Dots show dated Git activity, including days without a mapped conversation.','p','av-hint'));
    if(a.recent){
      const r=a.recent;
      body.append(text('Codex · '+date(period.from)+' – '+date(period.to)+' · '+subtitle(r),'b'),
        text('A marks the strongest independent thread. B marks an attached conversation. Other matches keep their own evidence. Activity counts distinct five-minute windows, not hours worked.','p','av-hint'));
      for(const t of r.tracks){
        body.append(text(kindOf(r,t)+' · '+t.topic+' · '+date(t.since)+' – '+date(t.last),'b'),
          text(t.why+' · '+t.sent+' sent · '+t.replies+' replies & updates · '+t.calls+' actions · '+windows(t),'p','av-hint'));
      }
    }
    if(period&&a.here)body.append(text('Recent snapshot · '+period.mapped+' grouped, '+period.unassigned+' unassigned, '+period.missing+' without countable activity. Atlas history below can overlap.','p','av-hint'));
    if(a.proof)body.append(text(a.proof,'p','av-hint'));
    for(const d of a.drives||[])if(!d.here)body.append(btn('Open drive '+d.name,()=>open(d),'',d.name+' · '+d.detail+' ↗'));
    if(a.lab&&!a.sample){
      const summary=text(describe(a),'p','av-hint');body.append(summary);
      const render=()=>{
        if(!body.isConnected)return;
        const h=history(a);summary.textContent=describe(a);
        if(h?.loading)return setTimeout(render,160);
        for(const r of h?.rows||[])body.append(text([line(r),...r.focus].join(' · '),'p','geo-agent'));
        if(h?.uncounted)body.append(text('Additional session events outside phase previews · '+h.uncounted,'p','av-hint'));
      };
      load(a);render();
      for(const c of a.cards)body.append(btn('Explore '+c.name,()=>explore(c),'','Explore phases · '+c.name));
    }
    if(a.context?.length)body.append(text('Title mentions · context only','b'));
    for(const item of a.context||[])body.append(btn('Find '+item.n.name,()=>focus(item.n),'',
      (item.example?'Example':'Mention')+' · '+item.n.name));
  }
  // Every x comes from one clock. Compress the older context as one linear
  // interval, never an independent transform for a project or a session.
  const DAY=86400;
  function timeAxis(first,end,split,linear=false){
    const a=first,b=Math.max(end,a+1),fold=!linear&&split>a&&split<b&&(split-a)>2*(b-split);
    const cut=fold?.36:1,hinge=fold?split:b;
    const at=t=>t<=hinge||!fold?cut*(t-a)/(hinge-a):cut+(1-cut)*(t-hinge)/(b-hinge);
    const time=x=>x<=cut||!fold?a+x*(hinge-a)/cut:hinge+(x-cut)*(b-hinge)/(1-cut);
    return {a,b,hinge,cut,fold,at,time};
  }
  function stretches(t,from,to){
    const ranges=[],bins=t.bins||[],span=to-from;
    const start=Math.max(t.since,from),end=Math.min(t.last,to);
    if(start>end)return ranges;
    if(Array.isArray(t.runs)&&t.runs.length&&t.runs.length%2===0&&t.runs.length<=256){
      let count=0;
      for(let i=0;i<t.runs.length;i+=2){
        const [s,n]=[t.runs[i],t.runs[i+1]],last=s+(n-1)*300;
        if(!Number.isInteger(s)||!Number.isInteger(n)||n<1||s<t.since||last>t.last||s<=ranges.at(-1)?.[1]){count=-1;break;}
        ranges.push([Math.max(from,s),Math.max(from,last),n]);count+=n;
      }
      if(count===t.windows&&ranges[0]?.[0]===start&&ranges.at(-1)?.[1]===end)return ranges;
      ranges.length=0;
    }
    // Older snapshots retain counts per bin, not exact times inside it.
    // Locate a bin only inside the known bounds. Never fill unknown gaps.
    for(const [i,n] of bins.entries()){
      if(!n)continue;
      const a=Math.max(start,from+span*i/bins.length),b=Math.min(end,from+span*(i+1)/bins.length);
      if(a<=b)ranges.push([a,b,n]);
    }
    return ranges.length?ranges:[[start,start,1],...(end===start?[]:[[end,end,1]])];
  }
  const queryFlag=k=>new URL(location.href).searchParams.get(k);
  let linear=queryFlag('clock')==='linear';
  let night=queryFlag('night')==='1'||(queryFlag('night')!=='0'&&matchMedia('(prefers-color-scheme: dark)').matches);
  function calendar(list){
    const times=list.filter(n=>n.xy&&Number.isFinite(n.observed)).map(n=>n.observed);
    if(universe)times.push(universe.first,...array(facts.districts,32).flatMap(d=>array(d.projects,32).map(p=>p.observed).filter(t=>Number.isSafeInteger(t)&&t>0)));
    if(!times.length)return null;
    const last=Math.max(...times,period?.to||0,...list.map(n=>n.days?.at(-1)?.[1]||0));
    return timeAxis(Math.min(...times,period?.from||Infinity),last,period?.from,linear);
  }
  const roadEnd=n=>Math.max(n.observed,n.days?.at(-1)?.[1]||0,n.memory?.[0]?.last||0,n.recentEnd||0);
  function placeTime(list,axis,w,h){
    const small=w<710,margin=small?24:Math.min(92,w*.072),width=w-2*margin;
    const available=h-(small?276:215),inset=Math.max(0,available*(small?.055:.105));
    const top=(small?164:126)+inset;
    const height=Math.max(286,available-2*inset);
    const loc=new Map(),busy=[];
    const dated=list.filter(n=>n.xy&&Number.isFinite(n.observed));
    const rows=axis.collection?dated:dated.sort((a,b)=>(a.here?-1:b.here?1:a.order-b.order)||a.observed-b.observed);
    for(const n of rows){
      const x=(axis.at(n.observed)-.5)*width;
      const y0=top+height*clamp((n.xy[small?3:1]-7)/90);
      const yStep=small?27:36;
      // Moving a caption vertically is safe. Moving a dated point sideways is not.
      const labelWidth=Math.min(w*.34,Math.max(small?63:90,n.name.length*(small?6.6:8.6)+14));
      const left=clamp(x+w/2-labelWidth/2,7,w-7-labelWidth);
      const last=roadEnd(n);
      const ext=Math.max(left+labelWidth,(axis.at(last)-.5)*width+w/2);
      const l=Math.min(left,x+w/2),candidates=[];
      for(let y=top;y<=top+height;y+=3){
        let cost=Math.abs(y-y0);
        for(const other of busy)if(l<other.ext+9&&ext+9>other.l){
          cost+=Math.max(0,yStep-Math.abs(y-other.y))*14;
        }
        candidates.push({y,cost});
      }
      const y=candidates.sort((a,b)=>a.cost-b.cost)[0].y;
      busy.push({l,ext,y});loc.set(n.id,{x,y:y-h/2,area:n.area,tone:n.order,clock:axis,width});
    }
    return loc;
  }
  const palette=()=>night?{ink:'#eef3fb',muted:'#a8bcd3',active:'#63e5ff',side:'#c5adff',claude:'#ffac83',light:'#8298b4',
    edge:'#0d1929',grid:'#9cbedc66',area:['#63dec4','#7eb4ff','#ffc783','#d3adff']}:
    {ink:'#17354c',muted:'#365468',active:'#125bc7',side:'#7850b1',claude:'#af4d22',light:'#63788c',
    edge:'#ffffff',grid:'#325d812b',area:['#087d74','#225caf','#ad5b20','#804ca0']};
  function setOption(field){
    if(field==='night')night=!night;else linear=!linear;
    const u=new URL(location.href);
    u.searchParams.set('clock',linear?'linear':'focus');u.searchParams.set('night',night?'1':'0');
    window.history.replaceState(window.history.state,'',u);
  }
  // Draw the same Streets blocks in a separate, reusable night tile. The
  // ordinary street raster must be untouched when the experiment is disabled.
  let darkTile;
  function nightTile(){
    if(darkTile)return darkTile;
    if(!Streets.town)Streets.build();
    const tile=document.createElement('canvas'),g=tile.getContext('2d'),t=Streets.town;
    const w=4600,h=3300;
    tile.width=w*.48;tile.height=h*.48;
    g.fillStyle='#101e30';g.fillRect(0,0,tile.width,tile.height);
    for(const i of [0,1])for(const j of [0,1]){
      g.save();g.scale(.24,.24);g.translate(i*w,j*h);
      g.beginPath();g.rect(0,0,w,h);g.clip();g.translate(i*w,j*h);
      g.scale(i?-1:1,j?-1:1);g.translate(1230,960);
      g.fillStyle='#102b32';g.fill(t.parks);
      g.fillStyle='#132338';g.fill(t.houses);
      for(const [p,c,size] of [[t.river,'#0b3450',88],[t.lanes,'#192b3e',9],[t.streets,'#21364c',20]]){
        g.strokeStyle=c;g.lineWidth=size;g.stroke(p);
      }
      g.restore();
    }
    return darkTile=tile;
  }
  function nightGround(ctx,S){
    const tile=nightTile(),{cam,view,w,h}=S;
    const level=Math.max(1,2**Math.ceil(Math.log2(.09/cam.k)));
    const k=level*cam.k/.24,tw=tile.width*k,th=tile.height*k;
    const [ox,oy]=cam.screen(-1230*level,-960*level,view);
    for(let x=ox-Math.ceil(ox/tw)*tw;x<w;x+=tw)
      for(let y=oy-Math.ceil(oy/th)*th;y<h;y+=th)
        ctx.drawImage(tile,Math.floor(x),Math.floor(y),Math.ceil(tw)+1,Math.ceil(th)+1);
  }
  function timeLabel(t,clock=false){
    const d=new Date(t*1000);
    return clock?d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):date(t);
  }
  function ruler(ctx,axis,xAt,w,top,bottom,small,m){
    const left=xAt(axis.a),right=xAt(axis.b);
    if(m&&right>left)m.timeline={left,right,top,bottom,
      time:x=>axis.time((x-left)/(right-left)),
      fine:x=>axis.fold?x>xAt(axis.hinge):axis.b-axis.a<=31*DAY};
    const c=palette(),gap=small?58:81;
    const pieces=axis.fold?[[axis.a,axis.hinge],[axis.hinge,axis.b]]:[[axis.a,axis.b]];
    let prev=-1e5;
    if(xAt(axis.a)>=22&&xAt(axis.a)<w-25){
      prev=xAt(axis.a);
      caption(ctx,date(axis.a),prev,top,small?10.5:12,c.muted,670);
    }
    const step=[300,900,1800,3600,7200,14400,21600,43200,DAY,2*DAY,4*DAY,7*DAY,14*DAY,30*DAY,60*DAY,90*DAY,180*DAY,365*DAY];
    for(const [a,b] of pieces){
      const dx=xAt(b)-xAt(a);
      if(dx<=0||xAt(b)<0||xAt(a)>w)continue;
      const delta=step.find(v=>dx*v/(b-a)>gap)||365*DAY;
      // Align ticks to the local calendar. A DST change must not move midnight.
      const dt=new Date(a*1000);dt.setHours(0,0,0,0);
      if(delta>=30*DAY)dt.setDate(1);
      for(let i=0;i<800;i++){
        const t=dt.getTime()/1000;
        if(t>b)break;
        if(delta>=30*DAY)dt.setMonth(dt.getMonth()+Math.round(delta/(30*DAY)));
        else if(delta>=DAY)dt.setDate(dt.getDate()+delta/DAY);
        else dt.setSeconds(dt.getSeconds()+delta);
        const x=xAt(t);
        if(t<a||x<21||x>w-24||x-prev<gap*.73||axis.fold&&Math.abs(x-xAt(axis.hinge))<54)continue;
        ctx.strokeStyle=c.grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,top+10);ctx.lineTo(x,top+14);ctx.stroke();
        const label=delta<DAY&&new Date(t*1000).getHours()!==0?timeLabel(t,true):date(t);
        caption(ctx,label,x,top,small?10.5:12,c.muted,600);prev=x;
      }
    }
    if(axis.fold){
      const x=xAt(axis.hinge);
      if(x>20&&x<w-20){
        ctx.lineWidth=1;ctx.strokeStyle=c.active;
        caption(ctx,'//  '+date(axis.hinge),x,top,small?10:12,c.active,740);
      }
    }
  }
  function traceActivity(ctx,t,y,at,color,size,weak=false){
    const c=palette(),x=at(t.since),end=at(t.last);
    if(end< -20||x>ctx.canvas.width+20)return;
    const segments=t.segments||stretches(t,period.from,period.to);
    ctx.save();ctx.lineCap='round';
    if(end>x&&size>=4.5){
      ctx.globalAlpha*=.58;ctx.strokeStyle=color;ctx.lineWidth=1.25;ctx.setLineDash([2,5]);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(end,y);ctx.stroke();ctx.setLineDash([]);
      ctx.globalAlpha/=.58;
    }
    for(const [a,b,count] of segments){
      const l=at(a),r=at(b),thick=size+Math.min(2,Math.sqrt(count)*.38);
      if(r-l>1)stroke(ctx,[[l,y],[r,y]],color,thick,weak);
      mark(ctx,(l+r)/2,y,color,thick*.61,weak);
    }
    mark(ctx,x,y,color,size*.8,true);
    if(end-x>4)mark(ctx,end,y,color,size*.86,weak);
    ctx.restore();
  }
  const daySummary=n=>n.days.length+' Git day'+(n.days.length===1?'':'s')+' · '+date(n.days[0][0])+' – '+date(n.days.at(-1)[1]);
  function dayMarks(ctx,n,at,y,color,scale){
    if(!n.days?.length)return;
    ctx.save();ctx.fillStyle=color;ctx.strokeStyle=color;ctx.lineCap='round';
    // Events, not hours. Do not bridge the nights between work days.
    let last=-Infinity;
    for(const [a,b,count] of n.days){
      const l=at(a),r=at(b);
      if(r-last<1.3)continue;
      const size=scale*Math.min(3.1,1.5+Math.log1p(count)*.33);
      if(r-l>1.7){ctx.lineWidth=size;ctx.beginPath();ctx.moveTo(l,y);ctx.lineTo(r,y);ctx.stroke();}
      ctx.beginPath();ctx.arc(l,y,size,0,2*Math.PI);ctx.fill();last=r;
    }
    ctx.restore();
  }
  function projectRoad(ctx,p,at,z,small){
    const n=p.s,c=palette(),color=n.here?c.active:c.area[p.tone%4],y=p.sy;
    const tracks=n.recent?.tracks||[],main=n.recent?.main,compact=small&&z<1.5;
    const start=at(n.observed);
    // A hairline links observations within a single project. Strong marks
    // are reserved for actual activity, never inferred between observations.
    const finish=roadEnd(n);
    if(at(finish)-start>7){
      ctx.save();ctx.lineWidth=1.4;ctx.strokeStyle=color;ctx.globalAlpha*=night?.50:.42;
      ctx.setLineDash([1.5,3.5]);ctx.beginPath();ctx.moveTo(start,y);ctx.lineTo(at(finish),y);ctx.stroke();ctx.restore();
    }
    dayMarks(ctx,n,at,y,color,compact?.74:1);
    memoryLines(ctx,n,at,y-(main?6:0),compact?.78:1);
    const peers=tracks.filter(t=>t!==main&&!t.side&&!['Workspace only','Unassigned'].includes(t.why));
    // Independent threads share time but never acquire a parent from proximity.
    for(const [i,t] of peers.entries()){
      ctx.save();ctx.globalAlpha*=.68;
      traceActivity(ctx,t,y-(1+i%2)*(compact?3:4),at,color,1.6);
      ctx.restore();
    }
    if(main){
      traceActivity(ctx,main,y,at,color,compact?2.6:3.6);
      const related=tracks.filter(t=>t.side&&tracks[t.parent]===main&&t.since>=main.since);
      // Keep early side work on the overview, even when the parent's first
      // visible activity in this window happened later. Never invent a fork.
      const front=related.slice(0,compact?1:3);
      for(const t of tracks)if(t.side&&!front.includes(t)){
        ctx.save();ctx.globalAlpha*=.68;
        traceActivity(ctx,t,y-(compact?4:6),at,c.side,1.7);
        ctx.restore();
      }
      for(const [i,t] of front.entries()){
        const a=at(Math.min(main.last,t.since)),b=at(t.since),yy=y-(i+1)*(compact?5:6);
        ctx.beginPath();ctx.moveTo(a,y);ctx.bezierCurveTo(a,y-3,b,yy+3,b,yy);
        ctx.strokeStyle=c.side;ctx.lineWidth=1.4;ctx.stroke();
        traceActivity(ctx,t,yy,at,c.side,1.8);
      }
    }
    // Distinct glyphs for a recorded creation, first evidence, and a clipped preview.
    if(n.dateKind==='partial'){
      ctx.beginPath();ctx.moveTo(start-4,y-5);ctx.lineTo(start,y-5);ctx.lineTo(start,y+5);ctx.lineTo(start-4,y+5);
      ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    }else mark(ctx,start,y,color,n.here?6:4.5,n.dateKind!=='created');
    sharedEvidence(ctx,p,at,y-(main?6:0),small);
    p.pinY=y+(compact?11:14);
  }
  function sourceLabel(n){
    const possible=n.recent?.tracks.filter(t=>t.why==='Workspace only').length||0;
    const codex=(n.recent?.tracks.length||0)-possible+(n.memory?.filter(t=>t.engine==='Codex').length||0);
    const claude=n.memory?.filter(t=>t.engine==='Claude').length||0;
    return [codex&&codex+' Codex',claude&&claude+' Claude',possible&&possible+' possible'].filter(Boolean).join(' · ');
  }
  // Identify only nearby evidence. Empty space and long pauses still give
  // the calendar date without creating a claim of continuous activity.
  function nearby(layout,x,y){
    let picked=null,best=Infinity;
    for(const p of layout){
      if(!p.clock||p.focus>.1||Math.abs(y-p.sy)>14)continue;
      const n=p.s,at=p.clock.at;
      const px=t=>p.sx+(at(t)-at(n.observed))*p.timeWidth;
      const check=(a,b,label)=>{
        const left=px(a),right=px(b),dx=Math.max(0,left-x,x-right);
        if(dx>5)return;
        const distance=Math.hypot(dx,p.sy-y);
        if(distance<best){
          best=distance;
          picked={label:n.name+' · '+label,time:x<=left?a:x>=right?b:null};
        }
      };
      check(n.observed,n.observed,n.dateKind==='created'?'Created':n.dateKind==='partial'?'Partial window':'First evidence');
      for(const t of n.memory||[])check(t.last,t.last,t.engine+(t.peers.length?' · '+(t.peers.length+1)+' projects':''));
      for(const t of n.recent?.tracks||[])if(t.why!=='Workspace only')
        for(const [a,b] of t.segments)check(a,b,'Codex · '+t.topic);
      for(const [a,b,k] of n.days||[])check(a,b,k+' commit'+(k===1?'':'s'));
    }
    return picked;
  }
  function labCaption(p,b,z,m,show,busy){
    const n=p.s,c=palette(),small=m.w<710,hero=p.focus>.45;
    const fade=(selected&&selected!==n.id?1-smooth(1.4,2.3,z):1)*(n.here||m.sparse?1:smooth(.49,.79,z));
    b.dataset.timeX=(p.projectX??p.sx).toFixed(3);
    const w=hero?Math.min(m.w-20,510):m.sparse?Math.min(m.w-18,212):Math.min(m.w-12,Math.max(n.here?158:86,n.name.length*(small?7:9)+25),small?141:222);
    const x=mix(clamp(p.projectX??p.sx,w/2+4,m.w-w/2-4),m.w/2,p.focus),y=p.pinY;
    if(n.memory)b.dataset.history=String(n.memory.length);
    b.dataset.timeEnd=String(roadEnd(n));
    const hidden=show*fade<.06||!hero&&(p.sx< -18||p.sx>m.w+18||y<m.top+9||y>m.h-53);
    b.hidden=hidden;
    if(hidden)return;
    const big=n.here||hero,collision=busy.some(k=>Math.abs(k.x-x)<(k.w+w)*.42&&Math.abs(k.y-y)<18);
    if(collision&&!big){b.hidden=true;return;}
    busy.push({x,y,w});
    b.classList.toggle('far',!m.sparse&&!hero&&z<1.32);
    const title=b.querySelector('b'),sub=b.querySelector('span');
    title.style.color=n.here||p.branch===n.name?c.active:c.ink;
    title.style.fontSize=(hero?(small?18:23):big?(small?14:18):small?11.5:14)+'px';
    title.style.fontWeight=big?'760':'650';
    if(sub){
      const value=hero&&n.memory?sourceLabel(n):hero&&n.recent?date(period.from)+' – '+date(period.to)+' · Codex':n.detail;
      if(sub.textContent!==value)sub.textContent=value;
      sub.style.color=c.muted;sub.style.display=hero||z>=1.5||m.sparse?'':'none';
    }
    const hint=b.querySelector('.geo-thread');if(hint)hint.style.display=m.sparse&&!hero?'':'none';
    b.style.opacity=show*fade;
    b.style.width=w+'px';b.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)';
  }
  function sessionRoads(ctx,p,m,at,alpha){
    const {w,h}=m,n=p.s,r=n.recent,small=w<710,c=palette();
    const tracks=trackList(n),cap=limit(h),from=offset>=tracks.length?0:offset,shown=tracks.slice(from,from+cap);
    const axis=n.memory||p.clock.collection?p.clock:timeAxis(period.from,period.to);
    const bottom=h-(small?124:110),start=m.top+88,step=Math.min(104,(bottom-start-26)/shown.length);
    const top=start+Math.max(0,(bottom-start-26-shown.length*step)/2);
    const totals=n.memory?n.memory.reduce((s,t)=>s+t.edits,0).toLocaleString()+' indexed edits · '+n.memory.filter(t=>t.peers.length).length+' shared sessions':
      r.sent+' sent · '+r.replies.toLocaleString()+' replies & updates · '+r.calls.toLocaleString()+' actions';
    p.pinY=top-80;ctx.save();ctx.globalAlpha=alpha;
    caption(ctx,totals,w/2,top-41,small?11:14,c.muted,600);
    if(p.focus>=.5)ruler(ctx,axis,at,w,top-10,top+step*shown.length-10,small,m);
    const position=i=>mix(p.sy,top+i*step+step*.52,p.focus);
    for(const [i,t] of shown.entries()){
      const parent=tracks[t.parent],j=shown.indexOf(parent);
      if(!t.side||j<0||j===i||t.since<parent.since)continue;
      const a=at(Math.min(t.since,parent.last)),b=at(t.since),y1=position(j),y2=position(i);
      ctx.save();ctx.globalAlpha*=.66;ctx.lineWidth=1.6;ctx.strokeStyle=c.side;ctx.setLineDash([4,4]);
      ctx.beginPath();ctx.moveTo(a,y1);ctx.bezierCurveTo(a,mix(y1,y2,.48),b,mix(y1,y2,.52),b,y2);ctx.stroke();ctx.restore();
    }
    for(const [i,t] of shown.entries()){
      const color=t.engine==='Claude'?c.claude:t===r?.main?c.active:t.side?c.side:c.muted,y=position(i);
      const weak=t.why==='Workspace only'||t.why==='Unassigned';
      if(t.engine)lifetime(ctx,t,y,at,color);else traceActivity(ctx,t,y,at,color,t===r.main?6:4,weak);
      const label=t.engine?t.engine+' · '+t.topic:(n.memory?'Codex · ':'')+kindOf(r,t)+' · '+t.topic;
      const center=(at(t.since)+at(t.last))/2;
      const x=small?w/2:clamp(center,Math.min(218,w*.3),w-Math.min(218,w*.3));
      const counts=t.engine?date(t.since)+(date(t.since)!==date(t.last)?' – '+date(t.last):'')+(t.edits?' · '+t.edits+(t.edits===1?' edit':' edits'):''):
        t.sent+' sent · '+t.replies+' updates · '+t.calls.toLocaleString()+' actions · '+t.windows+' window'+(t.windows===1?'':'s');
      caption(ctx,label,x,y-Math.min(19,step*.26),small?12:14.5,color,730,w-45);
      if(step>=55)caption(ctx,counts,x,y+Math.min(step*.3,19),small?10.5:12,c.muted,550,w-40);
    }
    const coarse=shown.some(t=>t.coarse);
    const foot=n.memory?(small?'Hollow marks · session bounds':'Indexed history shows session bounds · recent activity uses five-minute windows'):(small?'5 min windows':'Activity in 5 min windows')+(coarse?' · approximate bins':' · gaps show missing activity')+(small?'':n.sample?' · preview':' · Connections for sources');
    caption(ctx,foot,w/2,Math.min(bottom+14,top+shown.length*step+18),small?11:13,c.muted,600,w-60);
    ctx.restore();
  }
  function phaseRoads(ctx,p,m,x,alpha){
    const {w,h}=m,c=palette(),small=w<710,H=history(p.s);
    const axis=p.clock;
    const y=Math.max(m.top+85,h*.31);p.pinY=y-52;
    ctx.save();ctx.globalAlpha=alpha;
    caption(ctx,p.s.days?.length?daySummary(p.s):describe(p.s),w/2,y-21,small?11:14,c.muted,600,w-32);
    if(p.focus>=.5)ruler(ctx,axis,x,w,y+18,h-108,small,m);
    const phases=H?.phases||[],rows=(H?.rows||[]).filter(a=>a.t>=axis.a&&a.t<=axis.b);
    for(const a of phases)if(a.t>=axis.a&&a.t<=axis.b&&a.source==='Git')mark(ctx,x(a.t),y+70,c.area[0],4);
    dayMarks(ctx,p.s,x,y+70,c.area[p.tone%4],1.7);
    mark(ctx,x(p.s.observed),y+70,c.active,6,p.s.dateKind!=='created');
    caption(ctx,date(p.s.observed)+' · '+p.s.dating,w/2,y+100,small?11:14,c.ink,620,w-54);
    const room=Math.max(1,Math.floor((h-y-235)/38));
    for(const [i,a] of rows.slice(-room).entries()){
      const row=y+146+i*38;
      const at=x(a.t),right=at<w/2,dim=a.edits?c.ink:c.muted;
      const gap=Math.min(155,Math.max(68,(right?w-at:at)*.43));
      mark(ctx,at,row,a.edits?c.side:c.light,4,!a.edits);
      caption(ctx,line(a),at+(right?gap:-gap),row,small?11:13,dim,580,2*gap-24);
    }
    if(!rows.length)caption(ctx,describe(p.s),w/2,y+152,12,c.muted);
    ctx.restore();
  }
  function timeScene(ctx,layout,m,z,show,anchor){
    const c=palette(),small=m.w<710,axis=anchor.clock;
    const origin=anchor.sx-anchor.x*z;
    const hit=layout.find(p=>p.s.id===selected&&p.clock);
    const focus=hit?smooth(1.4,2.82,z):0;
    // Interpolate the camera, never the individual data. While tracks unfold
    // their timestamps stay vertically aligned with the fading project roads.
    const week=hit?.s.recent&&!hit.s.memory&&!axis.collection&&period;
    const start=week?axis.at(period.from):0,end=week?axis.at(period.to):1;
    const extent=week?m.w-2*(small?28:Math.max(96,m.w*.11)):anchor.width;
    const scale=Math.max(1,z/(small?3.85:3.35));
    const center=scale===1?m.w/2:hit?.sx??m.w/2;
    const at=t=>{
      const u=axis.at(t),x=origin+(u-.5)*anchor.width*z;
      return focus?mix(x,center+extent*scale*((u-start)/(end-start)-.5),focus):x;
    };
    m.sparse=layout.filter(p=>p.clock).length<6;
    m.top=Math.max(small?117:90,(m.bar||0)+23);
    ctx.save();ctx.globalAlpha=show*(1-focus);
    if(focus<1){
      if(focus<.5)ruler(ctx,axis,at,m.w,m.top,m.h-82,small,m);
      if(anchor.branch&&layout.some(p=>p.s.memory?.some(t=>t.peers.includes(anchor.branch)))&&z<1.3){
        caption(ctx,'◉  Shared edits · last session update',m.w/2,m.top+31,small?11:12,c.claude,680);
      }
      // District text floats in the negative space between its member streets.
      ctx.save();ctx.globalAlpha*=.85*(1-smooth(1.15,1.85,z));
      ctx.letterSpacing=small?'1px':'2px';
      for(const [i,d] of array(facts.districts,8).entries()){
        if(!clean(d?.name)||!Array.isArray(d.heading)||d.heading.length!==4)continue;
        const x=origin+m.w*(d.heading[small?2:0]/100-.5)*z;
        const members=layout.filter(p=>p.clock&&p.area===d.name);
        if(!members.length||x<55||x>m.w-55||m.sparse||axis.collection)continue;
        const ys=members.map(p=>p.sy);
        const base=Math.min(...ys)-26;
        const candidates=[0,-20,22,-46,48,74,100];
        // Anchor each district to its actual members, without obscuring a
        // project, a road or another district when the map compresses.
        const target=candidates.map(dy=>base+dy).find(y=>y>m.top+18&&y<m.h-88&&
          !m.titles.some(r=>Math.abs(r.x-x)<r.half+73&&Math.abs(r.y-y)<22)&&
          !layout.some(p=>p.clock&&x>p.sx-(small?84:140)&&x<Math.max(p.sx,at(roadEnd(p.s)))+(small?72:100)&&
            Math.abs(p.sy+7-y)<(z<.7?14:small?25:29)));
        if(target){
          const label=d.name.toUpperCase()+(z<.71?'  ·  '+members.length:'');
          caption(ctx,label,x,target,small?9:z<.71?14:12,c.area[i%4],690);
          m.titles.push({x,y:target,half:ctx.measureText(d.name.toUpperCase()).width/2});
        }
      }
      ctx.restore();
    }
    for(const p of layout){
      p.focus=p===hit?focus:0;p.timeWidth=p.width*z;p.pinY=p.sy;p.projectX=p.clock?at(p.s.observed):p.sx;
      if(!p.clock||p.sy<0||p.sy>m.h||focus===1)continue;
      if(z<.79&&!p.s.here&&!m.sparse){
        ctx.save();ctx.globalAlpha*=smooth(.4,.79,z);
        projectRoad(ctx,p,at,z,small);ctx.restore();
      }else projectRoad(ctx,p,at,z,small);
    }
    ctx.restore();
    if(focus>0){
      const originY=hit.pinY;
      if(trackList(hit.s).length)sessionRoads(ctx,hit,m,at,show*focus);
      else phaseRoads(ctx,hit,m,at,show*focus);
      hit.pinY=mix(originY,hit.pinY,focus);
    }
    metrics.painted=layout.filter(p=>p.clock&&p.sy>=0&&p.sy<=m.h).length;
  }
  function arrange(list,g,cols,dx,dy,w,h,filtered){
    const points=new Map(),areas=new Map(),narrow=w<710;
    function put(n,x,y,area,tone){
      points.set(n.id,{x,y,area,tone});
    }
    if(universe&&list.length&&list.every(dated)&&(filtered||list.some(n=>!n.xy))){
      const ranked=list.map((n,i)=>({...n,xy:[0,7+90*(i+.5)/list.length,0,7+90*(i+.5)/list.length]}));
      // Paging is a change in vertical coverage only.
      const span=g.timeMembers?.length?g.timeMembers:list;
      const first=Math.min(...span.map(n=>n.observed));
      const last=Math.max(...span.map(roadEnd));
      const clock=timeAxis(first,Math.max(first+DAY,last),period?.from,linear);
      clock.collection=true;
      return placeTime(ranked,clock,w,h);
    }
    if(filtered&&g.order.some(n=>n.xy&&n.here)&&list.some(n=>n.xy&&Number.isFinite(n.observed))){
      const positions=placeTime(g.order,calendar(g.order),w,h);
      // Search and branch filters remove marks without moving the remaining dates.
      if(list.every(n=>positions.has(n.id)))return positions;
    }
    if(filtered){
      const count=Math.min(list.length,narrow?2:4);
      list.forEach((n,i)=>put(n,((i%count)-(count-1)/2)*dx,(Math.floor(i/count)-.25)*dy,'',1));
      return points;
    }
    const custom=list.some(n=>n.xy)&&list.some(n=>n.here&&n.xy);
    const room=boxOf(w,h),axis=custom&&calendar(list);
    const places=axis&&placeTime(list,axis,w,h);
    for(const n of list){
      if(custom&&n.xy){
        const index=room.mobile?2:0;
        if(places?.has(n.id)){points.set(n.id,places.get(n.id));continue;}
        put(n,room.width*(n.xy[index]/100-.5),room.y+room.height*n.xy[index+1]/100-h/2,n.area,n.order);
        continue;
      }
      const area=n.area||'Drives';
      if(!areas.has(area))areas.set(area,{name:area,order:n.order,items:[]});
      areas.get(area).items.push(n);
    }
    const ranked=[...areas.values()].sort((a,b)=>a.order-b.order);
    const main=ranked.find(a=>a.items.some(n=>n.here))||ranked[0];
    const other=ranked.filter(a=>a!==main);
    const primary=custom?[]:[other[0],main,other[1]];
    const height=Math.max(425,h-(narrow?185:164)),top=(h-height)/2+12,space=height/3;
    for(const [j,group] of primary.entries()){
      if(!group)continue;
      const y=top+(j+.5)*space-h/2;
      const col=narrow?Math.min(group.items.length,2):Math.min(4,group.items.length);
      const count=Math.min(group.items.length,narrow?4:col);
      const mainRow=group===main;
      let items=group.items.splice(0,count);
      if(mainRow){
        const here=items.find(n=>n.here)||group.items.find(n=>n.here);
        if(here&&!items.includes(here)){group.items.splice(group.items.indexOf(here),1);group.items.push(items.pop());items.unshift(here);}
        if(here){items=items.filter(n=>n!==here);items.splice(Math.floor(count/2),0,here);}
      }
      if(narrow&&j===0&&items.length===4)[items[2],items[3]]=[items[3],items[2]];
      if(narrow&&j===2&&items.length===4)[items[1],items[2]]=[items[2],items[1]];
      items.forEach((n,i)=>{
        let x=(i%col-(col-1)/2)*dx,py=y;
        if(narrow&&count>2){
          py+=(Math.floor(i/2)-.5)*space*.43;
          if(mainRow&&count===3){
            x=(i-1)*dx*.67;py=y+(i===1?-.098:.164)*space;
          }
        }else if(!mainRow)py+=(i%2?-.074:.074)*space;
        if(!narrow&&j===2&&i===1)py-=space*.048;
        if(narrow&&j===2)py-=12;
        put(n,x,py,group.name,j);
      });
    }
    let idx=0;
    for(const a of ranked){
      while(a.items.length){
        const side=idx%2?-1:1,ring=Math.floor(idx/2),batch=a.items.splice(0,narrow?6:12);
        const col=narrow?2:4;
        const x0=side*((custom?room.width:w)/2+dx*(.55+col*(ring%3)));
        const y0=(Math.floor(ring/3)%2?-1:1)*Math.ceil(Math.floor(ring/3)/2)*dy*3.5;
        batch.forEach((n,i)=>put(n,x0+side*dx*(i%col),y0+dy*(Math.floor(i/col)-1),a.name,idx+3));
        idx++;
      }
    }
    return points;
  }
  // Reuse the Streets raster. A canvas pattern repeated at a fractional
  // scale can re-sample the entire source on every frame in Firefox. Blit
  // only the visible copies of the two adjacent levels, aligned to pixels.
  function background(ctx,S,alpha){
    const {cam,view,w,h}=S,tile=Streets.tiles;
    ctx.save();
    ctx.globalAlpha=alpha;
    if(night){nightGround(ctx,S);ctx.restore();return;}
    ctx.fillStyle='#dfe6f1';ctx.fillRect(0,0,w,h);
    if(!tile||cam.k>.24){
      S.enter(ctx);Streets.backdrop(ctx,S);S.leave(ctx);ctx.restore();return;
    }
    const level=Math.max(0,Math.log(.18/cam.k)/Math.log(4)),i=Math.floor(level);
    const dpr=ctx.getTransform().a,round=v=>Math.round(v*dpr)/dpr;
    for(const [z,opacity] of [[i,1],[i+1,clamp((level-i-.54)/.46)]]){
      if(!opacity)continue;
      const k=4**z,tw=tile.width*k*cam.k/.24,th=tile.height*k*cam.k/.24;
      const [ox,oy]=cam.screen(-1230*k,-960*k,view);
      ctx.globalAlpha=opacity*alpha;
      for(let x=ox-Math.ceil(ox/tw)*tw;x<w;x+=tw){
        for(let y=oy-Math.ceil(oy/th)*th;y<h;y+=th){
          ctx.drawImage(tile,round(x),round(y),round(x+tw)-round(x),round(y+th)-round(y));
        }
      }
    }
    ctx.globalAlpha=alpha*.43*clamp(1-cam.k/.24);ctx.fillStyle='#eff3f7';ctx.fillRect(0,0,w,h);
    ctx.restore();
  }
  // Only the focused district reads project history.
  // Project positions and the native street tile share the original camera.
  const inks=['#087e7a','#325fbd','#a86727','#8750a3'];
  function boxOf(w,h){
    const mobile=w<710,margin=mobile?100:78;
    return {mobile,width:w,height:Math.max(460,h-margin-(mobile?98:66)),y:margin};
  }
  function labGround(ctx,p,m,z,S,show){
    if(!Streets.tiles&&!night){background(ctx,S,show);return;}
    const tile=night?nightTile():Streets.tiles,tw=tile.width*z*.74,th=tile.height*z*.74;
    ctx.save();ctx.globalAlpha=show;ctx.fillStyle=night?'#0e1b2c':'#eaf0f4';ctx.fillRect(0,0,m.w,m.h);
    ctx.globalAlpha=show*(night?.78:.88);
    const x0=p.sx-.45*tw,y0=p.sy-.47*th;
    for(let x=x0-Math.ceil(x0/tw)*tw;x<m.w;x+=tw)
      for(let y=y0-Math.ceil(y0/th)*th;y<m.h;y+=th)
        ctx.drawImage(tile,Math.floor(x),Math.floor(y),Math.ceil(tw)+1,Math.ceil(th)+1);
    ctx.restore();
  }
  // Geography is the original Streets artwork. Only the lettering and
  // routes carry district colour. Reuse tick order while the camera moves.
  const scales=new WeakMap();
  function terrain(ctx,layout,m,z,anchor,show){
    const frame=boxOf(m.w,m.h),mobile=frame.mobile;
    ctx.save();
    const x=anchor.sx-(anchor.x+m.w/2)*z,y=anchor.sy-(anchor.y+m.h/2)*z;
    ctx.globalAlpha=show*(1-smooth(1.22,2.25,z));
    if(facts.chronology===true&&z>.45){
      let ticks=scales.get(layout);
      if(!ticks){
        ticks=layout.filter(p=>p.s.xy&&Number.isFinite(p.s.observed)).sort((a,b)=>a.x-b.x)
          .map(p=>({x:p.x,label:date(p.s.observed)}));
        scales.set(layout,ticks);
      }
      const base=mobile?112:94;
      let last=-100,stamp='';
      for(const t of ticks){
        const at=x+(t.x+m.w/2)*z;
        if(at<26||at>m.w-26)continue;
        if(stamp===t.label||at-last<(mobile?57:78))continue;
        caption(ctx,t.label,at,base,mobile?10:12,'#506478',650);
        last=at;stamp=t.label;
      }
    }
    for(const [i,d] of array(facts.districts,8).entries()){
      if(!clean(d?.name))continue;
      const c=array(d.heading,4),j=mobile?2:0;
      if(c.length!==4||!c.every(Number.isFinite))continue;
      const tx=x+m.w*z*c[j]/100,ty=y+(frame.y+frame.height*c[j+1]/100)*z;
      if(tx<48||tx>m.w-48||ty<55||ty>m.h-24)continue;
      ctx.letterSpacing=mobile?'1px':'2px';
      caption(ctx,d.name.toUpperCase(),tx,ty+(mobile&&d.name.length>11?16*z:0),mobile?9:clamp(13*z,10,16),inks[i%4],760);
      ctx.letterSpacing='0px';
    }
    ctx.restore();
  }
  function stroke(ctx,points,colour,width,dashed=false){
    if(points.length<2)return;
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(let i=1;i<points.length-1;i++){
      const [x,y]=points[i],[a,b]=points[i+1];
      ctx.quadraticCurveTo(x,y,(x+a)/2,(y+b)/2);
    }
    ctx.lineTo(...points.at(-1));
    ctx.lineWidth=width+3;ctx.strokeStyle=night?'#0c192a':'#fff';ctx.stroke();
    ctx.setLineDash(dashed?[3,5]:[]);
    ctx.lineWidth=width;ctx.strokeStyle=colour;ctx.stroke();ctx.setLineDash([]);
  }
  function mark(ctx,x,y,c,r,open=false){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.lineWidth=open?1.8:1.6;const edge=night?'#0c192a':'white';ctx.strokeStyle=open?c:edge;ctx.fillStyle=open?edge:c;
    ctx.fill();ctx.stroke();
  }
  function routes(ctx,p,m,z,show){
    const r=p.s.recent,small=m.w<710;
    if(p.s.here||!r.main||z<.48)return;
    const alpha=show*smooth(.48,.84,z)*(1-smooth(1.55,2.65,z));
    if(alpha<=0)return;
    const scale=clamp(z,.4,1.6),width=scale*(small?69:Math.min(m.w*.15,142+60*r.weight));
    const y=p.sy-(small?23:34)*scale,x=p.sx;
    ctx.save();ctx.globalAlpha=alpha;
    const c=inks[p.tone%4]||'#436891',wave=small?4:8;
    const seed=r.main.sent+r.main.windows;
    const sequence=r.main.bins,peak=Math.max(...sequence,1);
    const bend=u=>wave*scale*(Math.sin((4+seed%5)*u+seed)*.56+.9*(u-.5)*(seed%3-1)-
      .52*sequence[Math.min(27,Math.floor(u*28))]/peak);
    const once=(u,i)=>[x+(u-.5)*width,y+bend(u)-i*scale];
    const pts=Array.from({length:15},(_,i)=>once(i/14,0));
    stroke(ctx,pts,c,small?2.6:3.4);
    const active=r.main.bins.map((v,i)=>v?i:-1).filter(v=>v>=0);
    for(const i of active){
      const [u,v]=once((i+.5)/28,0);
      mark(ctx,u,v,c,clamp(Math.sqrt(r.main.bins[i])*.7,2.2,small?3:5));
    }
    const branches=r.tracks.filter(t=>t.side&&r.tracks[t.parent]===r.main&&t.since>=r.main.since)
      .slice(0,small?1:3).sort((a,b)=>a.since-b.since);
    const when=t=>clamp((t-period.from)/(period.to-period.from));
    branches.forEach((t,i)=>{
      const u=when(t.since),v=Math.min(1,Math.max(u+.04,when(t.last)));
      const at=once(u,0),end=once(v,10+i*5+clamp(t.rank/15,1,5));
      stroke(ctx,[at,[mix(at[0],end[0],.35),at[1]],[mix(at[0],end[0],.65),end[1]],end],'#526f93',small?1.6:2.2);
      mark(ctx,...end,'#526f93',small?2.1:3.2);
    });
    ctx.restore();
  }
  function cityLabel(p,b,z,m,show,busy){
    const n=p.s,r=n.recent,mobile=m.w<710;
    const far=z<.76&&!p.focus,active=r&&r.main;
    const dated=Number.isFinite(n.observed);
    const w=p.focus>.2?Math.min(390,m.w-27):Math.min(mobile?132:245,(mobile?.336:.18)*m.w*clamp(z,.74,1.6));
    const y=p.pinY+(n.here?mobile?1:6:active&&p.focus===0?3:0);
    const priority=n.here||p.focus>.1;
    const collide=busy.some(k=>Math.abs(p.sx-k.x)<((k.w||122)+w)*(mobile?.36:.405)&&Math.abs(k.y-y)<(far?21:mobile?27:43));
    b.hidden=show<=0||!!(selected&&n.id!==selected&&z>2.7)||(!priority&&(z<.36||collide||mobile&&z<.63&&!active));
    if(b.hidden)return;
    busy.push({x:p.sx,y,w});
    b.classList.toggle('far',far);
    const title=b.querySelector('b'),sub=b.querySelector('span');
    const size=far?(mobile?10:12):p.focus>.35?(mobile?19:24):
      n.here?(mobile?14:21):active?(mobile?12:Math.round(14+6*r.weight)):(mobile?11:14);
    title.style.fontSize=size+'px';title.style.fontWeight=active||n.here?'760':'640';
    title.style.color=n.here?'#1159cf':'#1a354d';
    if(sub){
      const line=p.focus>.5&&r?date(period.from)+' – '+date(period.to)+' · Codex':n.here?(mobile?n.detail.split(' · ')[0]:n.detail):
        r?(r.main||r.tracks[0].why==='Unassigned'?subtitle(r):'Workspace only'):n.detail;
      const short=mobile&&line.includes(' possible · ')?line.split(' · ')[0]:line;
      const label=dated&&z<2.1&&!mobile&&!p.focus&&short.length<=23?date(n.observed)+' · '+short:short;
      if(sub.textContent!==label)sub.textContent=label;
      const hint=b.lastElementChild.lastElementChild;
      if(hint?.classList.contains('geo-thread')){
        hint.style.display=(!mobile||z>1.46)&&z>=.94&&z<2.5&&!p.focus?'':'none';
        hint.style.opacity=smooth(.91,1,z)*(1-smooth(1.48,2.5,z));
      }
      sub.style.fontSize=mobile?(line.includes(' possible · ')?'10px':'10.5px'):active?'12.5px':'11.5px';
      sub.style.display=far||mobile&&!active&&!n.here&&z<1.35?'none':'';
    }
    b.style.opacity=show*(priority?1:smooth(.33,.59,z));
    const lift=r&&r.main&&z>=.94&&(!mobile||z>1.46)&&z<2.5&&!p.focus?9:0;
    b.style.width=w+'px';b.style.transform='translate3d('+p.sx+'px,'+(y+lift)+'px,0) translate(-50%,-50%)';
  }
  function storylines(ctx,p,m,z,alpha){
    const n=p.s,r=n.recent,mobile=m.w<710,focus=p.focus;
    const w=Math.min(m.w-(mobile?44:164),mobile?510:885,m.dx*z*.94);
    const cap=limit(m.h),from=offset>=r.tracks.length?0:offset;
    const shown=r.tracks.slice(from,from+cap),x=p.sx,y=p.sy;
    const step=mobile?86:88,top=y-(shown.length-1)*step/2-14;
    p.pinY=mix(p.sy,top-113,focus);
    if(w<170||alpha<=0)return;
    ctx.save();ctx.globalAlpha=alpha;
    const shade=inks[p.tone%4]||'#2462b4';
    const totals=r.sent+' sent · '+r.replies.toLocaleString()+' replies & updates · '+r.calls.toLocaleString()+' actions';
    caption(ctx,totals,x,top-69,mobile?10.5:14,'#244966',600);
    const first=Math.min(...r.tracks.map(t=>t.since)),last=Math.max(...r.tracks.map(t=>t.last));
    const span=Math.max(4*3600,last-first),pad=.065*span;
    const left=first-pad,right=Math.max(left+span,last)+pad;
    const xAt=t=>x+w*(clamp((t-left)/(right-left))-.5);
    const steps=mobile?3:5,fmt=t=>new Date(t*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
    for(let i=0;i<=steps;i++){
      const t=left+(right-left)*i/steps,b=xAt(t);
      const tick=span>86400*4?date(t):span<86400&&date(left)===date(right)?fmt(t):date(t)+' · '+fmt(t);
      const tx=mobile?clamp(b,x-w/2+26,x+w/2-26):b;
      caption(ctx,tick,tx,top-39,mobile?9.5:12,'#415d78',550);
      ctx.strokeStyle='#47829b32';ctx.lineWidth=1;ctx.setLineDash([2,4]);
      ctx.beginPath();ctx.moveTo(b,top-25);ctx.lineTo(b,top+(shown.length-1)*step+18);ctx.stroke();ctx.setLineDash([]);
    }
    // Connect only the actual parent and child. The path is a faint underlay
    // so text and activity markers remain readable at every zoom level.
    ctx.save();ctx.globalAlpha*=.32;
    for(const [i,t] of shown.entries()){
      const parent=r.tracks[t.parent],j=shown.indexOf(parent);
      if(!t.side||j<0||j>=i||t.since<parent.since)continue;
      const a=xAt(Math.min(t.since,parent.last)),b=xAt(t.since),y1=top+j*step,y2=top+i*step;
      ctx.beginPath();ctx.moveTo(a,y1);ctx.bezierCurveTo(a+20,y1+20,b-25,y2-20,b,y2);
      ctx.lineWidth=1.6;ctx.strokeStyle='#685590';ctx.setLineDash([4,5]);ctx.stroke();
    }
    ctx.restore();
    for(const [i,t] of shown.entries()){
      const c=t===r.main?shade:t.side?'#6654af':'#526f86',yy=top+i*step;
      const l=xAt(t.since),end=xAt(t.last),range=Math.max(8,end-l);
      const curve=u=>yy+Math.sin(u*6.28+i*.7)*Math.min(9,range*.07);
      const pts=Array.from({length:18},(_,k)=>[l+k*range/17,curve(k/17)]);
      stroke(ctx,pts,c,t===r.main?5:3.5,t.why==='Workspace only');
      for(const [idx,count] of t.bins.entries())if(count){
        const xp=clamp(xAt(period.from+(period.to-period.from)*(idx+.5)/28),l,l+range);
        mark(ctx,xp,curve((xp-l)/range),c,clamp(Math.sqrt(count)+2,3,8),t.why==='Workspace only');
      }
      mark(ctx,l+range,curve(1),c,4.3,true);
      const title=kindOf(r,t)+' · '+t.topic;
      const xm=x+clamp((l+end)/2-x,-w/2+158,w/2-158);
      caption(ctx,title,xm,yy+24,mobile?13:16,c,750);
      caption(ctx,t.sent+' sent · '+t.replies+' replies & updates · '+windows(t),xm,yy+44,mobile?10.5:12,'#3f5574',550);
    }
    const end=top+(shown.length-1)*step+88;
    const hint=r.tracks.length>cap?'Each active window is 5 min':n.sample?'Session preview · no drive opened':'Connections for sources & project history';
    caption(ctx,hint,x,end,mobile?11:13,'#355774');
    ctx.restore();
  }

  function caption(ctx,msg,x,y,size,colour,weight=650,max=5000){
    ctx.font=weight+' '+size+'px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.strokeStyle=night?'#0b1627f2':'#ffffffdd';ctx.lineJoin='round';ctx.lineWidth=night?2.6:3.5;ctx.strokeText(msg,x,y,max);
    ctx.fillStyle=colour;ctx.fillText(msg,x,y,max);
  }
  function drawHistory(ctx,p,m,z,alpha){
    const h=history(p.s),x=p.sx,y=p.sy,small=m.w<710;
    const width=Math.min(m.w-54,m.dx*z*.86,800);
    if(width<156||alpha<=0)return;
    ctx.save();ctx.globalAlpha=alpha;
    const max=Math.max(2,Math.min(small?6:8,Math.floor((m.h-310)/44))),rows=h?.rows||[],shown=rows.slice(-max);
    const spacing=small?43:39,top=y-Math.max(50,shown.length*spacing/2);
    p.pinY=mix(y,top-61,alpha);
    caption(ctx,describe(p.s),x,top-5,small?11:14,'#234c67');
    if(h?.phases?.length){
      // Keep dense early work legible. Intervals use the square root of
      // elapsed seconds. Every tick stays in time order, with its real date.
      const ticks=[...new Set([...h.phases.map(q=>q.t),...rows.map(r=>r.t)])].sort((a,b)=>a-b);
      const span=new Map();let length=0;
      for(let i=0;i<ticks.length;i++){
        if(i)length+=Math.sqrt(ticks[i]-ticks[i-1])+85;
        span.set(ticks[i],length);
      }
      const pos=t=>x+width*(length?span.get(t)/length-.5:0);
      const axis=top+(small?48:72),level=t=>axis+Math.sin((pos(t)-x)/width*6.28)*14;
      const point=(k)=>[x+width*k,axis+Math.sin(k*6.28)*14];
      ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(...point(-.5));
      for(let i=-49;i<=50;i++)ctx.lineTo(...point(i/100));
      ctx.lineWidth=10;ctx.strokeStyle='#ffffff';ctx.stroke();
      ctx.lineWidth=5;ctx.strokeStyle='#6ba795';ctx.stroke();
      let last=-Infinity;
      for(const phase of h.phases){
        const a=pos(phase.t);if(a-last<4)continue;
        ctx.fillStyle=phase.source==='Git'?'#168068':'#2766c0';
        ctx.beginPath();ctx.arc(a,level(phase.t),4,0,Math.PI*2);ctx.fill();last=a;
      }
      let prev=-Infinity,day='';
      const titles=new Map(h.phases.map(q=>[q.t,q.title||'']));
      for(const t of ticks){
        const b=pos(t);
        if(b<prev+70||t!==ticks.at(-1)&&pos(ticks.at(-1))-b<58)continue;
        const label=date(t),name=titles.get(t),version=name?.match(/^v?(\d+\.\d+(?:\.\d+)?):/);
        if(!small&&name&&ticks.length<=7){
          const mark=version?'v'+version[1]:name==='Workspace sessions'?'Workspace':name.length<=15?name:'';
          if(mark)caption(ctx,mark,b,level(t)-36,11,'#284c66');
        }
        if(day!==label)caption(ctx,label,b,level(t)-18,small?11:12,'#33556d');
        day=label;prev=b;
      }
      shown.forEach((r,i)=>{
        const py=axis+53+i*spacing,b=pos(r.t),a=x+clamp((b-x)*.57,-width/2+117,width/2-117);
        const tint=r.edits?'#067357':'#536885';
        ctx.strokeStyle=r.edits?'#398f72':'#778ba8';ctx.lineWidth=1.7;ctx.setLineDash(r.edits?[]:[3,4]);
        ctx.beginPath();ctx.moveTo(b,level(r.t));ctx.lineTo(b,py-13);
        ctx.quadraticCurveTo(b,py,b+Math.sign(a-b)*12,py);ctx.lineTo(a,py);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle=tint;ctx.strokeStyle='#fff';ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(b,level(r.t),6,0,Math.PI*2);ctx.fill();ctx.stroke();
        caption(ctx,line(r),a,py,small?12:14,tint);
        if(!small&&r.focus.length&&shown.length<=4)caption(ctx,r.focus.join(' · ').slice(0,42),a,py+17,12,'#33556d',500);
      });
      const end=axis+18+(shown.length+1)*spacing;
      if(rows.length>shown.length)caption(ctx,'Latest '+shown.length+' · all '+rows.length+' in Connections',x,end,12,'#395576');
      else if(p.s.proof){
        const parts=p.s.proof.match(small?/.{1,42}(?:\s|$)/g:/.{1,74}(?:\s|$)/g)||[];
        parts.slice(0,3).forEach((t,i)=>caption(ctx,t.trim(),x,end+20*i,small?11:13,'#3d5869',500));
      }
    }else if(p.s.component)caption(ctx,p.s.detail,x,top+34,13,'#395576');
    ctx.restore();
  }
  function paint(ctx,layout,projected,m,z,S,context,invalidate){
    const alpha=context?0:1-smooth(1.7,2.95,z);
    const anchor=projected?.anchor;
    // A nearby project can occupy half a cell on a phone. Only fade
    // to the underlying drive when that drive is the zoom destination.
    const show=anchor&&!selected?mix(1,alpha,clamp(1.5-Math.max(Math.abs(anchor.sx-m.w/2)/(m.dx*z),Math.abs(anchor.sy-m.h/2)/(m.dy*z))*1.7)):1;
    opaque=false;
    if(!S||context||show<=0)return 0;
    const custom=!!anchor?.s.xy&&!!anchor.area;
    if(projected){
      if(custom)labGround(ctx,anchor,m,z,S,show);
      else background(ctx,S,show);
      opaque=show>=1;
    }
    if(z<1.48&&selected&&!mapMotion.active())pauseSelection();
    const calendarAnchor=anchor?.clock?anchor:layout.find(p=>p.clock);
    if(calendarAnchor){
      timeScene(ctx,layout,m,z,show,calendarAnchor);
      return show;
    }
    const small=m.w<710,areas=new Map(),visible=[];
    for(const p of layout){
      p.pinY=p.sy;p.focus=selected===p.s.id&&p.s.lab&&!p.s.here?smooth(1.38,2.95,z):0;
      if(p.area&&(!custom||!p.s.xy)){
        const id='area-'+p.tone;
        if(!areas.has(id))areas.set(id,{left:p.sx,right:p.sx,top:p.sy,bottom:p.sy,area:p.area,tone:p.tone});
        const d=areas.get(id);
        d.left=Math.min(d.left,p.sx);d.right=Math.max(d.right,p.sx);d.top=Math.min(d.top,p.sy);d.bottom=Math.max(d.bottom,p.sy);
      }
      if(p.sx> -m.dx*z&&p.sx<m.w+m.dx*z&&p.sy> -m.dy*z&&p.sy<m.h+m.dy*z)visible.push(p);
    }
    ctx.save();
    for(const a of areas.values()){
      const mx=m.dx*z*(small?.45:.414),my=m.dy*z*(small?(a.tone===1?.316:.257):.40);
      const x=a.left-mx,y=a.top-my,w=a.right-a.left+2*mx,h=a.bottom-a.top+2*my;
      if(x>m.w||y>m.h||x+w<0||y+h<0)continue;
      ctx.globalAlpha=show*(1-smooth(1.42,2.6,z));
      const tx=clamp(x+w/2-(a.tone===1?Math.min(w*.195,(small?47:150)*z):0),Math.max(86,x+75),Math.min(x+w-75,m.w-86));
      if(w>110&&tx>x&&tx<x+w)caption(ctx,a.area.toUpperCase(),tx,y+Math.min(20,14*z),small?10:clamp(13*z,10,16),'#405a73',730);
    }
    if(custom)terrain(ctx,layout,m,z,anchor,show);
    const inset=selected?show*(1-smooth(1.38,2.68,z)):show;
    if(anchor&&projected.at&&inset>0){
      const at=projected.at,k=at.k*z;
      ctx.save();ctx.translate(anchor.sx,anchor.sy);ctx.scale(k,k);ctx.translate(-at.x,-at.y);
      ctx.globalAlpha=inset;ctx.lineCap='round';ctx.lineJoin='round';
      if(!at.curves)at.curves=at.lines.map(l=>[l.curve||=Streets.road({},l.a,l.b),l]);
      for(const halo of [true,false]){
        ctx.lineWidth=(halo?4.6:2.2)*clamp(z,.6,2)/k;
        for(const [road,l] of at.curves){ctx.strokeStyle=halo?'#fff':l.colour;road.trace(ctx);ctx.stroke();}
      }
      for(const pt of at.points){
        ctx.fillStyle=pt.colour;ctx.beginPath();ctx.arc(pt.x,pt.y,clamp(z*1.9,1,4)/k,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();anchor.pinY=anchor.sy+at.h*k/2+21;
    }
    for(const p of visible){
      if(p.s.recent&&p.s.xy)routes(ctx,p,m,z,show*(1-p.focus));
      if(p.focus){
        if(p.s.recent)storylines(ctx,p,m,z,p.focus*show);
        else drawHistory(ctx,p,m,z,p.focus*show);
      }
    }
    ctx.restore();metrics.painted=visible.length;
    return show;
  }
  function label(p,b,z,m,alpha,busy){
    const small=m.w<710,d=p.s;
    if(p.clock)return labCaption(p,b,z,m,alpha,busy);
    if(d.xy||d.recent)return cityLabel(p,b,z,m,alpha,busy);
    const width=Math.min(p.focus>.2?320:small?172:245,m.dx*z*.96);
    const y=p.pinY,far=z<.79||small&&p.tone===1&&!d.here&&z<1.3;
    const hide=alpha<=0||!d.here&&(z<.38||busy.some(r=>Math.abs(r.x-p.sx)<(small&&p.tone===1?m.dx*z*.5:width*.84)&&Math.abs(r.y-y)<(far?23:44)));
    b.hidden=hide;if(hide)return;
    busy.push({x:p.sx,y});
    b.classList.toggle('far',far);
    if(d.lab){
      const big=p.focus>.5||d.here;
      const detail=b.querySelector('span');
      if(detail&&small&&(d.here||d.component)){
        const short=d.detail.split(' · ')[0];if(detail.textContent!==short)detail.textContent=short;
      }
      b.querySelector('b').style.fontSize=far?'':(big?(small?15:18):(small?12:15))+'px';
    }
    b.style.opacity=alpha*clamp(d.here?1:(z-.33)*6);
    b.style.width=(small&&p.tone===1&&z<1.3?(d.here?134:99):width)+'px';b.style.transform='translate3d('+p.sx+'px,'+y+'px,0) translate(-50%,-50%)';
  }
  function pauseSelection(){selected='';pending='';clearTimeout(timer);}
  function ends(a,b){
    if(a.clock&&b.clock)return [a,b];
    const trim=(p,q)=>{
      const dx=q.x-p.x,dy=q.y-p.y;
      const gap=Math.min(.38,1/Math.max(Math.abs(dx)/(innerWidth<710?73:87),Math.abs(dy)/48));
      return {x:p.x+gap*dx,y:p.y+gap*dy};
    };
    return [trim(a,b),trim(b,a)];
  }
  return {nearby,universe:()=>universe,reviewRows,decision,dated,trackList,timeAxis,stretches,setOption,night:()=>night,linear:()=>linear,nightGround,start,covered:()=>opaque,ready:()=>ready,selected:()=>selected,ends,unchanged,drives,related,
    summary,arrange,paint,label,select,details,destination,history,reset,pause,pauseSelection,pager,shift,headline,metrics};
})();
