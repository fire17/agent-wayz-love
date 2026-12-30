/* Local Atlas. Browser state owns the draft and the camera. Saved layouts contain
   references only. Live measurements and subscriptions belong to the dashboard. */
'use strict';
const $=id=>document.getElementById(id);
const el=(tag,props={},...kids)=>{const node=Object.assign(document.createElement(tag),props);node.append(...kids);return node;};
const text=(s,tag='span',cls='')=>el(tag,{textContent:s,className:cls,dir:'auto'});
const button=(s,fn,cls='')=>el('button',{type:'button',onclick:fn,textContent:s,className:cls});
const row=(...kids)=>el('div',{className:'row'},...kids);
const paragraph=s=>text(s,'p','muted');
const count=n=>Number(n).toLocaleString();
const uid=()=>crypto.randomUUID();
const stage=$('stage'),world=$('world'),nodes=$('nodes'),roads=$('roads'),dialog=$('dialog');
const colors={State:'#365bca',County:'#844cbd',District:'#097f89',City:'#bd6627',Project:'#2165d9',
  Product:'#008268',Drive:'#844cbd',Agent:'#296d86',More:'#647595'};
const levels=['State','County','District','City','Pin'];
const paths={plus:'M12 5v14M5 12h14',pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0zm-2 6 6 6',menu:'M3 4h18v16H3zM9 4v16',
  refresh:'M20 7v5h-5M4 17v-5h5M20 12a8 8 0 0 0-15-4M4 12a8 8 0 0 0 15 4',
  folder:'M2 6V4h8l2 3h10v13H2V6ZM2 10h20',layers:'m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
  layout:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',undo:'M4 5v6h6m-6 0 6-5a7 7 0 1 1 2 13',
  Project:'m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18',Product:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  Drive:'M6 7a2 2 0 1 1 0-4 2 2 0 1 1 0 4Zm0 0v8a4 4 0 0 0 8 0V9a4 4 0 0 1 8 0v5m0 0-3-3m3 3 2-3',
  Agent:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21a9 8 0 0 1 18 0',State:'M5 22V3q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
  County:'m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17',District:'M2 21h20M4 21V8h6v13m0-16h5v16m0-10h5v10',City:'M3 21V10l9-7 9 7v11H3zm6 0v-7h6v7'};
function icon(id){
  const i=el('i');i.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[id]||paths.folder)+'"/></svg>';return i;
}
document.querySelectorAll('[data-icon]').forEach(i=>i.replaceWith(icon(i.dataset.icon)));
function glyph(type){const i=icon(type);i.className='glyph';i.style.setProperty('--tone',colors[type]||colors.More);return i;}
function svg(type,attrs,parent=roads){
  const n=document.createElementNS('http://www.w3.org/2000/svg',type);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
  parent.append(n);return n;
}
for(const [x,y,r,co] of [[76,195,345,'#d3ebe6'],[1050,875,320,'#dce6fa'],[440,945,295,'#cae8da'],[1100,70,275,'#dce7f8']]){
  for(let j=0;j<8;j++){
    const size=r+j*19;
    const d=Array.from({length:141},(_,i)=>{
      const a=i*Math.PI/70,rho=size*(.88+.073*Math.sin(4*a+y)+.115*Math.cos(3*a+x));
      return (i?'L':'M')+(x+Math.cos(a)*rho)+' '+(y+Math.sin(a)*rho*.71);
    }).join(' ')+'Z';
    svg('path',{d,fill:j?'none':co,stroke:'#7aa0af','stroke-width':1,'stroke-opacity':.17,'fill-opacity':.48},$('terrain'));
  }
}
svg('path',{d:'M-120 840 Q280 650 387 790 T675 707 Q760 541 964 533 T1300 350',stroke:'#badcf8',fill:'none','stroke-width':12,opacity:.46},$('terrain'));

