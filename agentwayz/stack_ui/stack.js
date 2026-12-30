'use strict';
const $=s=>document.querySelector(s), colors={tool:'#7296c0',request:'#c45691',reply:'#7b59bf',driving:'#2466db',arrived:'#118358',blocked:'#ce4058',waiting:'#c08613',plan:'#a2afc2',open:'#a2afc2'};
const states={driving:'Driving',waiting:'Waiting',blocked:'Blocked',arrived:'Reached',open:'Planned'};
const health={online:'Page online',offline:'Page unreachable',paused:'Paused',manual:'Manual',unavailable:'Source unavailable'};
const marks={...states,tool:'Tool',reply:'Reply',request:'Request',plan:'Plan'};
let latest,minutes=60,hover=null,offline=false,timer,fetching=false;
const clock=(s,date=false)=>new Date(s*1000).toLocaleString([],date?{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}:{hour:'2-digit',minute:'2-digit',hour12:false});
const rows=[];
function windowRange(){
  const end=Math.floor(latest.at);
  const begin=minutes?end-minutes*60:latest.tracks.reduce((t,r)=>Math.min(t,r.history?.[0]?.[0]||t),end-60);
  return [begin,end];
}
function node(tag,txt,cls){
  const e=document.createElement(tag);e.textContent=txt;if(cls)e.className=cls;return e;
}
function create(index){
  const el=$('#lane').content.firstElementChild.cloneNode(true);
  const find=s=>el.querySelector(s);
  find('.number').textContent=String(index+1).padStart(2,'0');
  const plot=find('.plot');
  plot.onpointermove=e=>{
    const box=plot.getBoundingClientRect();hover=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width));cursor();
  };
  plot.onpointerleave=()=>{hover=null;cursor();};
  $('#rows').append(el);
  return {el,find,index};
}
function cursor(){
  const [a,b]=windowRange();
  rows.forEach(({find,index})=>{
    const el=find('.cursor');el.hidden=hover==null;if(el.hidden)return;
    const x=a+(b-a)*hover, events=latest.tracks[index].history||[];
    const radius=(b-a)*.011, near=events.filter(([t])=>Math.abs(t-x)<radius);
    el.style.left=hover*100+'%';el.classList.toggle('right',hover>.48);
    el.replaceChildren(node('span',clock(x,b-a>86400)+' · '+(near.length?near.length+' nearby · '+marks[near.at(-1)[1]]:'No events')));
  });
}
function draw({find},r){
  const canvas=find('canvas'), w=canvas.clientWidth,h=canvas.clientHeight;
  const [a,b]=windowRange(),ratio=Math.min(window.devicePixelRatio||1,2);
  if(!w)return;
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  const c=canvas.getContext('2d');c.scale(ratio,ratio);
  const long=b-a>86400, ticks=Math.max(2,Math.min(8,Math.floor(w/(long?140:78))));
  const axis=find('.axis');axis.replaceChildren();
  for(let i=0;i<=ticks;i++){
    const x=i*w/ticks;
    c.fillStyle='#e7edf5';c.fillRect(Math.floor(x),0,1,h);
    const tick=node('span',clock(a+(b-a)*i/ticks,long));
    tick.style.left=i/ticks*100+'%';
    tick.style.transform='translateX('+(i===0?0:i===ticks?-100:-50)+'%)';
    axis.append(tick);
  }
  const bins=Array.from({length:Math.max(1,Math.floor(w/5))},()=>({n:0}));
  const priority=['tool','plan','open','reply','driving','arrived','waiting','request','blocked'];
  let count=0;
  for(const [time,kind] of r.history||[]){
    if(time<a||time>b+1)continue;
    count++;
    const bin=bins[Math.min(bins.length-1,Math.floor((time-a)/(b-a)*bins.length))];
    bin.n++;
    if(!bin.kind||priority.indexOf(kind)>priority.indexOf(bin.kind))bin.kind=kind;
  }
  const scale=w/bins.length;
  bins.forEach(({n,kind},i)=>{
    if(!n)return;
    const x=(i+.5)*scale,bar=Math.min(h-7,6+Math.log2(n+1)*7);
    c.fillStyle=colors[kind];c.beginPath();c.roundRect(x-1.75,h-bar,3.5,bar,2);c.fill();
    if(!['tool','plan','open'].includes(kind)){
      c.beginPath();c.arc(x,h-bar-2,2.8,0,Math.PI*2);c.fill();
    }
  });
  find('.plot').setAttribute('aria-label',count+' events in the selected time window');
  if(!count){c.fillStyle='#526886';c.font='12px Rubik, sans-serif';c.fillText('No events in this window',10,h*.65);}
}
function update(row,r){
  const {find,index}=row, stops=r.stops||[], c=r.counts||{}, ok=!offline&&r.online;
  find('h2').textContent=r.label;
  const badge=find('.health');
  badge.textContent=offline?'Snapshot':health[r.status];
  badge.className='health '+(!ok?'problem':r.status==='online'?'ok':'manual');
  const link=find('a');
  if(ok)link.href='/source/'+index;else link.removeAttribute('href');
  link.setAttribute('aria-disabled',String(!ok));link.setAttribute('aria-label','Open source · '+r.label);
  link.textContent=ok?'Open source ↗':'Source offline';
  const age=Math.max(0,Date.now()/1000-r.last);
  find('.age').textContent=r.last?'Last event '+(age<60?Math.floor(age)+'s ago':age<3600?Math.floor(age/60)+'m ago':clock(r.last,true)):'No snapshot';
  const status=!r.counts?'Unknown':!stops.length?'No stops':c.blocked?'Blocked':c.driving?'In progress':c.waiting?'Waiting':c.open?'Planned':'All stops reached';
  find('strong').textContent=status;
  find('.progress').textContent=r.counts?c.arrived+' / '+stops.length+' reached':'—';
  const active=stops.filter(p=>p.state==='driving'||p.state==='blocked'||p.state==='waiting').sort((p,q)=>q.at-p.at);
  const caption=ok&&r.until>Date.now()/1000&&r.caption;
  const line=r.incomplete?'Event gap · partial progress':caption||active[0]?.title||stops.find(p=>p.state==='open')?.title||stops.at(-1)?.title||'Waiting for the source';
  find('.line').textContent=line;find('.line').title=caption?'Public activity · '+line:line;
  find('summary').textContent=(r.counts?['driving','blocked','waiting','open'].map(s=>c[s]+' '+states[s].toLowerCase()).join('  ·  ')+'   —   View stops':'No stop data')+(r.status==='unavailable'&&r.last?' · Last snapshot':'');
  const signature=JSON.stringify(stops);
  if(signature!==row.signature){
    row.signature=signature;
    find('.meter').replaceChildren(...stops.map(p=>{
      const e=node('i','',p.state);e.title=states[p.state]+' · '+p.title;e.style.flex='1';return e;
    }));
    find('ol').replaceChildren(...stops.map((p,i)=>{
      const li=node('li',''), title=node('span',p.title);title.dir='auto';
      li.append(node('span',String(i+1)),node('b',states[p.state],p.state),title);return li;
    }));
  }
  draw(row,r);
}
function render(){
  const msg=$('#notice'),net=$('#network');
  net.textContent=offline?'Reconnecting…':'Updated '+clock(latest.at);
  net.className=offline?'problem':'ok';
  msg.hidden=!offline;
  if(offline)msg.textContent=latest?'View disconnected. Showing the last snapshot. Retrying automatically.':'Waiting for the local viewer. Retrying automatically.';
  if(!latest)return;
  const tracks=latest.tracks, n=tracks.length;
  while(rows.length>n)rows.pop().el.remove();
  const connected=tracks.filter(r=>r.online).length;
  $('#title').textContent=n+' routes · '+(offline?'Last snapshot':connected+' source pages online');
  const total=tracks.reduce((t,r)=>t+(r.stops?.length||0),0);
  const reached=tracks.reduce((t,r)=>t+(r.counts?.arrived||0),0);
  const partial=tracks.some(r=>r.incomplete||r.status==='unavailable');
  $('#counts').textContent=reached+' of '+total+' stops reached across all routes'+(partial||offline?' · Includes partial or last known data':connected<n?' · Reading local route files':'');
  tracks.forEach((r,i)=>update(rows[i]??(rows[i]=create(i)),r));
  cursor();
}
async function poll(){
  if(fetching)return;
  fetching=true;clearTimeout(timer);
  try{
    const res=await fetch('/state',{headers:{'X-Wayz-Stack':'1'},signal:AbortSignal.timeout(5000),cache:'no-store'});
    if(!res.ok)throw Error();
    const data=await res.json();if(!Array.isArray(data.tracks))throw Error();
    latest=data;offline=false;
  }catch{offline=true;}
  finally{fetching=false;timer=setTimeout(poll,document.hidden?6000:1600);}
  render();
}
for(const b of document.querySelectorAll('#period button'))b.onclick=()=>{
  minutes=Number(b.dataset.min);
  for(const k of document.querySelectorAll('#period button'))k.setAttribute('aria-pressed',String(k===b));
  if(latest)render();
};
addEventListener('resize',()=>{if(latest)render();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
poll();
