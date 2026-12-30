'use strict';

// Calendar arithmetic uses UTC only to count whole civil days. "Today" follows
// the dashboard's local calendar, including weekends with a clock change.
function setupEpochs(){
  const MS=86400000, iso=d=>d.toISOString().slice(0,10);
  const parse=s=>new Date(s+'T00:00:00Z'), shift=(s,n)=>iso(new Date(+parse(s)+n*MS));
  const today=()=>{const t=new Date();return iso(new Date(Date.UTC(t.getFullYear(),t.getMonth(),t.getDate())));};
  const fmt=(s,opts={year:'numeric',month:'short',day:'numeric'})=>s?parse(s).toLocaleDateString('en-US',{...opts,timeZone:'UTC'}):'Date unknown';
  function label(start,end,short=false){
    if(!start)return 'All dates';
    if(start===end)return fmt(start);
    const same=start.slice(0,4)===end.slice(0,4);
    const a=fmt(start,{month:'short',day:'numeric',year:same?undefined:'numeric'});
    const b=fmt(end,{month:start.slice(0,7)===end.slice(0,7)?undefined:'short',day:'numeric',year:short&&same?undefined:'numeric'});
    if(start.slice(0,7)===end.slice(0,7))return a+'–'+Number(end.slice(-2))+(short?'':', '+end.slice(0,4));
    return a+' – '+b;
  }
  function dates(cfg){
    if(cfg.start)return {start:cfg.start,end:cfg.end};
    if(!cfg.n)return {};
    const end=today();
    if(['months','years'].includes(cfg.unit)){
      const d=parse(end),original=d.getUTCDate();
      d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-cfg.n*(cfg.unit==='months'?1:12));
      const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
      d.setUTCDate(Math.min(last,original));
      return {start:shift(iso(d),1),end};
    }
    return {start:shift(end,1-cfg.n*(cfg.unit==='weeks'?7:1)),end};
  }
  const types=['Project','Product','Drive'],defaults={basis:'created',grain:'auto'};
  const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))||fallback;}catch{return fallback;}};
  let saved=read('wayz-periods',[]),cfg=defaults,view=false,scope='',windowDates={},prior=[],selected=null;
  let request=0,version=0,expanded=new Set(),closed=new Set(),firstOpen=true,shown=36;
  let lastDay=today(),chartData=null,staleAt=0;
  const storeKey=()=> 'wayz-time-'+scope;
  const mapScope=()=>!!current&&tab==='tree';
  const periodQueries=new Map();
  const active=()=>!!windowDates.start;
  const category=(id,on)=>{const b=$(id);b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));};
  const grain=()=>cfg.grain||'auto';
  const opt=()=>({basis:cfg.basis,...windowDates});
  const params=()=>({...opt(),order:$('dateOrder').value,epochs:view?grain():''});
  const context=()=>mapScope()?{map:current.id}:{q:filter,kind,group};
  const pinMatches=s=>!active()||(cfg.basis==='activity'?s.dates||[]:[s.created]).some(day=>day>=windowDates.start&&day<=windowDates.end);
  function prepare(){
    if(!current||!active()){selected=null;return;}
    selected=new Set();
    for(const n of current.nodes)if(n.source&&pinMatches(source(n))){
      for(let p=n;p&&!selected.has(p.id);p=byId(p.parent))selected.add(p.id);
    }
  }
  const show=n=>!selected||selected.has(n.id);
  const matches=n=>!selected||pinMatches(source(n));
  function resetList(){
    expanded.clear();closed.clear();periodQueries.clear();firstOpen=true;shown=36;
    $('epochs').scrollTop=0;
    version++;
  }
  function display(){
    category('created',cfg.basis==='created');category('activity',cfg.basis==='activity');
    category('timeView',view);category('mapView',!view);
    $('stage').hidden=view;$('epochs').hidden=!view;
    $('epochMenu').hidden=!$('left').hidden;
    $('grain').value=grain();
    let preset=false;
    for(const b of $('windows').querySelectorAll('[data-days]')){
      const on=!cfg.start&&(!cfg.unit||cfg.unit==='days')&&Number(b.dataset.days)===(cfg.n||0);
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));preset||=on;
    }
    category('custom',!preset);
    $('custom').textContent=!preset&&cfg.n?cfg.n+' '+cfg.unit:'Custom';
    $('earlier').disabled=!active();
    $('later').disabled=!active()||windowDates.end>=today();
    $('range').textContent=active()?label(windowDates.start,windowDates.end,mobile()):'All dates';
    $('saved').textContent=saved.length?'★':'☆';
    link();
    localStorage.setItem(storeKey(),JSON.stringify({cfg,view}));
  }
  function link(){
    const u=new URL(location.href);
    u.search='';u.hash=current?.id||'discover';
    if(view)u.searchParams.set('view','epochs');
    if(!current)u.searchParams.set('kind',kind||'All');
    if(cfg.basis==='activity')u.searchParams.set('basis','activity');
    if(cfg.n){u.searchParams.set('days',cfg.n);if(cfg.unit!=='days')u.searchParams.set('unit',cfg.unit);}
    if(cfg.start){u.searchParams.set('start',cfg.start);u.searchParams.set('end',cfg.end);}
    if(grain()!=='auto')u.searchParams.set('grain',grain());
    if(u.href!==location.href)history.replaceState(null,'',u);
  }
  function enter(initial){
    scope=current?.id||'discover';
    const remembered=read(storeKey(),{});
    cfg=remembered.cfg||defaults;view=!!remembered.view;
    const url=new URLSearchParams(location.search);
    if(initial&&!current&&!url.size){
      kind='Ours';view=true;cfg={basis:'activity',grain:'project'};
    }
    if(initial&&url.size){
      cfg={basis:url.get('basis')==='activity'?'activity':'created',grain:'auto'};
      view=url.get('view')==='epochs';
      if(!current&&!url.has('kind'))kind='Ours';
      if(!current&&kinds.some(([k])=>k===url.get('kind')))kind=url.get('kind');
      if([...$('grain').options].some(o=>o.value===url.get('grain')))cfg.grain=url.get('grain');
      const n=Number(url.get('days')),unit=url.get('unit')||'days',start=url.get('start'),end=url.get('end');
      if(valid(n,unit))Object.assign(cfg,{n,unit});
      if(validDates(start,end))cfg={basis:cfg.basis,grain:cfg.grain,start,end};
    }
    request++;prior=[];windowDates=dates(cfg);resetList();display();
  }
  function refresh(){
    request++;closeDetails();display();prepare();
    if(tab==='browse')refreshLibrary();
    else if(view)mapTimeline();
    draw(true);
  }
  function apply(options,remember=true){
    if(remember){prior.push(cfg);if(prior.length>20)prior.shift();}
    cfg={basis:cfg.basis,grain:grain(),...options};
    windowDates=dates(cfg);resetList();refresh();
  }
  function changeView(value){
    if(value===view)return;
    view=value;resetList();refresh();
    requestAnimationFrame(()=>{if(!view)fit();});
  }
  function pagePeriod(direction){
    const {start,end}=windowDates;
    if(!start)return;
    const n=1+(parse(end)-parse(start))/MS;
    let b=shift(end,direction*n);
    if(b>today())b=today();
    const last=prior.at(-1);
    if(direction>0&&last&&dates(last).start===shift(b,1-n))return apply(prior.pop(),false);
    apply({start:shift(b,1-n),end:b});
  }
  function valid(n,unit){
    return Number.isInteger(n)&&n>0&&n<=({days:36500,weeks:5200,months:1200,years:100}[unit]||0);
  }
  function validDates(a,b){
    return [a,b].every(s=>/^\d{4}-\d\d-\d\d$/.test(s)&&s>='1000-01-01'&&s<='9998-12-31'&&Number.isFinite(+parse(s))&&iso(parse(s))===s)&&a<=b;
  }
  function custom(){
    const choice=select('Window','mode',[['rolling','Rolling · through today'],['fixed','Specific dates']],cfg.start?'fixed':'rolling');
    const number=el('input',{type:'number',name:'n',step:1,min:1,value:cfg.n||14});
    const unit=select('Unit','unit',['days','weeks','months','years'].map(k=>[k,k]),cfg.unit||'days');
    const rolling=el('div',{className:'period-inputs'},el('label',{},'Last',number),unit);
    const fields=(name,txt,value)=>el('label',{},txt,el('input',{type:'date',name,value,min:'1000-01-01',max:'9998-12-31'}));
    const fixed=el('div',{className:'period-inputs'},fields('start','From',windowDates.start||shift(today(),-13)),fields('end','Through',windowDates.end||today()));
    const sample=paragraph('');
    const name=el('label',{id:'windowLabel'},'Save as a favorite (optional)',el('input',{name:'favorite',maxLength:48,placeholder:'For example, Last sprint'}));
    function update(){
      const isFixed=choice.lastChild.value==='fixed';
      fixed.hidden=!isFixed;rolling.hidden=isFixed;
      for(const n of [fixed,rolling])for(const f of n.querySelectorAll('input,select'))f.disabled=n.hidden;
      const n=Number(number.value),u=unit.lastChild.value;
      if(isFixed)sample.textContent='Both dates are included. This window stays fixed.';
      else if(valid(n,u)){
        const w=dates({n,unit:u});sample.textContent=label(w.start,w.end)+' · Moves each day at local midnight.';
      }else sample.textContent='Choose a whole number up to 100 years.';
    }
    choice.onchange=number.oninput=unit.onchange=update;update();
    form('Choose a time window',[choice,rolling,fixed,sample,name],'Apply window',v=>{
      const fixed=v.mode==='fixed',n=Number(v.n);
      if(fixed?!validDates(v.start,v.end):!valid(n,v.unit))throw Error('Check the dates or enter a positive duration up to 100 years.');
      const conf={basis:cfg.basis,grain:grain(),...fixed?{start:v.start,end:v.end}:{n,unit:v.unit}};
      const title=v.favorite.trim();
      if(title){
        if(saved.some(s=>s.title.toLowerCase()===title.toLowerCase()))throw Error('Choose another favorite name.');
        saved.push({title,cfg:conf});localStorage.setItem('wayz-periods',JSON.stringify(saved));
      }
      apply(conf);
    });
  }
  $('saved').onclick=()=>{
    if(!saved.length)return custom();
    const node=el('div',{id:'savedFilters'});
    const render=()=>node.replaceChildren(...saved.map(item=>{
      const w=dates(item.cfg);
      const open=button(item.title,()=>{dialog.close();apply(item.cfg);},'border');
      const remove=button('Remove',()=>{saved=saved.filter(s=>s!==item);localStorage.setItem('wayz-periods',JSON.stringify(saved));render();display();},'danger');
      return el('div',{},row(open,remove),paragraph((item.cfg.basis==='activity'?'Activity':'Created')+' · '+label(w.start,w.end)+(item.cfg.n?' · Rolling':'')));
    }));
    render();form('Favorite time windows',[node],'Save another window',()=>setTimeout(custom,0));
  };
  $('dateInfo').onclick=()=>form('How dates work',[
    paragraph('Created uses the birth date of the local folder, app bundle or Wayz log. Copying or cloning can change it. Missing dates stay in Date unknown under All time.'),
    paragraph('Activity combines folder or log dates with local commit days, linked drive dates and existing indexed session updates where available. Tracked projects add current file dates and observed changes. Snapshots can miss edits between checks.'),
    paragraph('Tracked drives use recorded event dates. Each source counts once in each period where it has evidence. A date filter changes what you see and leaves tracking untouched.'),
    paragraph('Rolling windows include today. Weeks begin on Monday. Use Rescan to find new local items immediately.')],'Got it',()=>{});
  $('mapView').onclick=()=>changeView(false);$('timeView').onclick=()=>changeView(true);
  $('epochMenu').onclick=()=>sidebar(true);
  $('created').onclick=()=>apply({...cfg,basis:'created'});
  $('activity').onclick=()=>apply({...cfg,basis:'activity'});
  for(const b of $('windows').querySelectorAll('[data-days]'))b.onclick=()=>apply({n:Number(b.dataset.days),unit:'days'});
  $('range').onclick=$('custom').onclick=custom;
  $('earlier').onclick=()=>pagePeriod(-1);$('later').onclick=()=>pagePeriod(1);
  $('grain').onchange=()=>apply({...cfg,grain:$('grain').value});
  $('dateOrder').onchange=()=>refreshLibrary();
  addEventListener('resize',()=>{$('range').textContent=label(windowDates.start,windowDates.end,mobile());});

  function swatch(type,caption){
    const mark=el('i');mark.style.setProperty('--tone',colors[type]);return el('span',{},mark,caption);
  }
  function breakdown(b){
    return types.filter(k=>b[k]).map(k=>count(b[k])+' '+k.toLowerCase()+(b[k]===1?'':'s')).join(' · ');
  }
  function metrics(m){
    const names={events:'event',arrivals:'arrival',calls:'tool call',landmarks:'landmark',files:'file timestamp',sessions:'session update',observed:'observed day',committed:'commit day',linked:'linked drive day',indexed:'indexed session day'};
    const values=Object.entries(names).filter(([k])=>m[k]).map(([k,label])=>count(m[k])+' '+label+(m[k]===1?'':'s'));
    return values.join(' · ')||(m.log?'Log modified':m.folder?'Folder modified':'');
  }
  function rangeOf(b){return b.start===b.end?fmt(b.start):label(b.start,b.end);}
  function periodLabel(b,unit){
    if(!b.key)return 'Date unknown';
    if(unit==='year')return b.key.slice(0,4);
    if(unit==='month')return fmt(b.key,{year:'numeric',month:'long'});
    if(unit==='quarter')return 'Q'+Math.ceil(Number(b.key.slice(5,7))/3)+' '+b.key.slice(0,4);
    if(unit==='day')return fmt(b.start,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
    return rangeOf(b);
  }
  function narrow(a,b=a){
    apply({start:a.start,end:b.end,grain:'auto'});
  }
  function graph(t){
    const chart=$('chart'),list=t.bars;
    chart.replaceChildren();
    const head=el('div',{className:'chart-head'},text(cfg.basis==='activity'?'Sources with activity':'Created locally','strong'),
      el('div',{className:'swatches'},...types.map(k=>swatch(k,k+'s'))));
    const tip=text('','span'),foot=el('div',{className:'epoch-foot'},tip);
    if(prior.length)foot.append(button('↶ Back',()=>apply(prior.pop(),false)));
    else if(active())foot.append(button('All time',()=>apply({})));
    const hint=cfg.basis==='created'?'Local creation dates can change after a copy or clone.':mapScope()?'A pin can appear in every period with evidence of work.':'Includes local commit days, linked work and folder dates. Open a project to inspect its evidence.';
    tip.textContent=hint;
    chart.append(head);
    if(!list.length){chart.append(foot);return;}
    const bars=el('div',{className:'bars'}),labels=el('div',{className:'markers'});
    const peak=Math.max(1,...list.map(b=>b.total));
    let anchor=-1,cursor=-1;
    const brush=i=>{
      cursor=i;const a=Math.min(anchor,i),b=Math.max(anchor,i);
      Array.from(bars.children).forEach((n,j)=>n.classList.toggle('brushed',j>=a&&j<=b));
      tip.textContent=label(list[a].start,list[b].end)+' · Release to inspect';
    };
    list.forEach((b,i)=>{
      const title=rangeOf(b)+' · '+(breakdown(b)||'No matches');
      const n=button('',e=>{if(!e.detail)narrow(b);});
      n.ariaLabel=n.title=title;
      n.onfocus=n.onmouseenter=()=>{if(anchor<0)tip.textContent=title;};
      n.onblur=n.onmouseleave=()=>{if(anchor<0)tip.textContent=hint;};
      const bar=el('span',{className:'bar'});
      bar.style.height=b.total?Math.max(4,b.total/peak*77)+'%':'2px';
      if(!b.total)bar.style.background='#dce6f3';
      for(const k of types)if(b[k]){
        const part=el('i');part.style.flex=b[k];part.style.setProperty('--tone',colors[k]);bar.append(part);
      }
      if(b.total&&list.length<=18)n.append(text(count(b.total),'small'));
      n.append(bar);bars.append(n);
      n.onpointerdown=e=>{
        if(e.button!==0)return;
        anchor=i;bars.setPointerCapture(e.pointerId);brush(i);
      };
    });
    bars.onpointermove=e=>{
      if(anchor<0)return;
      const r=bars.getBoundingClientRect();
      const i=Math.min(list.length-1,Math.max(0,Math.floor((e.clientX-r.left)/r.width*list.length)));
      if(i!==cursor)brush(i);
    };
    bars.onpointerup=()=>{
      if(anchor<0)return;
      const a=list[Math.min(anchor,cursor)],b=list[Math.max(anchor,cursor)];
      anchor=-1;narrow(a,b);
    };
    bars.onpointercancel=()=>{anchor=-1;for(const n of bars.children)n.classList.remove('brushed');tip.textContent=hint;};
    labels.append(text(fmt(t.start)));
    if(list.length>5)labels.append(text('Click or drag across the bars to zoom','span','drag-hint'));
    if(t.end!==t.start)labels.append(text(fmt(t.end)));
    chart.append(bars,labels,foot);
  }
  function syncChecks(){
    for(const input of $('chronicle').querySelectorAll('input[data-id]'))if(!input.disabled)input.checked=basket.has(input.dataset.id);
    for(const input of $('inventory').querySelectorAll('input[data-id]'))if(!input.disabled){
      input.checked=basket.has(input.dataset.id);input.closest('label').classList.toggle('checked',input.checked);
    }
  }
  function tile(s,b){
    const pin=current?.nodes.find(n=>n.source===s.id);
    const card=el(pin?'button':'label',{className:'epoch-card',title:s.path});
    const description=cfg.basis==='activity'?metrics(s.metrics):s.badge+' · '+s.path;
    const tag=fmt(s.stamp)+(s.activeDays>1?' · '+s.activeDays+' days':'');
    card.append(glyph(s.kind),el('span',{},text(s.name,'b'),text(description||s.path,'small'),text(tag,'small','when')));
    card.title=[s.path,description,tag].join('\n');
    if(pin){
      card.append(text('↗'));
      card.onclick=()=>{changeView(false);showTab('tree');details(pin);};
    }else{
      const input=el('input',{type:'checkbox',checked:basket.has(s.id),ariaLabel:s.name});
      input.dataset.id=s.id;
      input.onchange=()=>{
        if(input.checked)basket.set(s.id,s);else basket.delete(s.id);
        tray();if(mobile()&&input.checked)notice(count(basket.size)+' selected · Open the sidebar to add to a map');
      };
      card.append(input);
    }
    const explore=button('Explore phases →',()=>projectHistory.open(s,b.key?{start:b.start,end:b.end}:{}),'tile-explore');
    return el('div',{className:'epoch-item'},card,explore);
  }
  function section(b,unit,generation,first){
    const id=b.key||'unknown',title=periodLabel(b,unit);
    const shell=el('div',{className:'epoch-block'}),content=el('div',{hidden:true});
    const link=button('',()=>toggle(content.hidden),'epoch-link'),arrow=text('›');
    link.append(arrow,text(title,'strong'),text(count(b.total),'small'));
    if(b.examples?.length)link.append(text(b.examples.join('  ·  ')+(b.total>b.examples.length?'  …':''),'span','examples'));
    const head=el('div',{className:'epoch-unit'},link,el('div',{className:'epoch-kinds'},...types.filter(k=>b[k]).map(k=>swatch(k,count(b[k])))));
    head.title=b.key?rangeOf(b)+' · '+breakdown(b):'No reliable date available';
    if(b.key&&(b.start!==windowDates.start||b.end!==windowDates.end))head.append(button('Focus ↗',()=>narrow(b)));
    shell.append(head,content);
    const cards=el('div',{className:'epoch-cards'}),more=button('Show more',()=>load(),'epoch-more border');
    const find=el('input',{type:'search',ariaLabel:'Search '+title,placeholder:'Search all '+count(b.total)+' in '+title,value:periodQueries.get(id)||''});
    find.dataset.period=id;
    const tally=text('','small');
    tally.setAttribute('aria-live','polite');
    const toolbar=el('div',{className:'period-search'},find,tally);
    toolbar.hidden=b.total<=9&&!find.value;
    content.append(toolbar);
    if(b.metrics&&Object.keys(b.metrics).length&&metrics(b.metrics))content.append(text(metrics(b.metrics),'div','epoch-notes'));
    content.append(cards,more);
    let loading=false,inserted=0,request=0,timer;
    find.oninput=()=>{
      periodQueries.set(id,find.value);
      ++request;loading=false;inserted=0;
      clearTimeout(timer);cards.replaceChildren();more.hidden=true;
      tally.textContent='Searching…';timer=setTimeout(load,140);
    };
    async function load(){
      if(loading||generation!==version)return;
      const token=++request,base=context();
      loading=true;more.disabled=true;more.textContent='Loading…';
      try{
        const q={...base,q:[base.q,find.value.trim()].filter(Boolean).join(' '),basis:cfg.basis,order:$('dateOrder').value,limit:9,offset:inserted,...(b.key?{start:b.start,end:b.end}:{unknown:1})};
        const result=await api('catalog',q);
        if(version!==generation||token!==request)return;
        cards.append(...result.rows.map(s=>tile(s,b)));inserted+=result.rows.length;
        tally.textContent=result.total?count(inserted)+' of '+count(result.total)+' shown':'No matches';
        more.hidden=inserted>=result.total||!result.rows.length;
        more.textContent='Show more · '+count(result.total-inserted)+' left';
      }catch(e){if(token===request){more.hidden=false;more.textContent='Retry';notice(e.message);}}
      finally{if(token===request){loading=false;more.disabled=false;}}
    }
    function toggle(on){
      content.hidden=!on;link.setAttribute('aria-expanded',String(on));arrow.textContent=on?'⌄':'›';
      shell.classList.toggle('expanded',on);
      if(on){expanded.add(id);closed.delete(id);if(!inserted)load();}
      else{expanded.delete(id);closed.add(id);}
    }
    if(expanded.has(id)||(firstOpen&&first&&!closed.has(id)))toggle(true);
    else link.setAttribute('aria-expanded','false');
    return shell;
  }
  function render(result){
    if(!view||!result.timeline)return;
    const t=result.timeline;chartData=result;
    const title=mapScope()?current.name:group||(kind==='Ours'?'Our projects':'Local inventory');
    $('epochTitle').textContent=title;
    const unit=mapScope()?'pin':kind==='Ours'?'project':'source';
    $('epochSummary').textContent=count(result.total)+' '+unit+(result.total===1?'':'s')+' · '+(t.start?rangeOf(t):'No dates')+(data.scan.scanning&&!mapScope()?' · Scanning…':'');
    if(t.previous){
      const delta=result.total-t.previous.total;
      const compare=button(delta===0?'Same as previous period':count(Math.abs(delta))+(delta>0?' more':' fewer')+' than previous period',()=>pagePeriod(-1),'compare');
      compare.title='View '+rangeOf(t.previous)+' · '+count(t.previous.total)+' sources';
      $('epochSummary').append(compare);
    }
    $('chart').hidden=grain()==='project';
    if(grain()==='project'){
      ++version;projectHistory.list(result,mapScope(),windowDates);return;
    }
    graph(t);
    const generation=++version,box=$('chronicle'),top=$('epochs').scrollTop;
    const activeSearch=document.activeElement,period=activeSearch?.dataset.period;
    const periods=[...t.periods];if($('dateOrder').value==='old')periods.reverse();
    if(t.unknown)periods.push({total:t.unknown});
    box.replaceChildren();
    if(!periods.length){
      box.append(el('div',{className:'epoch-empty'},text(data.scan.scanning&&!mapScope()?'Finding local projects…':'No matches in this view','h2'),
        paragraph(active()?'Widen the time window or switch the date type.':'Try another location, search or source type.'),
        button(active()?'Show all dates':'Discover',()=>active()?apply({}):showTab('browse'),'primary')));
      return;
    }
    const strip=el('div',{className:'epoch-title'},text(count(t.periods.length)+' '+t.unit+(t.periods.length===1?'':'s')+(cfg.basis==='activity'?' with activity':' with new items'),'b'));
    strip.append(button('Collapse all',()=>{expanded.clear();firstOpen=false;render(chartData);}));
    box.append(strip);
    periods.slice(0,shown).forEach((b,i)=>box.append(section(b,t.unit,generation,i===0)));
    if(periods.length>shown)box.append(button('Show more periods · '+count(periods.length-shown)+' left',()=>{shown+=36;render(chartData);},'epoch-more border'));
    if(period){
      const field=box.querySelector('input[data-period="'+CSS.escape(period)+'"]');
      field?.focus({preventScroll:true});
      field?.setSelectionRange(activeSearch.selectionStart,activeSearch.selectionEnd);
    }
    $('epochs').scrollTop=top;
  }
  async function mapTimeline(){
    if(!view||!mapScope())return;
    const serial=++request;
    try{
      const result=await api('catalog',{...params(),...context()});
      if(serial===request&&mapScope())render(result);
    }catch(e){notice(e.message);}
  }
  function tick(before,next){
    if(today()!==lastDay){
      lastDay=today();windowDates=dates(cfg);refresh();
    }
    const restarted=before.token?.split('-')[0]!==next.token?.split('-')[0];
    if(restarted&&tab==='browse'&&!next.scan.scanned&&!next.scan.scanning)scan().catch(e=>notice(e.message));
    if(before.serial!==next.serial||restarted){
      if(tab==='browse')dirtyCatalog=true;
      else if(view)mapTimeline();
    }
    // Only refresh the inventory while the person is using a time view.
    if(tab==='browse'&&(view||active())&&next.scan.scanned&&!next.scan.scanning&&
       Date.now()-next.scan.at*1000>900000&&Date.now()>staleAt){
      staleAt=Date.now()+900000;scan().catch(e=>notice(e.message));
    }
  }
  return {enter,link,params,prepare,matches,show,active,fmt,resetList,syncChecks,tick,window:()=>windowDates,
          mapTimeline,render,clear:()=>apply({}),on:()=>view,
          basis:()=>cfg.basis,backToMap:()=>changeView(false)};
}