let data={rev:0,cards:{},maps:[],scan:{}}, current=null, filter='',kind='',group='',tab='browse',picked='',busy=false;
let catalog={rows:[],groups:{},total:0}, ticket=0, dismissed=0, undo=[], basket=new Map(), dirtyCatalog=false;
const mobile=()=>innerWidth<=760;
const pending=()=>Object.values(data.cards).filter(c=>!c.checked).length;
const source=n=>data.cards[n.source]||basket.get(n.source)||{};
// Look up the tree once for each layout, even while dragging a large branch.
let indexed,parents,branches;
function indexTree(){
  if(indexed===current?.nodes && parents)return;
  indexed=current?.nodes;parents=new Map();branches=new Map();
  for(const n of indexed||[]){
    parents.set(n.id,n);
    if(!branches.has(n.parent))branches.set(n.parent,[]);
    branches.get(n.parent).push(n);
  }
}
const byId=id=>{indexTree();return parents.get(id);};
const children=id=>{indexTree();return branches.get(id)||[];};
function descendants(n){return children(n.id).flatMap(c=>[c,...descendants(c)]);}
function agents(n){return (source(n).agents||[]).filter(a=>n.agents==null||n.agents.includes(a.id));}
const projectType=n=>n.type==='Pin'?source(n).kind||'Project':n.type;
const age=t=>{const s=Date.now()/1000-t;return !t?'No update':s<60?'Just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':new Date(t*1000).toLocaleDateString();};
function notice(s){
  $('notice').textContent=s;$('notice').hidden=!s;clearTimeout(dismissed);
  dismissed=setTimeout(()=>$('notice').hidden=true,5600);
}
async function api(path,args={},post=false){
  const u=new URL('/atlas/'+path,location.origin);u.searchParams.set('key',window.LIVE);
  if(!post)for(const [k,v] of Object.entries(args))u.searchParams.set(k,v);
  const r=await fetch(u,post?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}:{});
  const d=await r.json();if(!r.ok)throw Error(d.error||'Please reopen the dashboard');return d;
}
function form(title,items,ok,submit){
  $('fields').replaceChildren(...items);$('form').querySelector('h2').textContent=title;
  $('problem').textContent='';$('ok').textContent=ok;
  $('form').onsubmit=async e=>{
    e.preventDefault();$('ok').disabled=true;
    try{await submit(Object.fromEntries(new FormData($('form'))));dialog.close();}
    catch(err){$('problem').textContent=err.message;}
    finally{$('ok').disabled=false;}
  };
  dialog.showModal();dialog.querySelector('input')?.select();
}
$('cancel').onclick=()=>dialog.close();
const input=(label,value='',name='name',placeholder='')=>el('label',{},label,el('input',{name,value,placeholder,required:true,maxLength:name==='path'?1200:120}));
const select=(label,name,options,value)=>{const s=el('select',{name},...options.map(([value,textContent])=>el('option',{value,textContent})));s.value=value;return el('label',{},label,s);};
function regions(level='Pin',drives=false){
  return [['','Map root'],...(current?.nodes||[]).filter(n=>levels.indexOf(n.type)<levels.indexOf(level) ||
    drives&&['Project','Product'].includes(projectType(n))).map(n=>[n.id,projectType(n)+' · '+n.name])];
}
function sidebar(open){
  $('left').hidden=!open;$('reveal').hidden=open;
  $('epochMenu').hidden=!$('left').hidden;
  if(!current)requestAnimationFrame(()=>overview());
}
function showTab(id){
  const previous=tab;
  tab=current?id:'browse';sidebar(true);
  if(previous!==tab){ticket++;epochs.resetList();}
  $('treeTab').disabled=!current;
  $('browse').classList.toggle('on',tab==='browse');$('treeTab').classList.toggle('on',tab==='tree');
  $('library').hidden=tab!=='browse';$('organize').hidden=tab==='browse';
  if(tab==='browse'){
    refreshLibrary();
    if(!data.scan.scanned&&!data.scan.scanning)scan().catch(e=>notice(e.message));
  }else{hierarchy();epochs.mapTimeline();}
}
$('hide').onclick=()=>sidebar(false);$('reveal').onclick=()=>sidebar(true);
$('treeTab').onclick=()=>showTab('tree');$('browse').onclick=()=>showTab('browse');
$('add').onclick=()=>{closeDetails();showTab('browse');$('query').focus();};
async function scan(path=''){
  if(data.scan.scanning)return;
  const result=await api('edit',{action:'scan',path},true);
  data.scan.scanning=true;health();return result.group;
}
$('refresh').onclick=()=>scan().catch(e=>notice(e.message));
$('folder').onclick=()=>form('Include a folder',[paragraph('Enter a local path. Wayz lists the folder and projects inside it. Tracking starts only after you add a pin.'),input('Project or workspace folder','','path','~/Projects')],'Find projects',async ({path})=>{
  group=await scan(path.trim());filter=kind=$('query').value='';refreshLibrary();
});
$('query').oninput=e=>{filter=e.target.value;group='';refreshLibrary();};
$('scope').onclick=()=>{if(group){group='';refreshLibrary();}else chooseGroup();};
function chooseGroup(){
  const options=Object.entries(catalog.groups).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k,k+' · '+count(v)]);
  form('Browse a location',[select('Location','group',[['','Everywhere'],...options],group)],'Browse',d=>{group=d.group;showTab('browse');});
}
const kinds=[['Ours','Our projects'],['Review','Review'],['Defined project','Defined'],['','All'],['Top','Top level'],['Git','Git'],['Folders','Folders'],['Product','Products'],['Drive','Wayz drives'],['Tracked','Tracked']];
function filters(){
  $('filters').replaceChildren(...kinds.map(([k,label])=>button(label,()=>{kind=k;group='';refreshLibrary();},k===kind?'on':'')));
  const hint=$('reviewHint');
  hint.hidden=kind!=='Review'&&!(filter.trim()&&kind==='Ours'&&!catalog.total&&!data.scan.scanning);
  if(!hint.hidden){
    hint.replaceChildren(text(kind==='Review'?'Nested work and possible projects. Open phases to include one or select sources to combine.':'No match in Our projects.'));
    if(filter.trim())hint.append(button('Search all sources',()=>{kind=group='';refreshLibrary();}));
  }
}
function tray(){
  epochs.syncChecks();
  const available=catalog.rows.filter(s=>!current?.nodes.some(n=>n.source===s.id));
  const all=available.every(s=>basket.has(s.id));
  $('listed').textContent=count(catalog.rows.length)+' of '+count(catalog.total)+' listed';
  $('batch').hidden=!catalog.rows.length;
  $('selectList').disabled=!available.length;
  $('selectList').textContent=available.length?(all?'Clear listed':'Select listed'):'All on map';
  $('selectList').onclick=()=>{
    for(const s of available)if(all)basket.delete(s.id);else basket.set(s.id,s);
    library(true);
  };
  $('tray').hidden=!basket.size;
  $('selected').textContent=count(basket.size)+' selected';
  $('define').hidden=[...basket.values()].some(s=>s.members);
  $('track').textContent=current?'Add to this map':'Create map with selection';
}
$('clear').onclick=()=>{basket.clear();library();};
// Saving a definition alone never subscribes the dashboard to a source.
$('define').onclick=()=>defineProject(null,[...basket.values()]);
function defineProject(project,initial){
  const id=project?.id, members=new Map(initial.map(s=>[s.id,s]));
  const active=id&&data.maps.filter(m=>m.nodes.some(n=>n.source===id));
  const revision=data.rev;
  const list=el('div',{className:'member-list'}),matches=el('div',{className:'member-list results'});
  const search=el('input',{type:'search',placeholder:'Find folders, outputs or Wayz drives',ariaLabel:'Find a project source'});
  const summary=text('','strong','member-summary');
  let request=0;
  function member(s,remove){
    const b=button('',()=>{
      if(remove)members.delete(s.id);else members.set(s.id,s);
      display();find();
    },'member-row');
    b.ariaLabel=(remove?'Remove ':'Add ')+s.name;
    b.append(glyph(s.kind),el('span',{},text(s.name,'b'),text(s.path,'small')),text(remove?'−':'+','strong'));
    return b;
  }
  function display(){
    summary.textContent=count(members.size)+' of 64 sources';
    list.replaceChildren(...[...members.values()].map(s=>member(s,true)));
  }
  async function find(){
    const ticket=++request,q=search.value.trim();
    matches.replaceChildren();
    if(!q)return;
    try{
      const res=await api('catalog',{q,kind:'Sources',order:'name'});
      if(ticket!==request)return;
      const found=res.rows.filter(s=>!members.has(s.id));
      matches.replaceChildren(...found.map(s=>member(s,false)));
      if(res.total>res.rows.length)matches.append(paragraph('Refine the search to see more sources.'));
      else if(!found.length)matches.append(paragraph('No additional matches. Use the folder button in Discover for an unlisted subfolder.'));
    }catch(e){if(ticket===request)matches.replaceChildren(paragraph(e.message));}
  }
  search.oninput=find;
  search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  display();
  async function update(action,details={}){
    const result=await api('edit',{action,rev:revision,id,...details},true);
    data=await api('data');
    if(current)current=structuredClone(data.maps.find(m=>m.id===current.id));
    if(!project)basket.clear();
    if(action==='forget')basket.delete(id);
    if(!current){kind='Ours';group='';filter=$('query').value=action==='forget'?'':details.name;}
    if(tab==='browse')await refreshLibrary();
    if(current){draw();epochs.mapTimeline();}
    if(action==='project'){
      const updated={id:result.id,name:details.name,kind:'Project',members:details.members,path:[...members.values()].map(s=>s.name).join(' · ')};
      if(basket.has(result.id))basket.set(result.id,updated);
      projectHistory.open(updated,{});
    }
  }
  const fields=[input('Project name',project?.name||''),paragraph(active?.length?
      'Saving updates tracking on '+active.map(m=>m.name).join(', ')+'. Shared sources are checked once.':
      'Combine work across folders, repos and drives. Each source can belong to several projects. Tracking starts when you pin the project.'),
      summary,list,el('label',{},'Add a source',search),matches];
  if(id&&!active.length)fields.push(button('Remove definition…',()=>{
    dialog.close();
    form('Remove '+project.name+'?',[paragraph('The folders, drives and their files stay in place.')],'Remove definition',()=>update('forget'));
  },'danger'));
  form(id?'Project sources':'Define a project',fields,active?.length?'Save and update tracking':'Save project',
    d=>update('project',{name:d.name,members:[...members.keys()],updateTracking:!!active?.length}));
}
let libraryQuery='';
async function refreshLibrary(more=false,preserve=false){
  if(!current)sessionStorage.setItem('wayz-discovery-kind',kind);
  epochs.link();
  const args={q:filter,group,kind,...epochs.params()},signature=JSON.stringify(args);
  if(signature!==libraryQuery){libraryQuery=signature;epochs.resetList();}
  const serial=++ticket,offset=more?catalog.rows.length:0;
  try{
    const result=await api('catalog',{...args,offset});
    if(serial!==ticket)return;
    if(more){
      const ids=new Set(catalog.rows.map(s=>s.id));
      result.rows=[...catalog.rows,...result.rows.filter(s=>!ids.has(s.id))];
      result.timeline=catalog.timeline;
    }
    catalog=result;
    library(more||preserve);if(!current)overview();
    if(tab==='browse'&&(!more||$('grain').value==='project'))epochs.render(result);
  }catch(e){notice(e.message);}
}
function library(preserve=false){
  filters();tray();
  const inv=$('inventory'), top=preserve?inv.scrollTop:0;
  const pinned=new Set(current?.nodes.map(n=>n.source));
  $('scope').textContent=(group?group+' ×':'Everywhere ▾')+'  ·  '+count(catalog.total);
  inv.replaceChildren(...catalog.rows.map(s=>{
    const on=pinned.has(s.id);
    const checkbox=el('input',{type:'checkbox',checked:on||basket.has(s.id),disabled:on,ariaLabel:s.name});
    checkbox.dataset.id=s.id;
    const stamp=(epochs.basis()==='created'?'Created':'Activity')+' · '+epochs.fmt(s.stamp);
    const label=el('label',{className:'entry',title:s.path+'\n'+stamp},checkbox,glyph(s.kind),
      el('span',{},text(s.name,'b'),text((on?'On map':s.badge)+' · '+s.path,'small'),text(stamp,'small','stamp')));
    label.classList.toggle('checked',checkbox.checked);
    checkbox.onchange=()=>{if(checkbox.checked)basket.set(s.id,s);else basket.delete(s.id);label.classList.toggle('checked',checkbox.checked);tray();};
    const inspect=button('›',()=>projectHistory.open(s),'inspect');
    inspect.title=inspect.ariaLabel='View phases for '+s.name;
    return el('div',{className:'shelf-row'},label,inspect);
  }));
  if(catalog.rows.length<catalog.total)inv.append(button('Show more · '+count(catalog.total-catalog.rows.length)+' remaining',()=>refreshLibrary(true),'border'));
  if(!catalog.rows.length)inv.append(paragraph(data.scan.scanning?'Looking for local projects…':'No matches. Change the filters or include another folder.'));
  inv.scrollTop=top;
}

