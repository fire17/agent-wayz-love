/* Rainbow Ways. User intent is a read-only projection of the original drive.
   The sandbox never receives the drive, transport or write permissions. */
(() => {
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const icon=(path,w=18)=>'<svg width="'+w+'" height="'+w+'" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  const rainbow='<svg width="36" height="30" aria-hidden="true" viewBox="0 0 40 32" fill="none" stroke-width="3.6" stroke-linecap="round">'+['#ef606b','#fbb02d','#15ad81','#3376e9','#8954e8'].map((color,i)=>{const r=18-i*3.95;return '<path stroke="'+color+'" d="M'+(20-r)+' 25 a'+r+' '+r+' 0 0 1 '+r*2+' 0"/>'}).join('')+'</svg>';
  const I={
    back:icon('M20 12H4m7-7-7 7 7 7'),close:icon('M6 6l12 12M6 18L18 6'),
    road:icon('M4 16c0-8 16 0 16-8M6 18a2 2 0 1 0-4 0 2 2 0 0 0 4 0M22 6a2 2 0 1 0-4 0 2 2 0 0 0 4 0'),
    play:icon('M7 4v16l12-8z'),pause:icon('M8 5v14m8-14v14'),
    next:icon('M8 5l7 7-7 7'),prev:icon('M16 5l-7 7 7 7'),
    restart:icon('M3 10a9 9 0 1 1 2 8M3 4v6h6'),
    send:icon('M21 3 9 15m12-12-7 18-5-6-6-5z'),
    guide:icon('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16 8l-3 6-5 2 3-6z',23),
    search:icon('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6'),
    list:icon('M4 6h1M4 12h1M4 18h1M9 6h11M9 12h11M9 18h11'),
    plus:icon('M6 12h12m-6-6v12'),minus:icon('M6 12h12'),
    pin:icon('M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0M14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0'),
    check:icon('M4 13l5 5L20 6'),expand:icon('M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5'),
    eye:icon('M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'),
    layer:icon('m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5'),
  };
  const colors=['#e24b52','#ef8234','#ebba1b','#11a576','#2d79e5','#8650d7'];
  const grades=[['חסר','פער משמעותי','חלקי','עובד','טוב מאוד','מצוין'],['Missing','Major gap','Partial','Pass','Very good','Excellent']];
  const tint=s=>colors[s]||'#a2b1c6';
  const dist=[['#1472d6','#dfedff'],['#048268','#daf6eb'],['#7450c6','#eee8ff'],['#a06219','#fff1d0']];
  // One quiet city under every route. Static geometry, no raster layer or timers.
  const city='<svg class="rw-city" stroke="none" aria-hidden="true" viewBox="0 0 910 650" preserveAspectRatio="xMidYMid slice"><defs><pattern id="rw-town" width="194" height="159" patternUnits="userSpaceOnUse" patternTransform="rotate(-13)"><rect width="194" height="159" fill="#e3ebf4"/><path d="M0 0H194V159H0ZM0 82H194M63 0V159M138 0V159" fill="none" stroke="#f7fbff" stroke-width="8"/><path d="M18 19h25v43H18zM81 21h34v19H81zM78 51h30v14H78zM18 97h30v29H18zM78 97h41v47H78zM150 96h25v24h-25z" fill="#dae4f0"/></pattern><pattern id="rw-park" width="48" height="40" patternUnits="userSpaceOnUse"><rect width="48" height="40" fill="#c6e8d8"/><g fill="#a3d9bd"><circle cx="34" cy="10" r="4"/><circle cx="16" cy="27" r="5"/></g></pattern></defs><rect width="100%" height="100%" fill="url(#rw-town)"/><g fill="url(#rw-park)" transform="rotate(-13 460 320)"><rect x="40" y="10" width="167" height="130" rx="24"/><rect x="612" y="424" width="126" height="170" rx="25"/><rect x="809" y="75" width="180" height="120" rx="25"/><rect x="-18" y="508" width="119" height="120" rx="10"/></g><g fill="none"><path d="M-20 265C120 268 153 334 176 453S396 497 463 614L517 700" stroke="#aedaf4" stroke-width="56"/><path d="M-20 265C120 268 153 334 176 453S396 497 463 614L517 700" stroke="#c8e9ff" stroke-width="2"/><path d="M-50 528 965 301M-35 147Q114 207 326 86L601-30M734-30 932 650" stroke="#fff" stroke-width="14"/><path d="M-50 528 965 301M-35 147Q114 207 326 86L601-30M734-30 932 650" stroke="#d5e0ed" stroke-width="1.4" stroke-dasharray="8 8"/></g></svg>';
  const el=(tag,cls)=>{const o=document.createElement(tag);o.className=cls;return o};
  const button=(action,body,attrs='')=>'<button type="button" data-do="'+action+'" '+attrs+'>'+body+'</button>';
  const safe=v=>'<bdi dir="auto">'+esc(v)+'</bdi>';
  const active=x=>x.state==='active'||!x.state;
  // Construct only inside an open native inspector, after an explicit user action.
  // The compiler manifest contains no board fields. The only samples are five sums.
  function createLoveLens(host,onClose){
    const manifest=[{"name":"rw_space","file":"roads.blood","line":14,"calls":[]},{"name":"rw_layout","file":"roads.blood","line":29,"calls":["lanes.clip"]},{"name":"rw_marker","file":"roads.blood","line":168,"calls":[]},{"name":"rw_tint","file":"roads.blood","line":7,"calls":[]},{"name":"rw_hit","file":"roads.blood","line":116,"calls":[]}];
    const root=el('section','rw-love');
    root.id='rw-love';root.setAttribute('aria-labelledby','rw-love-title');
    let he=false,paused=false,closed=false,stop=null,frame=0,selected=1,total=0;
    const counts=manifest.map(()=>0);
    // Sample the paint totals only while the user is looking. The geometry
    // observer schedules this view's refresh, so no polling or extra timer.
    let baseline=null,plans=0,strokes=0;
    function paintDelta(){
      if(!baseline)return;
      const now=window.LovePaint?.stats();
      if(now){plans+=now.plans-baseline.plans;strokes+=now.strokes-baseline.strokes}
      baseline=now;
    }
    const t=(a,b)=>he?a:b;
    const find=id=>root.querySelector('#rw-love-'+id);
    const labels=()=>[
      t('מיקום המסלולים מעל העבודה','Positions the lanes above the drive'),
      t('פריסת התחנות לפי התקריב','Places stops at the current zoom'),
      t('גודל ומיקום ספרות הציון','Sizes and places grade labels'),
      t('בחירת צבע לציון','Chooses the grade color'),
      t('זיהוי תחנה לפי מיקום הלחיצה','Finds the stop under a pointer')
    ];
    function cancel(){
      paintDelta();baseline=null;
      if(stop){stop();stop=null}
      if(frame){cancelAnimationFrame(frame);frame=0}
    }
    function draw(){
      frame=0;
      if(closed||!root.isConnected||host.hidden||document.hidden)return;
      paintDelta();
      const painting=find('paint');
      painting.hidden=!window.LovePaint?.stats().ready;
      const line=t('ציור הכבישים','Road paint')+' · '+plans.toLocaleString()+' '+t('מקבצים','batches')+' · '+strokes.toLocaleString()+' '+t('קווים','strokes');
      if(painting.textContent!==line)painting.textContent=line;
      const sum=total.toLocaleString(he?'he-IL':'en-US');
      if(find('total').textContent!==sum)find('total').textContent=sum;
      for(let i=0;i<counts.length;i++){
        const counter=find('count-'+i);
        const value=counts[i].toLocaleString(he?'he-IL':'en-US');
        if(counter.textContent!==value)counter.textContent=value;
      }
    }
    function receive(i){
      counts[i]++;total++;
      if(!frame)frame=requestAnimationFrame(draw);
    }
    function describe(){
      const fn=manifest[selected];
      const box=find('source');
      box.replaceChildren();
      const line=el('bdi','');
      line.dir='ltr';line.textContent=fn.file+' · L'+fn.line;
      const reason=el('span','');
      reason.textContent=labels()[selected];
      box.append(reason,line);
      if(fn.calls.length){
        const links=el('span','rw-love-links');
        links.textContent=t('קישור בקוד','Static link')+' · '+fn.calls.join(', ');
        box.append(links);
      }
      for(let i=0;i<manifest.length;i++)find('fn-'+i).setAttribute('aria-pressed',String(i===selected));
    }
    function sync(){
      cancel();
      if(closed||host.hidden||document.hidden||!root.isConnected)return;
      if(!paused)stop=window.LoveRoads?.get?.()?.observe?.(receive)||null;
      if(stop)baseline=window.LovePaint?.stats()||null;
      const state=find('state');
      state.textContent=paused?t('מושהה','Paused'):stop?t('פעיל','Live'):t('המנוע אינו זמין','Unavailable');
      root.classList.toggle('observing',!!stop);
      find('pause').textContent=paused?t('המשך','Resume'):t('השהיה','Pause');
      find('pause').disabled=!paused&&!stop;
      draw();
    }
    function shell(){
      const row=(_,i)=>'<button type="button" id="rw-love-fn-'+i+'" dir="ltr"><code>'+manifest[i].name+'</code><b id="rw-love-count-'+i+'">0</b></button>';
      root.innerHTML='<div class="rw-love-head"><strong id="rw-love-title" dir="ltr">Love · Wasm</strong>'+
        '<span id="rw-love-state" role="status"></span><button type="button" id="rw-love-pause"></button>'+
        '<button type="button" id="rw-love-reset">'+t('איפוס','Reset')+'</button>'+
        '<button type="button" id="rw-love-close" aria-label="'+t('סגירת תצפית Love','Close Love inspector')+'">×</button></div>'+
        '<div class="rw-love-fns">'+manifest.map(row).join('')+
        '<div class="rw-love-total" title="'+t('מאז הפתיחה או האיפוס','Since opening or reset')+'"><span>'+t('פריסה','Geometry')+'</span><b id="rw-love-total" dir="ltr">0</b></div></div>'+
        '<div id="rw-love-paint" hidden></div><div id="rw-love-source" aria-live="polite"></div>'+
        '<p>'+t('שנו תקריב או בחרו תחנה. כל הקריאות בזמן התצפית נספרות.','Zoom or select a stop. Counts include all calls to these exports while live.')+'</p>';
      find('pause').onclick=()=>{paused=!paused;sync()};
      find('reset').onclick=()=>{counts.fill(0);total=0;plans=strokes=0;baseline=stop?window.LovePaint?.stats():null;draw()};
      find('close').onclick=onClose;
      for(let i=0;i<manifest.length;i++){
        const button=find('fn-'+i);
        button.title=labels()[i];
        button.onclick=()=>{selected=i;describe()};
      }
      describe();
    }
    function attach(hebrew,focus=false){
      if(closed)return;
      if(!root.firstChild||he!==hebrew){he=hebrew;shell()}
      host.querySelector('.rw-body').before(root);
      sync();
      if(focus)find('fn-'+selected).focus({preventScroll:true});
    }
    function destroy(){
      if(closed)return;
      closed=true;cancel();counts.fill(0);total=0;
      document.removeEventListener('visibilitychange',sync);
      window.removeEventListener('pagehide',cancel);
      window.removeEventListener('pageshow',sync);
      root.remove();
    }
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('pagehide',cancel);
    window.addEventListener('pageshow',sync);
    return {attach,destroy};
  }
  function create(config={}){
    const demoOnly=!!config.demo;
    const native=!!config.native;
    const host=el(native?'section':demoOnly?'main':'dialog','rw-root');
    if(native){host.classList.add('rw-native');host.hidden=true}
    host.id='rainbow-ways';host.setAttribute('aria-label','Rainbow Ways');
    const mount=config.target||document.body;
    mount.append(host);
    // An overview filter belongs to one conversation. Selecting a detail
    // can clear its transient query, but returning to Plots keeps the group.
    let livePlot='*',demoPlot='*';
    let session=null,last=-1,count=-1,model,projection,sim,timer,now,section='',item='',plot='*',zoom='area',detail='item',search='',mobile=false,showPast=false,chosenAxis=-1,remember=null,scroll=0;
    let he=config.lang!=='en',languageChosen=!!config.lang||demoOnly;
    const t=(a,b)=>he?a:b;
    const labels=()=>he?['מימוש','קלות מציאה','חוויית שימוש']:['Implementation','Discovery','UI / UX'];
    const label=s=>s==null?t('לא נבדק','Unverified'):s==='na'?t('לא חל','N/A'):grades[he?0:1][s];
    const axes=s=>'<span class="rw-dots" role="img" aria-label="'+esc(labels().map((n,i)=>n+' · '+label(s[i])).join(', '))+'">'+s.map((v,i)=>'<i title="'+esc(labels()[i]+' · '+label(v))+'" style="--val:'+tint(v)+'" class="'+(v==null?'unknown':v==='na'?'na':'')+'">'+(v==null?'?':v==='na'?'–':'')+'</i>').join('')+'</span>';
    const plotName=k=>({'*':t('הכול','All'),A:t('עיקרי','Main'),B:t('תומך','Support'),C:t('עצמאי','Independent'),Q:t('לבירור','Review')})[k]||k;
    const phases=()=>({place:t('בתכנון','Planned'),drive:t('בדרך','In progress'),step:t('בעבודה','Working'),wait:t('ממתין','Waiting'),block:t('חסום','Blocked'),gate:t('דרוש אישור','Needs approval'),arrive:t('בוצע','Reached'),no:t('נדחה','Declined'),back:t('נפתח מחדש','Reopened')});
    const Q=s=>host.querySelector(s);
    const all=()=>model.batches.flatMap(b=>b.items);
    const selected=()=>all().find(r=>r.id===item);
    const district=()=>model.batches.find(b=>b.id===section);
    const matches=r=>(showPast||active(r))&&(plot==='*'||r.plot===plot)&&(!search||[r.ask,r.id,...r.sources.map(x=>x.text),...r.tactics.map(x=>x.title)].join(' ').toLowerCase().includes(search.toLowerCase()));
    const list=b=>b?.items.filter(matches)||[];
    const sets=()=>model.batches.filter(b=>list(b).length);
    const hue=b=>dist[Math.max(0,model.batches.indexOf(b))%dist.length];
    const owner=b=>b.owner?'<small class="rw-owner" dir="auto">@'+esc(b.owner)+'</small>':'';
    // Show the user's words while the reviewer is classifying the message.
    const caption=r=>r.id.startsWith('pending:')?r.sources[0]?.text||r.ask:r.ask;
    function selectDefault(){
      const choices=sets();
      let group=choices.find(x=>x.id===section)||choices.at(-1);
      if(!group){item='';section='';return}
      section=group.id;
      const rows=list(group);
      item=(rows.find(x=>x.id===item)||rows.find(x=>active(x)&&!x.ready&&x.plot==='A')||rows[0]).id;
    }
    function banner(){
      return '<header class="rw-bar"><div class="rw-brand" dir="ltr">'+rainbow+'<strong>Rainbow <em>Ways</em></strong></div>'+
        (demoOnly?'':'<div class="rw-nav">'+button('low',I.road+t('נסיעה','Drive'))+button('vision',I.layer+t('חזון','Vision'),'aria-current="page"')+'</div>')+
        '<div class="rw-tools">'+button('lang',t('EN','עב'),'aria-label="'+t('English interface','ממשק עברי')+'"')+
        (demoOnly?'':button('demo',(sim?I.back:I.play)+t(sim?'לשיחה החיה':'הדגמה',sim?'Live session':'Try demo'),'class="rw-try" aria-pressed="'+!!sim+'"'))+
        (demoOnly?'':button('low',I.close,'class="rw-dismiss" aria-label="'+t('סגירה','Close')+'"'))+'</div></header>';
    }
    function player(){
      const a=sim.state(),end=a.index===a.total-1;
      const btn=(k,ico,cap,dis=false)=>button(k,ico,'aria-label="'+cap+'" title="'+cap+'" '+(dis?'disabled':''));
      const who={user:t('משתמש','User'),agent:t('סוכן','Agent'),review:t('בדיקה','Review')}[a.speaker]||a.speaker;
      return '<section class="rw-player"><div class="rw-playline"><span class="rw-demo">'+t('הדמיה','DEMO')+'</span><div class="rw-transport" dir="ltr">'+btn('reset',I.restart,t('התחלה מחדש','Reset'))+btn('prev',I.prev,t('שלב קודם','Previous step'),!a.index)+
        btn('run',timer?I.pause:I.play,t(timer?'השהיה':'ניגון',timer?'Pause':'Play'))+btn('next',I.next,t('שלב הבא','Next step'),end)+
        '<span>'+ (a.index+1)+' / '+a.total+'</span></div><span class="rw-player-name">'+safe(a.title)+'</span></div>'+
        '<div class="rw-message" aria-live="polite"><strong class="rw-who '+(a.speaker==='agent'?'agent':'')+'">'+esc(who)+'</strong>'+safe(a.text)+'</div>'+
        '<form class="rw-write"><input autocomplete="off" dir="auto" id="rw-new" name="new" maxlength="2400" aria-label="'+t('הודעת ניסיון','Test message')+'" placeholder="'+t('הוסיפו בקשה משלכם…','Add a request…')+'"><button type="submit" aria-label="'+t('שליחה להדמיה','Send to demo')+'">'+I.send+'</button>'+
        (a.custom?button('work',I.road+t('צעד סוכן','Agent step'),a.workDone?'disabled':''):'')+'</form></section>';
    }
    function controls(){
      const c=model.coverage;
      const total=all().filter(active);
      const plots=['*','A','B','C','Q'].map(k=>{
        const n=total.filter(r=>r.plot===k||k==='*').length;
        return button('plot',(k==='*'?'':'<b>'+k+'</b>')+'<span>'+plotName(k)+'</span> <small>'+n+'</small>','data-id="'+k+'" aria-label="'+plotName(k)+' '+n+'" aria-pressed="'+(plot===k)+'" '+(!n&&k!=='*'?'disabled':''));
      }).join('');
      return '<div class="rw-filters"><div class="rw-plots">'+plots+'</div>'+
        '<label class="rw-query">'+I.search+'<input type="search" id="rw-search" dir="auto" aria-label="'+t('חיפוש במפה','Search map')+'" value="'+esc(search)+'" placeholder="'+t('חיפוש…','Search…')+'"></label>'+
        button('coverage',I.list+'<span>'+t('מקורות','Sources')+'</span><strong dir="ltr">'+c.reviewed+'/'+c.total+'</strong>','class="rw-coverage '+(c.pending.length?'has-pending':'')+'"')+'</div>';
    }
    function areaSelector(){
      return '<div class="rw-sections">'+button('overview',I.expand+'<span>'+t('מבט על','Overview')+'</span>','aria-pressed="'+(zoom==='all')+'"')+
        sets().map(b=>button('batch','<i style="--line-color:'+hue(b)[0]+'"></i>'+safe(b.name)+'<small>'+list(b).length+'</small>','data-id="'+esc(b.id)+'" aria-pressed="'+(zoom==='area'&&b.id===section)+'"')).join('')+'</div>';
    }
    function crew(rows){
      const names=[...new Set(rows.map(x=>x.by).filter(Boolean))];
      if(!names.length)return '';
      return '<span class="rw-crew" title="'+esc(names.join(', '))+'">'+
        names.slice(0,2).map(name=>'<span aria-hidden="true" class="rw-face" data-worker="'+esc(name)+'">'+esc([...name][0].toUpperCase())+'</span>').join('')+
        '<bdi dir="auto">'+esc(names[0])+'</bdi>'+(names.length>1?' +'+(names.length-1):'')+'</span>';
    }
    function paintCrew(){
      if(!config.avatar||sim)return;
      const portraits=new Map();
      for(const badge of host.querySelectorAll('.rw-face')){
        const name=badge.dataset.worker;
        if(!portraits.has(name))portraits.set(name,config.avatar(name));
        const pic=portraits.get(name);
        if(!pic)continue;
        const canvas=pic.cloneNode();
        canvas.getContext('2d')?.drawImage(pic,0,0);
        badge.replaceChildren(canvas);badge.classList.add('portrait');
      }
    }
    function stopNode(r,i,b){
      const k=r.tactics.length,done=r.tactics.filter(x=>x.status==='arrive').length;
      return button('item','<span class="rw-index" dir="ltr">'+esc(r.plot)+(b.items.indexOf(r)+1)+'</span><span class="rw-stop-copy">'+
        '<strong dir="auto">'+esc(caption(r))+'</strong><span class="rw-stop-meta">'+axes(r.scores)+'<small>'+
        (!active(r)?t('הוחלף','Replaced'):b.id==='pending'?t('לבירור','Review')+(k?' · <bdi dir="ltr">'+done+'/'+k+'</bdi>':''):r.ready?t('אומת','Verified'): k?'<bdi dir="ltr">'+done+'/'+k+'</bdi> '+t('תחנות','stops'):t('ללא תחנות','No stops'))+
        '</small></span>'+crew(r.tactics)+'</span>','class="rw-stop" data-id="'+esc(r.id)+'" aria-pressed="'+(item===r.id)+'"');
    }
    function overview(b,i){
      const r=list(b),a=r.filter(x=>x.plot==='A'&&active(x));
      return button('batch','<span class="rw-index" dir="ltr">'+String(model.batches.indexOf(b)+1).padStart(2,'0')+'</span><span class="rw-stop-copy"><strong dir="auto">'+esc(b.name)+'</strong><span dir="auto">'+esc(b.goal)+'</span><span class="rw-mini">'+r.map(x=>axes(x.scores)).join('')+'</span>'+
        '<small>'+r.length+t(' בקשות',' requests')+' · '+a.filter(x=>x.ready).length+'/'+a.length+t(' ב־A אומתו',' main verified')+'</small></span>',
        'data-id="'+esc(b.id)+'" style="--rail:'+hue(b)[0]+';--wash:'+hue(b)[1]+'" class="rw-stop rw-district"');
    }
    function mapHTML(){
      const b=district(),area=zoom==='area',rows=area?list(b):sets();
      const [color,wash]=b?hue(b):dist[0];
      return '<div class="rw-stage" style="--rail:'+color+';--wash:'+wash+'">'+city+areaSelector()+
        '<div class="rw-pan" tabindex="0" aria-label="'+t('תחנות החזון','Vision stations')+'"><div class="rw-network '+(area?'':'wider')+' '+(rows.length<5?'short':'')+'">'+
        '<svg class="rw-track" aria-hidden="true"></svg>'+
        (rows.map((r,i)=>area?stopNode(r,i,b):overview(r,i)).join('')||'<div class="rw-empty"><b>'+t('אין תחנות בתצוגה הזו','No stations here')+'</b>'+button('clear',t('איפוס סינון','Reset filters'))+'</div>')+
        '</div></div><div class="rw-maptools">'+button('out',I.minus,'aria-label="'+t('התרחקות','Zoom out')+'" '+(!area?'disabled':''))+button('in',I.plus,'aria-label="'+t('התקרבות','Zoom in')+'" '+(area?'disabled':''))+'</div>'+
        '<div class="rw-legend">'+labels().map((name,i)=>'<span><b>'+ (i+1)+'</b>'+name+'</span>').join('')+button('key',I.eye+t('מקרא','Key'))+'</div></div>';
    }
    function trace(){
      const net=Q('.rw-network'),svg=Q('.rw-track');
      if(!net||!svg||!net.offsetWidth)return;
      const base=net.getBoundingClientRect();
      const pins=[...net.querySelectorAll('.rw-index')].map(el=>{const r=el.getBoundingClientRect();return [r.x+r.width/2-base.x,r.y+r.height/2-base.y]});
      let d='';
      pins.forEach(([x,y],i)=>{
        if(!i){d='M'+x+' '+y;return}
        const [a,b]=pins[i-1],vx=(x+a)/2,vy=(y+b)/2;
        if(Math.abs(y-b)<12)d+=' C'+vx+' '+(b-50)+' '+vx+' '+(y+50)+' '+x+' '+y;
        else d+=' C'+(a+(x>a?-35:35))+' '+vy+' '+(x+(x>a?35:-35))+' '+vy+' '+x+' '+y;
      });
      svg.setAttribute('viewBox','0 0 '+base.width+' '+base.height);
      svg.innerHTML=[['#fff',11],['var(--rail)',6]].map(([c,w])=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" fill="none"/>').join('');
    }

    function rail(){
      const b=district(),r=selected(),picked=all().filter(x=>x.id===model.guide.itemId)[0];
      let action=(sim||model.guide.uncertain)&&picked?picked:r&&active(r)&&!r.ready&&['A','Q'].includes(r.plot)?r:picked;
      const g=model.guide;
      const cap=g.ready?t('כל יעדי A אומתו','Main outcomes verified'):g.open?t('יעדי A שעדיין פתוחים','Main outcomes to verify'):t('טרם הושלמה הבדיקה','Review needed');
      const test=g.uncertain||model.issues.length?g.action:action?.next||g.action;
      return '<footer class="rw-bottom '+(g.ready?'verified':'')+'">'+
      button('guide','<span class="rw-compass">'+(g.ready?I.check:I.guide)+'</span><span><b>'+esc(cap)+(g.open?' · '+g.open:'')+(g.uncertain?' · '+g.uncertain+t(' לבירור',' to review'):'')+'</b><small dir="auto">'+esc(test)+'</small></span>','class="rw-help" data-id="'+esc(action?.id)+'"')+
      (sim?'<span class="rw-synthetic">'+t('נתוני הדגמה בלבד','Simulated evidence')+'</span>':button('low',I.road+t('למפת העבודה','Work map'),'class="rw-to-work"'))+'</footer>';
    }
    function proofs(r){
      return '<div class="rw-axes">'+labels().map((tag,i)=>{
        const s=r.scores[i],n=chosenAxis===i;
        return '<div class="rw-axis">'+button('axis','<span>'+tag+'</span><span class="rw-meter">'+colors.map((c,j)=>'<i style="background:'+(s!=null&&s!=='na'&&s>=j?c:'#dfe5f0')+'"></i>').join('')+'</span>'+
          '<b><i style="--val:'+tint(s)+'"></i>'+label(s)+'</b>'+I.next,'aria-expanded="'+n+'" data-id="'+i+'"')+(n?'<p dir="auto">'+esc(r.basis[i])+'</p>':'')+'</div>'
      }).join('')+'</div>';
    }
    let sourceTurn=null;
    function quote(r){
      const runs=[];
      for(const p of r.sources){
        const tail=runs.at(-1);
        if(tail&&tail.turn===p.turn&&(+p.ref.slice(1))===+tail.last.slice(1)+1){tail.last=p.ref;tail.text+=' '+p.text}
        else runs.push({...p,last:p.ref});
      }
      const cite=p=>'<blockquote><small>'+t('הודעת משתמש ','User message ')+p.turn+(p.speaker?' · '+esc(p.speaker):'')+' · <bdi dir="ltr">'+esc(p.ref)+(p.last&&p.ref!==p.last?'–'+esc(p.last):'')+'</bdi></small><span dir="auto">'+esc(p.text)+'</span></blockquote>';
      if(!runs.length)return '';
      // Follow a source link to the phrase that was actually clicked. A new
      // correction is otherwise the lead quote on the live map.
      if(native){
        const chosen=runs.find(p=>p.turn===sourceTurn)||runs.at(-1);
        runs.splice(runs.indexOf(chosen),1);runs.unshift(chosen);
      }
      return '<div class="rw-quote">'+cite(runs[0])+(r.sources.length>1||runs[0].text.length>105?'<details class="rw-more"><summary>'+t('כל מקטעי המקור','All source segments')+' · '+r.sources.length+'</summary>'+r.sources.map(cite).join('')+'</details>':'')+'</div>';
    }
    function tactical(rows){
      if(native&&!sim&&config.updated)rows=rows.slice().sort((a,b)=>config.updated(b)-config.updated(a));
      if(!rows.length)return '<p class="rw-muted">'+t('טרם קושרה תחנה לבקשה','No linked stop yet')+'</p>';
      return '<div class="rw-tactics">'+rows.map(x=>{
        const status=phases()[x.status]||x.status;
        const card='<span class="rw-node phase-'+esc(x.status)+'"></span><span><strong dir="auto">'+esc(x.title||x.id)+'</strong><small>'+safe(x.by)+' · '+esc(status)+'</small></span>';
        return sim||!config.select?'<details><summary>'+card+'</summary><p dir="auto">'+esc(x.text||status)+'</p></details>':
          button('stop',card+(native&&x.text?'<span dir="auto" class="rw-progress">'+esc(x.text)+'</span>':'')+I.next,'data-id="'+esc(x.id)+'" title="'+esc(t('פתיחה במפת העבודה','Open on drive'))+'"');
      }).join('')+'</div>';
    }
    let lens=null;
    function closeLens(focus=false){
      if(!lens)return;
      lens.destroy();lens=null;
      const trigger=Q('.rw-love-open');
      trigger?.setAttribute('aria-expanded','false');
      if(focus)(trigger||Q('.rw-dock button'))?.focus({preventScroll:true});
    }
    function keyHTML(){
      const activeRows=all().filter(active);
      return '<h2>'+t('איך קוראים את המפה','Reading the map')+'</h2><p>'+t('לכל בקשה שלושה ציונים נפרדים. לחיצה על ציר פותחת את הראיה שמאחוריו.','Each outcome has three separate grades. Select any axis to inspect its evidence.')+'</p>'+
        (native&&!sim&&window.LoveRoads?button('love',t('Love · מה פועל במפה?','Love · Inspect map calls'),'class="rw-love-open" aria-expanded="'+!!lens+'"'):'')+
        (native?button('numbers',t('הצגת ציונים מספריים במפה','Show numbers on the map'),'class="rw-numbers" aria-pressed="'+config.numbers+'"'):'')+
        '<div class="rw-scale">'+[5,4,3,2,1,0,null,'na'].map(n=>'<span><i style="--val:'+tint(n)+'"></i>'+(typeof n==='number'?n+' · ':'')+label(n)+'</span>').join('')+'</div>'+
        '<h3>'+t('כמה אומתו ברמת מצוין','Verified at excellent')+'</h3>'+labels().map((k,i)=>{
          const measured=activeRows.filter(r=>r.scores[i]!=='na'),unknown=measured.filter(r=>r.scores[i]==null);
          return '<div class="rw-ratio"><b>'+k+'</b><span><bdi dir="ltr">'+measured.filter(r=>r.scores[i]===5).length+'/'+measured.length+'</bdi> · '+unknown.length+t(' טרם נבדקו',' unknown')+' · '+(activeRows.length-measured.length)+t(' לא חל',' N/A')+'</span></div>'
        }).join('')+'<p>'+t('A הוא היעד המרכזי. B תומך בו, C הוא מסלול עצמאי, ו־Q דורש בירור. השלמת תחנה מראה מה נעשה. הציונים דורשים בדיקה נפרדת.','A is central, B supports it, C is independent, and Q needs review. Reaching a work stop records progress. Each grade needs separate evidence.')+'</p>';
    }
    function coverageHTML(){
      const c=model.coverage;
      const turns=new Map();
      const history=all().filter(r=>!active(r));
      for(const b of model.batches)for(const r of b.items)for(const q of r.sources){
        if(!turns.has(q.turn))turns.set(q.turn,new Map());
        turns.get(q.turn).set(r.id,r);
      }
      return '<h2>'+t('כיסוי הבקשות','Request coverage')+'</h2><div class="rw-cov-number"><bdi dir="ltr">'+c.reviewed+' / '+c.total+'</bdi> '+t('מקטעים נבדקו','segments reviewed')+'</div>'+
      '<p>'+c.turns+t(' הודעות משתמש · ',' user messages · ')+c.pending.length+t(' ממתינים למיון · ',' awaiting review · ')+c.excluded+t(' עם סיבת החרגה',' excluded with reasons')+'</p>'+
      (model.issues?.length?'<p class="rw-error">'+t('סקירה לא תקינה. יש לבדוק את המקורות מחדש.','Review needs validation.')+'</p>':'')+
      (history.length?'<details class="rw-turn"><summary>'+t('בקשות שהשתנו','Changed requests')+' · '+history.length+'</summary>'+
      history.map(r=>button('find','<span>'+safe(caption(r))+'<small>'+esc(r.reason)+'</small></span>'+I.next,'data-id="'+esc(r.id)+'"')).join('')+'</details>':'')+
      (c.excluded?'<details class="rw-turn"><summary>'+t('למה הוחרגו','Exclusions')+'</summary>'+
       model.exclusions.map(x=>'<p>'+safe(x.ref)+' · '+esc(x.reason)+'</p>').join('')+'</details>':'')+
      [...turns.entries()].sort(([a],[b])=>b-a).map(([n,rows])=>'<details class="rw-turn" '+(n===c.turns?'open':'')+'><summary>'+t('הודעה ','Message ')+n+' · '+rows.size+t(' יעדים',' outcomes')+'</summary>'+
        [...rows.values()].sort((a,b)=>Number(a.sources.find(q=>q.turn===n).ref.slice(1))-Number(b.sources.find(q=>q.turn===n).ref.slice(1))).map(r=>button('find','<span>'+safe(caption(r))+'<small>'+(!active(r)?t('הוחלף · ','Replaced · '):'')+r.sources.filter(p=>p.turn===n).map(p=>esc(p.ref)).join(' · ')+'</small></span>'+I.next,'data-turn="'+n+'" data-id="'+esc(r.id)+'"')).join('')+'</details>').join('');
    }
    function mainGuide(){
      const goals=all().filter(r=>active(r)&&r.plot==='A');
      const left=goals.reduce((n,r)=>n+r.missing.length,0);
      const pending=all().filter(r=>active(r)&&r.plot==='Q');
      const checks=labels().map((name,i)=>'<div><b>'+goals.filter(r=>r.missing.includes(i)).length+'</b>'+esc(name)+'</div>').join('');
      const tasks=[...new Map(goals.flatMap(r=>r.tactics.map(x=>[x.id,x]))).values()];
      const barriers=sim?[]:config.prerequisites(tasks);
      const reasons={block:t('חסימה','Blocked'),wait:t('בהמתנה','Waiting'),no:t('המשתמש סירב','Declined'),gate:t('נדרש אישור','Approval needed'),answer:t('ממתין לתשובה','Needs an answer'),rest:t('מושהה','Paused')};
      const barrierText=({reason,task,needs})=>reason?(reasons[reason]+(task.text?' · '+safe(task.text):'')):t('ממתין ל־','Needs ')+needs.map(safe).join(' · ');
      return '<div class="rw-checks" data-count="'+left+'">'+checks+'</div>'+
        '<p>'+esc(left+' '+t('בדיקות פתוחות','open checks'))+' · '+(sim?t('תרגול מקומי','Local exercise'):t('לפי הסקירה האחרונה','Latest review'))+'</p>'+
        (pending.length?'<p class="rw-flag">'+t('יש בקשות שממתינות לבירור.','Some requests need review.')+'</p>':'')+
        (barriers.length?'<details class="rw-blockers"><summary>'+t('מה מעכב את התחנות','What’s holding up the work')+' · '+barriers.length+'</summary>'+
          barriers.map(entry=>button('stop','<span>'+safe(entry.task.title)+'<small>'+barrierText(entry)+'</small></span>'+I.next,'class="rw-todo" data-id="'+esc(entry.task.id)+'"')).join('')+'</details>':'');
    }
    function guideHTML(){
      const todo=all().filter(r=>active(r)&&!r.ready&&['Q','A'].includes(r.plot)).sort((a,b)=>(b.id===model.guide.itemId)-(a.id===model.guide.itemId)||(b.plot==='Q')-(a.plot==='Q')||a.priority.localeCompare(b.priority));
      return '<h2>'+t('מדריך להמשך','Work guide')+'</h2><p>'+t('גם אחרי ההגעה לתחנה, בודקים את היעד מול הבקשה המקורית. בחרו יעד כדי לראות את הבדיקה הבאה.','Check each outcome against the original request, even after its stops are reached. Select an outcome for the next test.')+'</p>'+
       (native?mainGuide():'')+
       (!todo.length?'<p>'+esc(model.guide.action)+'</p>':todo.map(r=>button('find','<span>'+safe(caption(r))+'<small>'+esc(r.priority)+' · '+(r.missing||[]).map(i=>labels()[i]).join(' · ')+'</small></span>'+I.next,'class="rw-todo" data-id="'+esc(r.id)+'"')).join(''));
    }
    function details(){
      const r=selected(),b=district();
      const back=native?'':button('detailClose',I.close,'aria-label="'+t('חזרה לתחנות','Back to stations')+'" class="rw-close-panel"');
      let h='';
      if(native&&detail==='index'){
        h='<h2>'+t('מסלולי הבקשות','Request plots')+'</h2>'+controls()+
          '<p class="rw-plot-meaning">'+(plot==='*'?t('בחרו מסלול כדי להדגיש את התחנות שלו במפה.','Choose a plot to highlight its stops on the map.'):
             ({A:t('הדרישות הראשיות. בכל יעד בודקים שלושה צירים.','Main requests. Each goal is checked on three axes.'),
             B:t('עבודה תומכת. פער כאן לבדו אינו מעכב את המסלול הראשי.','Supporting work. A gap here alone does not hold the main plot.'),
             C:t('מטרות עצמאיות מהשיחה.','Independent requests from the conversation.'),
             Q:t('ממתינים לבירור. סגירת משימה אינה פותרת את השאלה.','Waiting for review. Finishing a task does not resolve the question.')}[plot]))+'</p>'+(sets().map(g=>'<h3 dir="auto">'+esc(g.name)+'</h3>'+
          list(g).sort((a,b)=>Math.min(...a.refs.map(s=>+s.slice(1)))-Math.min(...b.refs.map(s=>+s.slice(1)))).map(row=>button('find','<span>'+safe(caption(row))+'<small>'+esc(row.plot)+' · '+esc(row.priority)+'</small></span>'+axes(row.scores),'class="rw-todo" data-id="'+esc(row.id)+'"')).join('')).join('')||'<p>'+t('אין תוצאות','No matches')+'</p>');
      }else if(detail==='key')h=keyHTML();
      else if(detail==='coverage')h=coverageHTML();
      else if(detail==='guide')h=guideHTML();
      else if(zoom==='all'){
        h='<h2>'+t('מה ביקשת','Your goals')+'</h2><p>'+t('בחרו אזור כדי להיכנס לבקשות, למקורות ולעבודה של כל סוכן.','Choose a district to inspect user requests, sources and agent work.')+'</p>'+
        sets().map(x=>button('batch','<span>'+safe(x.name)+'<small>'+esc(x.goal)+'</small>'+owner(x)+'</span>'+I.next,'class="rw-todo" data-id="'+esc(x.id)+'"')).join('');
      }else if(r){
        h='<div class="rw-tagline"><span><bdi>'+esc(r.plot)+'</bdi> · '+plotName(r.plot)+'</span>'+owner(b)+'</div>'+
          '<h2 dir="auto">'+esc(caption(r))+'</h2>'+
          (!active(r)?'<p class="rw-old">'+esc(r.reason)+'</p>':'')+
          (native&&sourceTurn&&!sim?quote(r):'')+
          '<div class="rw-proofhead"><h3>'+t('שלושת הצירים','Evidence')+'</h3>'+button('key',t('מקרא','Key'))+'</div>'+
          proofs(r)+
          '<div class="rw-next"><b>'+ (r.ready?t('בדיקת שימור','Keep verified'):t('הבדיקה הבאה','Next check'))+'</b><p dir="auto">'+esc(r.next||r.reason)+'</p></div>'+
          '<h3>'+I.road+t('העבודה בשטח','Work on the ground')+' · '+r.tactics.length+'</h3>'+tactical(r.tactics)+
          (native&&sourceTurn&&!sim?'':'<h3>'+t('במילים של המשתמש','Original words')+'</h3>'+quote(r))+
          (r.via?'<h3>'+t('איך מגיעים','Way in')+'</h3><p dir="auto">'+esc(r.via)+'</p>':'')+
          '<details class="rw-more"><summary>'+t('היעד האסטרטגי','Strategic goal')+'</summary><p dir="auto">'+esc(b.goal)+'</p><p dir="auto">'+esc(b.note)+'</p></details>';
      }else h='<h2>'+t('אין התאמה','No matches')+'</h2>'+button('clear',t('ניקוי חיפוש','Clear search'));
      return '<aside class="rw-panel" aria-label="'+t('פירוט','Details')+'">'+back+'<div class="rw-info">'+h+'</div></aside>';
    }
    function stopTimer(){if(timer)clearInterval(timer);timer=null}
    function saveFocus(){
      const el=document.activeElement;
      if(!host.contains(el))return null;
      return {id:el.id,blockers:el.matches('.rw-blockers summary'),do:el.dataset.do,key:el.dataset.id,turn:el.dataset.turn,start:el.selectionStart,end:el.selectionEnd};
    }
    function render(reset=false){
      if(!model)return;
      const focus=saveFocus(),input=Q('#rw-new')?.value||'',top=reset?0:(Q('.rw-pan')?.scrollTop||0);
      const side=reset?0:(Q('.rw-info')?.scrollTop||0);
      const unfolded=reset?[]:[...host.querySelectorAll('details')].map(x=>x.open);
      selectDefault();
      host.dir=he?'rtl':'ltr';
      host.lang=he?'he':'en';
      host.classList.toggle('rw-mobile-panel',mobile);
      host.classList.toggle('rw-show-close',detail!=='item');
      if(native){
        host.classList.add('rw-show-close');
        host.innerHTML='<div class="rw-dock">'+
          button('dismiss',I.close,'aria-label="'+t('סגירה','Close')+'"')+
          '<b dir="auto">'+esc(district()?.name||'Rainbow Ways')+'</b>'+
          button('lang',t('EN','עב'))+button('coverage',I.list+'<bdi dir="ltr">'+model.coverage.reviewed+'/'+model.coverage.total+'</bdi>','class="rw-coverage"')+'</div>'+
          (sim?player():'')+
          '<div class="rw-body">'+details()+'</div>'+
          '<footer class="rw-dock">'+button('guide',I.guide+'<bdi>'+model.guide.open+' A · '+model.guide.uncertain+' Q</bdi>','class="rw-help"')+
          button('key',I.eye+t('מקרא','Key'))+button('demo',sim?t('לחזור לשיחה','Exit demo'):I.play+t('הדגמה','Demo'))+'</footer>';
        lens?.attach(he);
        if(Q('#rw-new'))Q('#rw-new').value=input;
        [...host.querySelectorAll('details')].forEach((e,i)=>{if(unfolded[i]!=null)e.open=unfolded[i]});
        Q('.rw-info').scrollTop=side;
        const prev=focus&&(focus.blockers?Q('.rw-blockers summary'):focus.id?.startsWith('rw-love-')?document.getElementById(focus.id):focus.id?Q('#rw-new'):[...host.querySelectorAll('[data-do]')].find(x=>x.dataset.do===focus.do&&x.dataset.id===focus.key&&x.dataset.turn===focus.turn));
        if(prev){prev.focus({preventScroll:true});if(focus.start!=null&&prev.setSelectionRange)prev.setSelectionRange(focus.start,focus.end)}
        else if(focus){
          const dest=(detail==='item'?Q('.rw-info h2'):null)||Q('.rw-dock button');
          if(dest){if(dest.tagName==='H2')dest.tabIndex=-1;dest.focus({preventScroll:true})}
        }
        config.refresh();
        return;
      }
      host.innerHTML=banner()+(sim?player():'')+controls()+
        '<div class="rw-body">'+mapHTML()+details()+'</div>'+rail()+
        '<div class="rw-sr" aria-live="polite" role="status"></div>';
      if(Q('#rw-new'))Q('#rw-new').value=input;
      Q('.rw-pan').scrollTop=top;
      [...host.querySelectorAll('details')].forEach((e,i)=>{if(unfolded[i]!=null)e.open=unfolded[i]});
      Q('.rw-info').scrollTop=side;
      const strip=Q('.rw-sections'),tab=strip.querySelector('[aria-pressed="true"]');
      if(tab){
        const a=strip.getBoundingClientRect(),b=tab.getBoundingClientRect();
        if(b.left<a.left||b.right>a.right)strip.scrollLeft+=(b.left+b.right-a.left-a.right)/2;
      }
      Q('.rw-sr').textContent=sim?now.title:Q('.rw-help b').textContent;
      if(focus){
        const el=focus.id?document.getElementById(focus.id):[...host.querySelectorAll('[data-do]')].find(x=>x.dataset.do===focus.do&&x.dataset.id===focus.key);
        if(el&&el.offsetWidth){
          el.focus({preventScroll:true});
          if(focus.start!=null)el.setSelectionRange(focus.start,focus.end);
        }
      }
      if(mobile&&matchMedia('(max-width:760px)').matches&&!Q('.rw-panel').contains(document.activeElement))Q('.rw-close-panel').focus({preventScroll:true});
      paintCrew();
      if(observed)resize.unobserve(observed);
      observed=Q('.rw-network');resize.observe(observed);
      trace();
    }
    function present(){
      return native?!host.hidden:demoOnly||host.open;
    }
    function updateSim(reset){
      now=sim.state();
      model=RainbowCore.project(now.events,{utf16:true,lang:he?'he':'en'});
      if(model.issues?.length)throw Error('Invalid simulation checkpoint');
      if(reset){
        plot='*';search='';detail='item';zoom='area';chosenAxis=-1;showPast=false;
        section=item='';
      }
      const lastItem=(now.index===2&&all().find(x=>x.id==='home'))||all().find(x=>x.id===model.guide.itemId)||(model.guide.ready&&all().find(x=>active(x)&&x.plot==='A'));
      const recent=model.batches.find(x=>x.id==='pending');
      if(recent||lastItem){
        const focus=recent?.items.at(-1)||lastItem;
        section=model.batches.find(b=>b.items.includes(focus)).id;
        item=focus.id;
      }
      if(now.index>=now.total-1)stopTimer();
      render(reset);
    }
    function forget(){return {section,item,plot,detail,zoom,search,mobile,chosenAxis,showPast,sourceTurn}}
    function recall(k){({section,item,plot,detail,zoom,search,mobile,chosenAxis,showPast,sourceTurn}=k)}
    function setDemo(on){
      demoPlot='*';closeLens();
      stopTimer();
      if(on){
        remember=forget();sourceTurn=null;sim=RainbowPlay.create();mobile=false;updateSim(true);
      }else{
        sim=now=null;model=projection;
        if(remember)recall(remember);
        render(true);
      }
    }
    function show(where){detail=where;mobile=true;chosenAxis=-1;render(true)}
    function find(id,turn){
      sourceTurn=Number(turn)||null;
      const b=model.batches.find(g=>g.items.some(x=>x.id===id));
      if(!b)return;
      section=b.id;item=id;search='';plot='*';zoom='area';showPast=!active(selected());
      show('item');Q('.rw-stop[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    function close(){
      if(demoOnly)return;
      closeLens();
      stopTimer();
      if(sim)setDemo(false);
      if(native){host.hidden=true;host.replaceChildren();sourceTurn=null}else if(host.open)host.close();
      mobile=false;config.onClose?.();
    }
    function run(action){
      if(action==='run'){
        if(timer){stopTimer();render();return}
        if(now.index===now.total-1)sim.reset();
        timer=setInterval(()=>{if(document.hidden)return;sim.next();updateSim(false)},3400);
        updateSim(false);return;
      }
      stopTimer();sim[action]();updateSim(true);
    }
    host.addEventListener('click',ev=>{
      const btn=ev.target.closest('button[data-do]');
      if(!btn||!host.contains(btn))return;
      const action=btn.dataset.do,id=btn.dataset.id;
      if(timer&&action!=='run')stopTimer();
      switch(action){
        case 'low':case 'dismiss':close();return;
        case 'vision':case 'overview':case 'out':zoom='all';detail='item';mobile=false;break;
        case 'batch':section=id;item='';showPast=false;/* falls through */
        case 'in':zoom='area';detail='item';mobile=false;chosenAxis=-1;break;
        case 'plot':plot=id;if(native){if(sim)demoPlot=id;else livePlot=id}showPast=false;detail=native?'index':'item';mobile=false;chosenAxis=-1;break;
        case 'clear':plot='*';if(sim)demoPlot='*';else livePlot='*';search='';break;
        case 'item':item=id;detail='item';mobile=true;chosenAxis=-1;render();Q('.rw-info').scrollTop=0;return;
        case 'axis':chosenAxis=chosenAxis===+id?-1:+id;render();return;
        case 'find':find(id,btn.dataset.turn);if(native)config.locate(id);return;
        case 'stop':
          if(!sim&&config.select){
            const path={id,section,item,detail,sourceTurn,chosenAxis,he,
              title:detail==='guide'?t('מדריך להמשך','Open checks'):caption(selected()),
              expanded:!!btn.closest('.rw-blockers')};
            close();config.select(id,path);
          }
          return;
        case 'detailClose':
          if(native){detail='item';render(true);return}
          mobile=false;detail='item';render();
          Q('.rw-stop[aria-pressed="true"]')?.focus({preventScroll:true});return;
        case 'love':
          if(!native||sim||host.hidden)return;
          if(lens){closeLens(true);return}
          lens=createLoveLens(host,()=>closeLens(true));
          btn.setAttribute('aria-expanded','true');lens.attach(he,true);
          return;
        case 'numbers':config.toggleNumbers();render();return;
        case 'key':case 'coverage':case 'guide':show(action);return;
        case 'demo':setDemo(!sim);return;
        case 'lang':
          languageChosen=true;he=!he;
          if(sim)updateSim(false);
          else if(session){count=0;last=-1;receive(session)}
          return;
        case 'next':case 'prev':case 'reset':case 'run':case 'work':run(action);return;
      }
      render(true);
    });
    host.addEventListener('submit',ev=>{
      ev.preventDefault();
      if(!sim)return;
      const value=Q('#rw-new').value.trim();if(!value)return;
      stopTimer();sim.say(value);Q('#rw-new').value='';updateSim(true);Q('#rw-new').focus();
    });
    host.addEventListener('input',ev=>{
      if(ev.target.id==='rw-new'&&timer){stopTimer();render();return}
      if(ev.target.id!=='rw-search')return;
      stopTimer();search=ev.target.value;detail=native?'index':'item';mobile=false;render(true);
    });
    host.addEventListener('cancel',ev=>{
      ev.preventDefault();if((mobile&&matchMedia('(max-width:760px)').matches)||detail!=='item'){mobile=false;detail='item';render();return}
      if(sim)setDemo(false);else close();
    });
    host.addEventListener('keydown',ev=>{
      ev.stopPropagation();
      if(native&&ev.key==='Escape'){ev.preventDefault();close();return}
      if(demoOnly&&ev.key==='Escape'){mobile=false;detail='item';render()}
    });
    let observed;
    const resize=new ResizeObserver(()=>{if(present())trace()});
    resize.observe(host);
    function open(stopId){
      if(demoOnly)return;
      if(!projection||host.open)return;
      if(!host.open)host.showModal();
      model=projection;mobile=false;
      if(stopId){
        const linked=all().filter(row=>active(row)&&row.tactics.some(t=>t.id===stopId));
        const match=linked.find(row=>row.id===item)||linked.find(row=>row.plot==='A')||linked[0];
        if(match){
          item=match.id;section=model.batches.find(b=>b.items.includes(match)).id;
          search='';plot='*';detail='item';zoom='area';chosenAxis=-1;showPast=false;
        }
      }
      render();
      Q('.rw-stop[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
      Q('.rw-stop[aria-pressed="true"]')?.focus({preventScroll:true});
    }
    let sessionOptions={};
    function receive(story,opts=sessionOptions){
      const reproject=opts!==sessionOptions;
      sessionOptions=opts;
      if(!story?.events||story.routes)return;
      const events=story.events;
      const changed=story.id!=null?story.id!==session?.id||count>events.length:story!==session||count>events.length;
      if(!changed&&!reproject&&session===story&&last===story.last&&count===events.length)return;
      if(changed){
        if(session&&present())close();
        session=story;count=0;last=-1;livePlot=demoPlot='*';section=item=search='';plot='*';detail='item';zoom='area';chosenAxis=-1;mobile=false;
      }
      const replace=story!==session||last!==story.last&&events.length===count;
      session=story;
      const update=changed||reproject||replace||events.slice(count).some(e=>['said','place','change','drop','layer','layer_move','rainbow','arrive','back','step','block','drive','wait','no','yes','upgrade'].includes(e.o?.op));
      count=events.length;last=story.last;
      if(!update)return;
      if(!languageChosen&&(changed||!projection?.coverage.turns)){
        const input=events.findLast(e=>e.by==='you'&&e.o?.op==='said'&&e.o.who==='you');
        if(input)he=/[\u0590-\u05ff]/.test(input.o.text);
      }
      projection=RainbowCore.project(events,{utf16:true,lang:he?'he':'en',...opts});
      config.onChange?.(projection);
      if(sim)return;
      model=projection;
      if(present())render();
    }
    if(demoOnly)setDemo(true);
    function inspect(kind,id){
      if(!native||!model)return;
      host.hidden=false;
      if(kind==='index'){
        const remembered=sim?demoPlot:livePlot;
        search='';showPast=false;
        plot=all().some(r=>active(r)&&r.plot===remembered)?remembered:'*';
      }
      if(kind==='demo')setDemo(!sim);
      else if(kind==='item')find(id);
      else show(kind);
      Q('.rw-dock button')?.focus({preventScroll:true});
    }
    function backTo(path){
      if(!native||!model||sim)return;
      const fromGuide=path.detail==='guide';
      const row=all().find(x=>x.id===path.item);
      if(!fromGuide&&(!row||!row.tactics.some(t=>t.id===path.id)))return;
      if(fromGuide)inspect('guide');
      else{
        host.hidden=false;find(row.id,path.sourceTurn);
        chosenAxis=path.chosenAxis;render(true);
      }
      const group=Q('.rw-blockers');
      if(path.expanded&&group)group.open=true;
      const stop=[...host.querySelectorAll('[data-do=stop]')].find(b=>b.dataset.id===path.id);
      const target=stop||Q('.rw-dock button');
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest',inline:'nearest'});
      return true;
    }
    return {open,close,receive,inspect,backTo,get current(){return model},
      accepts(row){return !present()||detail!=='index'||matches(row)},
      get filtering(){return present()&&detail==='index'&&(plot!=='*'||!!search)},
      get shown(){return present()},get observing(){return !!lens&&present()},
      get chosen(){return present()&&detail==='item'?item:null},get sample(){return !!sim},get snapshot(){return projection},destroy(){closeLens();stopTimer();resize.disconnect();host.remove()}};
  }
  window.RainbowWays=Object.freeze({create});
  if(window.RAINBOW_DEMO){create({demo:true,target:document.body});return}
  function mountLive(){
    const nav=document.querySelector('#wayz-nav');
    if(!nav||!window.RainbowCore||!window.RainbowPlay)return;
    const buttonEl=el('button','rainbow-enter');buttonEl.type='button';
    buttonEl.id='rainbow-open';buttonEl.setAttribute('aria-label','Rainbow Ways');
    buttonEl.innerHTML=rainbow+'<span>Rainbow</span><i hidden></i>';
    nav.insertBefore(buttonEl,nav.lastElementChild);
    const roads=window.RainbowRoads.create({create,buttonEl,rainbow});
    window.wayzRainbow=roads;
    roads.receive(app.story);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountLive,{once:true});
  else mountLive();
})();
