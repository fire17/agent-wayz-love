/* Geography links are evidence about places. They never create route dependencies. */
'use strict';
const Relations=(()=>{
  const kinds=['Related','Part of','Feeds into','Tests','Shares work with'];
  const key=(a,b)=>JSON.stringify([a.id+'@'+a.born,b.id+'@'+b.born].sort());
  const names=s=>(s.match(/[\p{L}\d]+/gu)||[]).filter(t=>t.length>4);
  function build(items,data={},edits=[],suggest=true){
    const nodes=new Map(items.map(n=>[n.id,n])),links=[],groups=new Map();
    const lookup=new Map(items.map(n=>[n.id,[]])),used=new Set(),muted=new Set();
    function connect(a,b,label,reason,kind){
      if(!a||!b||a===b)return;
      const pair=key(a,b),marker=pair+kind+label+reason+(kind==='opens'?a.id:'');
      if(used.has(marker))return;
      used.add(marker);
      const e={from:a.id,to:b.id,ids:[a.id,b.id],label,reason,kind};
      links.push(e);lookup.get(a.id).push(e);lookup.get(b.id).push(e);
    }
    function share(n,id,label,reason,kind){
      if(!groups.has(id))groups.set(id,{ids:new Set(),label,reason,kind});
      groups.get(id).ids.add(n.id);
    }
    const ctx=data.context||{};
    const index=new Map();
    for(const m of data.maps||[]){
      const byId=new Map(m.nodes.map(n=>[n.id,n]));
      for(const pin of m.nodes){
        if(!pin.source||!pin.parent)continue;
        const p=byId.get(pin.parent);
        if(!p)continue;
        if(!index.has(pin.source))index.set(pin.source,[]);
        index.get(pin.source).push({id:'pin:'+m.id+'/'+p.id,name:p.name,type:p.type==='Pin'?'project':p.type.toLowerCase(),map:m.name});
      }
    }
    for(const n of items){
      for(const p of n.opens||[])connect(n,nodes.get(p.id),'Opens',p.title,'opens');
      for(const file of n.files||[])if(file.size>0&&/^[a-f0-9]{64}$/.test(file.digest))
        share(n,'asset:'+file.digest,'Same landmark',file.name,'file');
      const memberships=Object.hasOwn(ctx.memberships||{},n.id)?ctx.memberships[n.id]:[];
      for(const id of memberships)share(n,'project:'+id,'Same project',ctx.projects[id],'project');
      const ref=n.source||ctx.refs?.[n.id]||n.card?.id;
      if(!ref)continue;
      for(const g of [ref,...memberships])for(const p of index.get(g)||[]){
        if(data.parentKey!==p.id)share(n,p.id,'Same '+p.type,p.name+' · '+p.map,'group');
      }
      for(const k of n.card?.members||[])share(n,'source:'+k,'Shared source','Both definitions include the same source','project');
      share(n,'source:'+ref,'Shared source','Both definitions include the same source','project');
    }
    for(const e of edits){
      const a=nodes.get(e?.from),b=nodes.get(e?.to);
      if(!a||!b||a===b||key(a,b)!==e.pair)continue;
      if(e.label==='hidden')muted.add(e.pair);
      else if(kinds.includes(e.label))connect(a,b,e.label,'Linked by you','manual');
    }
    // A shared project or file is one hub, never a fabricated all-to-all dependency.
    for(const g of groups.values()){
      if(g.ids.size<2)continue;
      const edge={...g,ids:[...g.ids]};
      links.push(edge);for(const id of g.ids)lookup.get(id).push(edge);
    }
    if(suggest){
      // A display title can suggest context, never a dependency. Never inspect messages or goals.
      const products=new Set(items.flatMap(n=>names(n.name)).filter(t=>/[a-z][A-Z]/.test(t)));
      const mentions=(s,word)=>names(s).some(t=>t.toLowerCase()===word.toLowerCase());
      const candidates=new Map();
      for(const n of items)for(const t of names(n.name)){
        if(t.length<7||!(/^\p{Script=Hebrew}+$/u.test(t)||/^[A-Z][a-z]+$/.test(t)))continue;
        if(/^(Project|Building|Meeting|Testing|Working|Planning|Version|Preview|Creating|Overview|Development|משימות|פרויקטים|הפרויקט|באפליקציה)$/i.test(t))continue;
        if(!candidates.has(t))candidates.set(t,new Set());
        candidates.get(t).add(n.id);
      }
      for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
        const a=items[i],b=items[j];
        if(muted.has(key(a,b))||lookup.get(a.id).some(e=>e.ids.includes(b.id)))continue;
        const word=[...products].find(t=>mentions(a.name,t)&&mentions(b.name,t))||
          [...candidates].find(([,ids])=>ids.size<=3&&ids.has(a.id)&&ids.has(b.id))?.[0];
        if(word){connect(a,b,'Possible match','Both titles mention “'+word+'”','suggestion');continue;}
        for(const [origin,other] of [[a,b],[b,a]]){
          const product=[...products].find(t=>mentions(other.name,t)&&origin.mentions?.has(t.toLowerCase()));
          if(product){
            connect(origin,other,'Possible match','A waypoint on “'+origin.name+'” mentions '+product+' · '+origin.mentions.get(product.toLowerCase()),'suggestion');
            break;
          }
        }
      }
    }
    const peers=id=>[...new Set((lookup.get(id)||[]).flatMap(e=>e.ids))].filter(k=>k!==id);
    const order=[],seen=new Set(),parts=[];
    for(const n of [...items].sort((a,b)=>Number(!!b.here)-Number(!!a.here)||peers(b.id).length-peers(a.id).length)){
      if(seen.has(n.id))continue;
      const queue=[n.id],part=[];seen.add(n.id);
      for(const id of queue){
        order.push(nodes.get(id));part.push(id);
        for(const k of peers(id))if(!seen.has(k)){queue.push(k);seen.add(k);}
      }
      parts.push(part);
    }
    return {links,lookup,nodes,order,parts,peers};
  }
  // Pack each connected component around its most connected node. Keep the
  // root near the middle of the group, including when a search cuts a branch.
  function arrange(items,graph,cols,dx,dy){
    const locations=new Map(),slots=[],n=items.length;
    const first=graph.parts.find(part=>part.includes(items[0]?.id));
    const triangle=first?.length===3&&first.every(id=>items.some(n=>n.id===id))&&cols>=2&&
        (cols===2&&n%2===1||cols>=3&&dy>196);
    for(let i=0;i<n;i++){
      const row=Math.floor(i/cols),used=Math.min(cols,n-row*cols);
      const lines=Math.ceil(n/cols);
      const slot=triangle&&cols===2?i+1:i;
      const x=triangle&&cols===2?(i?slot%2-.5:0):i%cols-(used-1)/2;
      const y=Math.floor(slot/cols)-(lines-1)/2;
      slots.push({x:dx*x,y:dy*y-24});
    }
    if(triangle&&cols>2){
      slots[0].y+=dy*.24;slots[1].y-=dy*.13;slots[2].y+=dy*.24;
      slots[0].x+=dx*.22;slots[2].x-=dx*.22;
    }
    for(const ids of graph.parts){
      const part=ids.filter(id=>items.some(n=>n.id===id));
      if(!part.length)continue;
      const space=[slots.shift()];
      while(space.length<part.length){
        // A group crossing a row boundary stays near the same side of the map.
        const distance=p=>Math.min(...space.map(q=>Math.hypot(p.x-q.x,p.y-q.y)));
        const next=triangle&&ids===first?slots[0]:[...slots].sort((a,b)=>distance(a)-distance(b))[0];
        space.push(next);slots.splice(slots.indexOf(next),1);
      }
      const degree=id=>graph.peers(id).filter(q=>part.includes(q)).length;
      const root=[...part].sort((a,b)=>degree(b)-degree(a)||Number(graph.nodes.get(b).here||0)-Number(graph.nodes.get(a).here||0))[0];
      const cost=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
      const central=p=>space.reduce((s,q)=>s+cost(p,q),0);
      const center=triangle&&ids===first?space[cols===2?0:1]:[...space].sort((a,b)=>central(a)-central(b))[0];
      if(part.length===1&&n>1){
        const i=items.findIndex(s=>s.id===root);
        center.x+=Math.sin(i*9.4+1.2)*Math.min(45,dx*.07);
        center.y+=Math.cos(i*5.19+.21)*Math.min(45,dy*.115);
      }
      locations.set(root,center);space.splice(space.indexOf(center),1);
      let rest=part.filter(id=>id!==root);
      while(rest.length){
        const near=id=>graph.peers(id).map(q=>locations.get(q)).filter(Boolean);
        rest.sort((a,b)=>near(b).length-near(a).length||degree(b)-degree(a));
        const id=rest.shift(),known=near(id);
        const distance=p=>known.reduce((s,q)=>s+cost(p,q),0);
        space.sort((a,b)=>distance(a)-distance(b));
        locations.set(id,space.shift());
      }
    }
    return locations;
  }
  return {key,kinds,build,arrange,names};
})();