// Map coordinates are independent of pan and zoom. Children keep their offsets
// during a drag. Agent pins refer to the same underlying source as their parent.
let cam={x:0,y:0,z:1},objects=[],gesture=null,points=new Map(),vertical=false;
const pose=n=>n.phone||n;
function transform(){
  world.style.transform='translate('+cam.x+'px,'+cam.y+'px) scale('+cam.z+')';
  $('grid').style.backgroundPosition=cam.x%24+'px '+cam.y%24+'px';
  $('fit').textContent=Math.round(cam.z*100)+'%';
}
function zoom(f,x=stage.clientWidth/2,y=stage.clientHeight/2){
  const z=Math.min(2.6,Math.max(.025,cam.z*f)), ratio=z/cam.z;
  cam={z,x:x-(x-cam.x)*ratio,y:y-(y-cam.y)*ratio};transform();
}
function fit(){
  if(!objects.length||stage.hidden)return;
  const xs=objects.map(n=>pose(n).x),ys=objects.map(n=>pose(n).y),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const w=stage.clientWidth,h=stage.clientHeight,margin=innerWidth<1100&&current?145:108;
  const z=Math.max(.025,Math.min(1.24,(w-42)/(right-left+242),(h-margin-84)/(bottom-top+(current?96:186))));
  cam={z,x:w/2-z*(left+right)/2,y:(h+margin-84)/2-z*(top+bottom)/2};transform();
}
function center(n){
  const offset=!$('detail').hidden && !mobile()?348:0;
  cam.z=Math.min(1.3,Math.max(.92,cam.z));cam.x=(stage.clientWidth-offset)/2-n.x*cam.z;cam.y=stage.clientHeight/2-n.y*cam.z;transform();
}
function connect(a,b,ink='#789bc2',dash=false){
  const m=(a.x+b.x)/2;
  const path=vertical&&current?'M'+(a.x-93)+' '+a.y+' H'+(a.x-131)+' V'+b.y+' H'+b.x:
    'M'+a.x+' '+a.y+' C'+m+' '+a.y+' '+m+' '+b.y+' '+b.x+' '+b.y;
  svg('path',{d:path,
    stroke:ink,'stroke-width':dash?2:2.6,'stroke-dasharray':dash?'5 7':'none',opacity:dash?.62:.56,fill:'none'},roads);
}
function legend(types){
  $('legend').replaceChildren(...types.map(k=>{const dot=el('i',{className:'dot'});dot.style.setProperty('--tone',colors[k]);return el('span',{},dot,k);}));
}
function empty(title,sub,action,fn){
  $('zero').hidden=false;$('zero').replaceChildren(text(title,'h2'),paragraph(sub),button(action,fn,'primary'));
}
function overview(){
  if(current||stage.hidden)return;
  const list=Object.entries(catalog.groups).sort((a,b)=>b[1]-a[1]);
  const total=list.reduce((s,r)=>s+r[1],0);
  $('title').textContent='Local inventory';
  $('summary').textContent=count(total)+' candidates · '+count(list.length)+' locations'+(data.scan.scanning?' · Scanning…':'');
  $('zero').hidden=true;
  legend(['Project','Product','Drive']);
  nodes.replaceChildren();roads.replaceChildren();objects=[];
  if(!list.length){
    if(epochs.active()&&!data.scan.scanning)return empty('No matches in this window','Widen the window or change the filters.','Show all dates',epochs.clear);
    empty(data.scan.scanning?'Finding local projects…':'Find your projects',data.scan.scanning?'Only selected sources will be tracked.':'Choose a folder to include or reset your filters.',data.scan.scanning?'Browse':'Include a folder',()=>data.scan.scanning?showTab('browse'):$('folder').click());
    return;
  }
  const limit=mobile()?8:12;
  // Keep the local drive collection within reach even on a large machine.
  const drives=list.findIndex(([k])=>k==='Agent Wayz');
  if(drives>=limit-1)list.splice(limit-2,0,...list.splice(drives,1));
  const places=list.length>limit?[...list.slice(0,limit-1),['',list.slice(limit-1).reduce((s,r)=>s+r[1],0)]]:list;
  const cols=mobile()?2:Math.min(4,Math.ceil(Math.sqrt(places.length*1.28)));
  places.forEach(([name,n],i)=>{
    const r=Math.floor(i/cols),c=i%cols, len=Math.min(cols,places.length-r*cols);
    const item={x:(c-(len-1)/2)*252+((r%2)*39),y:r*192+Math.sin(c*3.1+r*2+1)*19};
    const type=!name?'More':name==='Agent Wayz'?'Drive':name.includes('Applications')?'Product':'Project';
    const b=button('',()=>{if(!name)return chooseGroup();group=group===name?'':name;showTab('browse');},'cluster'+(group&&group===name?' isolate':''));
    b.style.cssText='left:'+item.x+'px;top:'+item.y+'px;--tone:'+colors[type]+';--r:'+(i%3-1)*9+'deg';
    b.append(glyph(type),text(name||'Other locations','b'),text(count(n),'strong'),text(name?'Browse  →':(list.length-i)+' locations','small'));
    nodes.append(b);
    if(i)connect(objects[c?i-1:i-cols],item,undefined,true);
    objects.push(item);
  });
  fit();
}
function sub(n){
  if(n.type!=='Pin'){
    const family=descendants(n), pins=family.filter(a=>a.type==='Pin'&&epochs.matches(a));
    return pins.length+' pins · '+pins.reduce((s,p)=>s+agents(p).length,0)+' agents';
  }
  const s=source(n);
  if(s.error)return s.error+' · retrying';
  if(!s.checked)return 'Checking…';
  const links=children(n.id).filter(epochs.show),a=agents(n).length+links.reduce((sum,c)=>sum+agents(c).length,0);
  if(!epochs.matches(n))return 'Parent · outside window';
  const status=s.kind==='Drive'?s.done+'/'+s.total+' reached':links.length?links.length+(links.length===1?' drive':' drives'):age(s.at);
  return status+' · '+a+(a===1?' agent':' agents');
}
function visible(n){let p=byId(n.parent);while(p){if(p.folded)return false;p=byId(p.parent);}return true;}
function agentNodes(pin){
  const list=agents(pin),limit=18;
  const linked=children(pin.id);
  const top=linked.length?Math.min(pin.y,...linked.map(n=>n.y))-80:0;
  return list.slice(0,limit).map((a,i)=>{
    const y=linked.length?top-pin.y-(i%6)*66:(i%6-(Math.min(6,list.length)-1)/2)*66;
    const pos=pin.offsets?.[a.id]||[252+Math.floor(i/6)*212,y];
    return {...a,id:pin.id+'_'+a.id,agent:a.id,parent:pin.id,type:'Agent',x:pin.x+pos[0],y:pin.y+pos[1]};
  });
}
// Keep manually placed pins fixed. Find nearby free space when a new agent
// appears, including when a neighbour is already expanded on the same map.
function spaceAgents(items){
  const cells=new Map(),bins=(x,y)=>[Math.floor(x/220),Math.floor(y/76)];
  function reserve(n){
    const key=bins(n.x,n.y).join(',');
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(n);
  }
  function free(x,y){
    const [cx,cy]=bins(x,y);
    for(let a=cx-1;a<=cx+1;a++)for(let b=cy-1;b<=cy+1;b++){
      if(cells.get(a+','+b)?.some(n=>Math.abs(n.x-x)<(n.agent?194:215)&&Math.abs(n.y-y)<(n.agent?59:72)))return false;
    }
    return true;
  }
  const automatic=[];
  for(const n of items){
    if(n.agent&&!byId(n.parent).offsets?.[n.agent])automatic.push(n);
    else reserve(n);
  }
  for(const n of automatic){
    if(!free(n.x,n.y)){
      outer:for(let r=1;r<=200;r++)for(let col=0;col<=r;col++){
        for(const row of col===r?[0]:[r-col,col-r]){
          const x=n.x+col*219,y=n.y+row*69;
          if(free(x,y)){n.x=x;n.y=y;break outer;}
        }
      }
    }
    reserve(n);
  }
}
function draw(autofit=false){
  if(!current)return overview();
  epochs.prepare();
  const pins=current.nodes.filter(n=>n.type==='Pin'&&epochs.matches(n));
  $('title').textContent=current.name;
  $('summary').textContent=pins.length+' pins · '+pins.reduce((s,n)=>s+agents(n).length,0)+' agents · '+current.nodes.filter(n=>n.type!=='Pin'&&epochs.show(n)).length+' regions';
  $('zero').hidden=true;nodes.replaceChildren();roads.replaceChildren();
  objects=current.nodes.filter(n=>epochs.show(n)&&visible(n)).flatMap(n=>n.type==='Pin'&&!n.folded&&epochs.matches(n)?[n,...agentNodes(n)]:[n]);
  vertical=mobile();
  // A narrow viewport previews the same hierarchy as an indented tree.
  // Keep desktop coordinates intact, including individually moved agents.
  if(vertical){
    const lines=[];let y=0;
    function branch(parent,depth){
      for(const n of objects.filter(n=>n.parent===parent)){
        Object.defineProperty(n,'phone',{value:{x:depth*26,y},configurable:true});
        lines.push(n);y+=n.agent?61:89;
        if(!n.folded)branch(n.id,depth+1);
      }
    }
    branch('',0);objects=lines;
  }else{
    for(const n of objects)delete n.phone;
    spaceAgents(objects);
  }
  $('arrange').hidden=vertical;
  const visibleById=new Map(objects.map(n=>[n.id,n]));
  const types=new Set();
  for(const n of objects){
    const type=projectType(n),agent=n.type==='Agent',color=colors[type];types.add(type);
    if(n.parent)connect(pose(visibleById.get(n.parent)),pose(n),color,agent);
    const b=el('div',{className:'place'+(agent?' agent':n.type!=='Pin'?' area':'')+(picked===n.id?' active':''),
      role:'button',tabIndex:0,title:n.name,ariaLabel:n.name});
    b.dataset.id=n.id;
    if(n.source&&!epochs.matches(n))b.classList.add('context');
    b.style.cssText='left:'+pose(n).x+'px;top:'+pose(n).y+'px;--tone:'+color;
    const lines=el('div');
    if(!agent)lines.append(text(type,'span','tag'));
    lines.append(text(n.name,'b'),text(agent?n.state+' · '+age(n.at):sub(n),'small'));
    b.append(glyph(type),lines);
    const branch=children(n.id).filter(epochs.show).length+(n.type==='Pin'&&epochs.matches(n)?agents(n).length:0);
    if(branch){
      const t=button(n.folded?'+':'−',e=>{e.stopPropagation();toggle(n);},'toggle');
      t.title=t.ariaLabel=(n.folded?'Expand ':'Fold ')+n.name;
      b.append(t);
    }
    b.onkeydown=e=>{if(e.target===b && ['Enter',' '].includes(e.key)){e.preventDefault();details(n);}};
    nodes.append(b);
  }
  legend([...types]);hierarchy();
  if(!objects.length&&epochs.active())empty('No pins in this window','Your saved layout and trackers are unchanged.','Show all dates',epochs.clear);
  else if(!objects.length)empty('Make this map yours','Choose the projects you care about, or start with a State, County, District or City.','Choose projects',()=>$('add').click());
  if(autofit)fit();
}
function hierarchy(){
  const box=$('tree'),top=box.scrollTop;
  box.replaceChildren();
  const shown=new Map();
  for(const a of objects)if(a.agent){
    if(!shown.has(a.parent))shown.set(a.parent,[]);
    shown.get(a.parent).push(a);
  }
  function visit(n,depth){
    if(!epochs.show(n))return;
    const branch=children(n.id).filter(epochs.show).length+(n.type==='Pin'&&epochs.matches(n)?agents(n).length:0);
    const open=button('',()=>details(n));
    open.append(glyph(projectType(n)),text(n.name),text(branch||'','small'));
    const twist=button(branch?n.folded?'›':'⌄':'',()=>toggle(n),'twisty');
    twist.disabled=!branch;twist.ariaLabel=(n.folded?'Expand ':'Fold ')+n.name;
    const line=el('div',{className:'branch'+(picked===n.id?' active':'')},twist,open);
    line.style.paddingLeft=depth*10+'px';box.append(line);
    if(!n.folded){
      for(const c of children(n.id))visit(c,depth+1);
      if(n.type==='Pin'){
        for(const a of shown.get(n.id)||[])visit(a,depth+1);
        const total=agents(n).length;
        if(total>18)box.append(button('Choose from all '+total+' agents',()=>details(n)));
      }
    }
  }
  children('').forEach(n=>visit(n,0));
  if(!box.children.length)box.append(paragraph(epochs.active()?'No matching pins in this window.':'Add a region or choose sources in Discover.'));
  box.scrollTop=top;
}
function arrange(nodes){
  const childrenOf=id=>nodes.filter(n=>n.parent===id),roots=childrenOf(''),loose=roots.filter(r=>r.type==='Pin');
  let y=0;
  function place(n,depth){
    const list=childrenOf(n.id);
    n.x=depth*290;
    if(!list.length){
      const h=n.type==='Pin'&&!n.folded?Math.max(115,Math.min(6,agents(n).length)*68):115;
      n.y=y+h/2;y+=h;
    }else{
      for(const c of list)place(c,depth+1);
      n.y=(list[0].y+list.at(-1).y)/2;
    }
  }
  roots.filter(r=>r.type!=='Pin').forEach(n=>{place(n,0);y+=48;});
  const wide=loose.some(n=>childrenOf(n.id).length||!n.folded&&agents(n).length);
  const cols=wide?1:Math.max(1,Math.ceil(Math.sqrt(loose.length*.65)));
  loose.forEach((n,i)=>{place(n,0);if(!wide){n.x=(i%cols)*276;n.y-= (i-Math.floor(i/cols))*115;}});
  if(roots.length===1 && roots[0].type==='State'){
    const one=childrenOf(roots[0].id);
    if(one.length===1 && one[0].type==='County' && childrenOf(one[0].id).length===1){
      // Bend a long ancestry over the tree, leaving horizontal space for its leaves.
      const top=Math.min(...nodes.map(n=>n.y));
      roots[0].x=273;roots[0].y=top-138;one[0].x=580;one[0].y=top-138;
    }
  }
}
function move(n,x,y){
  if(n.agent){
    const p=byId(n.parent);(p.offsets||={})[n.agent]=[x-p.x,y-p.y];
  }else{
    const dx=x-n.x,dy=y-n.y;
    for(const c of descendants(n)){c.x+=dx;c.y+=dy;}
  }
  n.x=x;n.y=y;
}
function vacant(pos,exclude=''){
  const taken=objects.filter(n=>n.id!==exclude);
  for(let r=0;r<100;r++)for(let i=0;i<Math.max(1,8*r);i++){
    const a=r?i*Math.PI/4/r:0,x=pos.x+Math.round(Math.cos(a)*r)*267,y=pos.y+Math.round(Math.sin(a)*r)*112;
    if(!taken.some(n=>Math.abs(n.x-x)<240&&Math.abs(n.y-y)<94))return [x,y];
  }
  return [pos.x,pos.y];
}

function health(){
  const p=pending(),watching=Object.keys(data.cards).length,err=Object.values(data.cards).filter(c=>c.error).length;
  $('health').textContent=data.error?'Storage error':data.scan.scanning?'Finding projects…':err?err+' unavailable':p?'Checking '+p+' sources':watching?watching+' tracked · Local':'Local only · 0 tracked';
  $('health').classList.toggle('busy',!!(p||data.error||err));
  $('refresh').disabled=$('folder').disabled=data.scan.scanning;
  $('undo').disabled=!undo.length;
}
function openMap(id,init=false){
  closeDetails();undo=[];basket.clear();group=kind=filter=$('query').value='';
  current=structuredClone(data.maps.find(m=>m.id===id)||null);
  if(!init&&!current){
    const previous=sessionStorage.getItem('wayz-discovery-kind');
    kind=kinds.some(([k])=>k===previous)?previous:'Ours';
  }
  const value=current?.id||'';
  epochs.enter(init);epochs.prepare();
  localStorage.setItem('wayz-atlas',value);
  $('maps').replaceChildren(el('option',{value:'',textContent:'Overview'}),...data.maps.map(m=>el('option',{textContent:m.name,value:m.id})));
  $('maps').value=value;
  $('actions').hidden=$('mapEdit').hidden=$('add').hidden=!current;
  showTab(current?'tree':'browse');
  if(mobile())sidebar(false);
  health();draw(true);
  if(data.error)notice(data.error);
}
async function commit(map,options={}){
  if(busy)throw Error('Still saving the previous edit');
  busy=true;const prev=data.maps.find(m=>m.id===current?.id);
  try{
    const result=await api('edit',{rev:data.rev,action:options.remove?'delete':'save',...map},true);
    data=await api('data');
    if(options.remove||!map.id||options.switch)openMap(result.id);
    else{
      if(!options.undo){undo.push(prev);if(undo.length>15)undo.shift();}
      current=structuredClone(data.maps.find(m=>m.id===result.id));
      if(!current)return openMap('');
      $('maps').selectedOptions[0].textContent=current.name;
      health();draw(options.fit);epochs.mapTimeline();
      if(picked){const n=objects.find(n=>n.id===picked);if(n)details(n,false);else closeDetails();}
    }
  }catch(err){
    if(prev){current=structuredClone(prev);draw();}
    throw err;
  }finally{busy=false;}
}
function save(options){return commit(current,options).catch(e=>notice(e.message));}
$('maps').onchange=()=>openMap($('maps').value);
$('undo').onclick=()=>{if(undo.length&&!busy)commit(undo.pop(),{undo:true,fit:true}).catch(e=>notice(e.message));};
function toggle(n){
  if(busy)return;
  n.folded=!n.folded;
  if(!n.folded && n.type==='Pin' && agents(n).length>18)notice('Showing 18 recent agents. Open the project to choose any subset.');
  save({fit:true});
}
for(const k of ['fold','unfold'])$(k).onclick=()=>{
  for(const n of current.nodes)n.folded=k==='fold';
  save({fit:true});
};
$('arrange').onclick=()=>{arrange(current.nodes);for(const n of current.nodes)delete n.offsets;save({fit:true});};
function newMap(include=false){
  const selected=include?[...basket.values()]:[];
  const label='Map '+(data.maps.length+1);
  form(selected.length?'Track '+selected.length+' selected sources':'New map',[
    input('Map name',label),...(selected.length?[paragraph('Check these sources in parallel on this Mac. Each source is tracked once, even when used on several maps. No agent will be launched.')]:[paragraph('Start with an empty map. Add regions, then choose the sources you want to track.')])
  ],selected.length?'Create and track':'Create map',async d=>{
    const items=selected.map(s=>pin(s,''));
    arrange(items);
    await commit({name:d.name,nodes:items});tray();
  });
}
$('new').onclick=()=>newMap(!!basket.size);
function pin(s,parent){
  return {id:uid(),type:'Pin',source:s.id,name:s.name.slice(0,120),parent,x:0,y:0,folded:true,agents:null};
}
$('track').onclick=()=>{
  if(!current)return newMap(true);
  const selected=[...basket.values()].filter(s=>!current.nodes.some(n=>n.source===s.id));
  const destinations=regions('Pin',selected.every(s=>s.kind==='Drive'));
  const parent=destinations.some(([id])=>id===picked)?picked:'';
  form('Add '+selected.length+' to '+current.name,[select('Place in','parent',destinations,parent),paragraph('Only chosen sources are monitored. Removing the last pin for a source stops its checks.')],'Add and track',async d=>{
    const next=structuredClone(current);
    const p=next.nodes.find(n=>n.id===d.parent);
    const placing=selected.map(s=>pin(s,d.parent));
    if(p)p.folded=false;
    const alone=!next.nodes.length || p&&!children(p.id).length;
    const startY=p?p.y:Math.max(-118,...next.nodes.map(n=>n.y))+118;
    const wide=p?1:Math.ceil(Math.sqrt(placing.length*.65));
    placing.forEach((n,i)=>{
      n.x=(p?p.x+288:0)+i%wide*272;
      n.y=startY+Math.floor(i/wide)*112-(p?(placing.length-1)*56:0);
    });
    next.nodes.push(...placing);
    if(alone && !p)arrange(next.nodes);
    if(p && !alone){
      const last=Math.max(...children(p.id).map(n=>n.y));
      placing.forEach((n,i)=>n.y=last+112*(i+1));
    }
    await commit(next,{fit:true});basket.clear();tray();closeDetails();showTab('tree');if(mobile())sidebar(false);fit();notice('');
  });
};
$('mapEdit').onclick=()=>{
  const opts=[['rename','Rename'],['copy','Duplicate layout'],['delete','Delete this map']];
  const label=input('Name',current.name);
  const action=select('Action','action',opts,'rename');
  const desc=paragraph('Other maps and the original projects stay unchanged.');
  action.lastChild.onchange=e=>{
    const a=e.target.value;label.hidden=a==='delete';label.lastChild.value=current.name+(a==='copy'?' copy':'');
    $('ok').textContent=a==='delete'?'Delete map':'Save';
    desc.textContent=a==='delete'?'Delete only this layout. Sources used nowhere else will stop tracking.':'Other maps and the original projects stay unchanged.';
  };
  form('Map options',[action,label,desc],'Save',d=>commit({...current,id:d.action==='copy'?undefined:current.id,name:d.name},{remove:d.action==='delete'}));
};
function newRegion(parent=''){
  const base=byId(parent),options=levels.slice(base?levels.indexOf(base.type)+1:0,4).map(t=>[t,t]);
  if(!options.length)return $('add').click();
  const type=select('Level','type',options,options[0][0]),where=select('Inside','parent',regions(options[0][0]),parent);
  type.lastChild.onchange=replaceWhere;
  function replaceWhere(){
    const s=select('Inside','parent',regions(type.lastChild.value),parent);
    where.lastChild.replaceWith(s.lastChild);
  }
  form('Add region',[type,input('Name','','name','For example, Studio'),where],'Add region',async d=>{
    const p=byId(d.parent),[x,y]=vacant({x:p?p.x+285:0,y:p?p.y:0});
    const n={...d,id:uid(),x,y,folded:false},next=structuredClone(current);
    if(p)next.nodes.find(a=>a.id===p.id).folded=false;
    next.nodes.push(n);
    closeDetails();await commit(next,{fit:true});showTab('tree');if(mobile())sidebar(false);
  });
}
$('region').onclick=$('group').onclick=()=>newRegion();
function closeDetails(){
  picked='';$('detail').hidden=true;document.querySelectorAll('.place.active,.branch.active').forEach(b=>b.classList.remove('active'));
}
function detailContent(n){
  const d=$('detail'),type=projectType(n),s=source(n),position=d.scrollTop;
  const exit=button('×',closeDetails,'close');exit.ariaLabel='Close details';
  d.replaceChildren(row(row(glyph(type),text(type,'strong')),exit),text(n.name,'h2'));
  const p=byId(n.parent);
  if(p)d.append(button('↖ '+p.name,()=>details(p)));
  if(n.agent){
    d.append(paragraph(n.state+' · '+age(n.at)),paragraph(n.runtime==='Wayz'?'Reported by the selected Wayz drive.':'Last update from local session metadata. No transcript was imported.'));
    d.append(button('Hide on this map',()=>{p.agents=agents(p).filter(a=>a.id!==n.agent).map(a=>a.id);closeDetails();save();},'border'));
    return;
  }
  if(n.source){
    d.append(text(s.path||'','small','muted'),button('Explore phases',()=>projectHistory.open(s),'primary'));
    d.append(paragraph('Created locally · '+epochs.fmt(s.created)));
    if(s.dates?.length)d.append(paragraph('Activity · '+s.dates.length+' dated days · '+epochs.fmt(s.dates[0])+' – '+epochs.fmt(s.dates.at(-1))));
    if(s.error)d.append(paragraph(s.error+' · retrying automatically. Showing the last known snapshot.'));
    const metrics=el('div',{className:'metrics'});
    const metric=(value,label)=>metrics.append(el('div',{},text(value,'b'),label));
    if(s.kind==='Drive'){metric((s.done||0)+' / '+(s.total||0),'Reached');metric(s.events||0,'Events');metric(s.calls||0,'Tool calls');metric(s.landmarks||0,'Landmarks');}
    else{metric(s.files==null?'…':count(s.files),'Files');metric(age(s.at),'Last update');}
    d.append(metrics,paragraph((s.checked?'Last checked '+new Date(s.checked*1000).toLocaleTimeString():'Checking this source…')+' · '+data.maps.filter(m=>m.nodes.some(r=>r.source===s.id)).length+' map(s)'));
    if(s.notes?.length)d.append(paragraph(s.notes.join(' · ')));
    if(s.url)d.append(el('a',{href:s.url,target:'_blank',rel:'noopener noreferrer',textContent:'Open drive review ↗'}));
    if(s.kind!=='Drive'){
      const link=button('Link a Wayz drive',()=>{
        if(basket.size){notice('Finish or clear your current selection first.');return;}
        filter=group=$('query').value='';kind='Drive';showTab('browse');$('detail').hidden=true;
        notice('Select a drive. This pin will be its parent.');
      },'border');
      d.append(link);
      const links=children(n.id);
      if(links.length)d.append(button(n.folded?'Expand linked drives':'Fold linked drives',()=>toggle(n),'border'));
    }
    if(s.kind!=='Product'){
      d.append(el('hr'));
      const all=s.agents||[],box=el('div',{id:'agents'});
      const pickAll=button('All + future',()=>{n.agents=null;n.folded=false;save({fit:true});});
      const none=button('None',()=>{n.agents=[];save();});
      d.append(row(text('Agents · '+agents(n).length+'/'+all.length,'strong'),pickAll,none));
      if(!all.length)d.append(paragraph('No matching agent metadata yet. New matches appear automatically with All + future.'));
      else{
        for(const a of all){
          const input=el('input',{type:'checkbox',checked:n.agents==null || n.agents.includes(a.id)});
          input.onchange=()=>{
            const subset=new Set(n.agents??agents(n).map(a=>a.id));
            input.checked?subset.add(a.id):subset.delete(a.id);
            n.agents=[...subset];n.folded=false;save({fit:true});
          };
          box.append(el('label',{className:'agentrow'},input,glyph('Agent'),el('span',{},text(a.name,'b'),text(a.state+' · '+age(a.at),'small'))));
        }
        d.append(box,paragraph((n.agents==null?'Includes future matches.':'Showing your selection. New sessions stay hidden.')+(all.length>18?' The 18 most recent matching agents appear on the canvas.':'')));
        if(agents(n).length)d.append(button(n.folded?'Expand agents':'Fold agents',()=>toggle(n),'border'));
      }
    }
    if(s.history?.length>1){
      const changes=el('details',{},text('Recent updates','summary'));
      for(const h of s.history.slice(0,10))changes.append(paragraph(new Date(h.t*1000).toLocaleString()+' · '+(h.events?h.events+' events':h.files+' files')+' · '+h.agents+' agents'));
      d.append(changes);
    }
  }else{
    d.append(paragraph(sub(n)));
    if(n.type!=='City')d.append(button('Add nested region',()=>newRegion(n.id),'border'));
    d.append(button('Add projects here',()=>{showTab('browse');$('detail').hidden=true;},'primary'));
  }
  const where=select('Inside','parent',regions(n.type,s.kind==='Drive'),n.parent);
  d.append(el('hr'),button('Rename or move',()=>form('Edit place',[input('Name',n.name),where],'Save',async v=>{
    n.name=v.name;
    if(n.parent!==v.parent){
      n.parent=v.parent;
      const parent=byId(n.parent);
      if(parent)parent.folded=false;
      move(n,...vacant({x:parent?parent.x+282:0,y:parent?parent.y:0},n.id));
    }
    await commit(current,{fit:true});
  }),'border'));
  const omit=new Set([n,...descendants(n)].map(r=>r.id)), targets=current.nodes.filter(r=>!omit.has(r.id)&&visible(r));
  if(targets.length)d.append(button('Place nearby',()=>form('Place nearby',[select('Move close to','near',targets.map(r=>[r.id,r.name]),targets[0].id)],'Move',async v=>{
    const near=byId(v.near);move(n,...vacant({x:near.x,y:near.y+112},n.id));await commit(current,{fit:true});
  }),'border'));
  d.append(button('Remove from map',()=>form('Remove '+n.name+'?',[paragraph(n.source?'This drops the pin. Tracking stops when no other map uses it. The original stays where it is.':'Its children move one level up. Their tracking continues.')],'Remove',async ()=>{
    const next=structuredClone(current);
    next.nodes=next.nodes.filter(r=>r.id!==n.id);
    next.nodes.filter(r=>r.parent===n.id).forEach(r=>r.parent=n.parent);
    closeDetails();await commit(next,{fit:true});
  }),'danger'));
  d.scrollTop=position;
}
function details(n,focus=true){
  if(!n)return;
  if(mobile())sidebar(false);
  if(picked!==n.id)$('detail').scrollTop=0;
  picked=n.id;$('detail').hidden=false;
  detailContent(n);
  for(const b of nodes.children)b.classList.toggle('active',b.dataset.id===picked);
  hierarchy();
  if(focus&&!mobile())center(n);
}

function pair(){
  const [a,b]=[...points.values()],bounds=stage.getBoundingClientRect();
  return {length:Math.max(5,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2-bounds.left,y:(a.y+b.y)/2-bounds.top};
}
stage.onpointerdown=e=>{
  if(e.button!==0||busy||e.target.closest('button,select,a'))return;
  const item=current&&objects.find(n=>n.id===e.target.closest('.place')?.dataset.id);
  stage.setPointerCapture(e.pointerId);
  points.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(points.size>1){gesture={pinch:pair(),changed:gesture?.changed};return;}
  gesture={item,x:e.clientX,y:e.clientY,dx:item?.x??cam.x,dy:item?.y??cam.y};
};
stage.onpointermove=e=>{
  if(!gesture||!points.has(e.pointerId))return;
  points.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(gesture.pinch){
    if(points.size>1){
      const now=pair(),was=gesture.pinch;
      zoom(now.length/was.length,was.x,was.y);
      cam.x+=now.x-was.x;cam.y+=now.y-was.y;transform();gesture.pinch=now;
    }
    return;
  }
  const g=gesture,x=e.clientX-g.x,y=e.clientY-g.y;
  if(!g.moved&&Math.hypot(x,y)<5)return;
  g.moved=true;
  if(g.item&&!vertical){
    const n=g.item.agent?objects.find(o=>o.id===g.item.id):g.item;
    move(n,g.dx+x/cam.z,g.dy+y/cam.z);g.changed=true;draw();
  }else{cam.x=g.dx+x;cam.y=g.dy+y;transform();}
};
stage.onpointerup=stage.onpointercancel=e=>{
  if(!points.delete(e.pointerId)||points.size||!gesture)return;
  const g=gesture;gesture=null;
  if(g.changed)save();
  else if(!g.moved&&!g.pinch&&e.type==='pointerup'){
    if(g.item)details(g.item);
    else{closeDetails();if(mobile())sidebar(false);}
  }
};
stage.addEventListener('wheel',e=>{
  e.preventDefault();const b=stage.getBoundingClientRect();
  zoom(Math.exp(Math.max(-.7,Math.min(.7,-e.deltaY*(e.ctrlKey?.012:.004)))),e.clientX-b.left,e.clientY-b.top);
},{passive:false});
$('minus').onclick=()=>zoom(.72);$('plus').onclick=()=>zoom(1.4);$('fit').onclick=fit;
$('help').onclick=()=>form('Explore Atlas',[
  paragraph('Discover lists local projects, nested packages, apps and Wayz drives. Click a location to narrow the list. Add a folder to include other workspaces or mounted volumes.'),
  paragraph('Choose pins and create a map. States can contain Counties, Districts and Cities. You can skip levels. Click a place to nest or move it. Drag a place to move its whole branch.'),
  paragraph('Only pinned sources are checked. Project checks use file metadata and matching workspace activity. Wayz drive pins show reported progress. This never starts a model.'),
  paragraph('Scroll or pinch to zoom. Drag to pan. Press F to fit, / to search and Escape to close details.')],'Got it',()=>{});
addEventListener('keydown',e=>{
  if(dialog.open||$('phaseDesk').open||e.metaKey||e.ctrlKey||e.altKey||e.target.matches('input,select'))return;
  if(e.key==='Escape'){closeDetails();if(mobile())sidebar(false);}
  if(e.key==='/'){e.preventDefault();$('add').click();}
  if(e.key.toLowerCase()==='f')fit();
  if(e.key==='+'||e.key==='=')zoom(1.35);
  if(e.key==='-')zoom(.75);
});
const epochs=setupEpochs();
const projectHistory=setupProjectHistory();
new ResizeObserver(()=>{if(current){if(vertical!==mobile())draw();fit();}else overview();}).observe(stage);

let polling=false, first=true, lastLibrary=0;
async function poll(){
  if(polling||busy||gesture||document.hidden)return;
  polling=true;
  try{
    const before=data, result=await api('data',{known:before.token||''});
    const next=result.unchanged?{...before,scan:result.scan}:result;
    if(busy||gesture||next.rev<data.rev)return;
    if(!first && next.rev!==before.rev && dialog.open){
      notice('Map changed in another tab. Close this dialog to refresh.');return;
    }
    data=next;health();
    if(first){
      first=false;
      openMap(location.hash.slice(1)||localStorage.getItem('wayz-atlas'),true);
    }else if(before.rev!==data.rev){
      openMap(current?.id,true);notice('Updated from another tab.');
    }else{
      epochs.tick(before,data);
    }
    if(current&&!result.unchanged){
      draw();
      const n=objects.find(n=>n.id===picked);
      if(n&&!$('detail').hidden&&!$('detail').matches(':focus-within')){
        const top=$('agents')?.scrollTop;
        detailContent(n);
        if(top&&$('agents'))$('agents').scrollTop=top;
      }
    }
    if(!before.scan.scanned&&data.scan.scanned||data.scan.total!==before.scan.total||before.scan.scanning!==data.scan.scanning)dirtyCatalog=true;
    if(dirtyCatalog && tab==='browse' && (!data.scan.scanning||Date.now()-lastLibrary>2200)){
      dirtyCatalog=false;lastLibrary=Date.now();await refreshLibrary(false,true);
    }
    projectHistory.resume();
    if(data.scan.skipped&&!data.scan.scanning&&before.scan.scanning)notice(data.scan.skipped+' folders could not be read.');
  }catch(e){
    $('health').textContent='Reconnecting…';$('health').classList.add('busy');
    if(first)notice(e.message);
  }finally{polling=false;}
}
document.addEventListener('visibilitychange',poll);
setInterval(poll,1400);poll();
