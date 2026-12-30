'use strict';
// Opening the inspector is a one-time request. Only saved pins subscribe.
function setupProjectHistory(){
  const desk=$('phaseDesk'),plural=(n,word)=>count(n)+' '+word+(n===1?'':'s');
  const box=(cls,...items)=>el('div',{className:cls},...items);
  const link=(title,href)=>el('a',{textContent:title,href,rel:'noopener noreferrer',target:'_blank'});
  const stamp=(time,clock=false)=>new Date(time*1000).toLocaleString('en-US',clock?
    {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric',year:'numeric'});
  const when=p=>stamp(p.fromTime)===stamp(p.toTime)?stamp(p.toTime):stamp(p.fromTime)+' – '+stamp(p.toTime);
  function trace(s,range){
    const now=new Date();
    const last=range.end?Date.parse(range.end):Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
    const start=range.start?Date.parse(range.start):last-89*86400000;
    const bins=Array(24).fill(0);
    for(const day of s.days||[]){
      const i=Math.floor((Date.parse(day)-start)*24/(last-start+86400000));
      if(i>=0&&i<24)bins[i]++;
    }
    const plot=box('evidence-trace');
    plot.title=(range.start?'Selected window':'Last 90 days')+' · '+plural(bins.reduce((a,b)=>a+b,0),'dated day');
    const max=Math.max(1,...bins);
    for(const n of bins){
      const bar=el('i');bar.style.height=(n?8+18*n/max:4)+'px';
      if(n)bar.className='signal';plot.append(bar);
    }
    return plot;
  }
  function list(result,onMap,range){
    const root=$('chronicle'),top=$('epochs').scrollTop;
    const message=onMap?'Select a pin to see its phases.':kind==='Ours'?
      'Select sources to define a project. Review nested work or use All to find other folders.':
      'Explore one project at a time. Open its phases to include it in Our projects.';
    const mode=button('Calendar view →',()=>{$('grain').value='auto';$('grain').onchange();},'border');
    root.replaceChildren(box('project-caption',paragraph(message),mode));
    if(!result.rows.length){
      root.append(box('epoch-empty',text(data.scan.scanning?'Finding projects…':'No matches in this view','h2'),
        paragraph(epochs.active()?'Try a wider window.':'Use All to search the complete inventory.'),
        button(epochs.active()?'All dates':'Browse all',()=>{if(epochs.active())epochs.clear();else{kind=group='';showTab('browse');}},'border')));
      return;
    }
    const deck=box('project-deck');
    root.append(deck);
    for(const s of result.rows){
      const b=button('',()=>open(s),'project-open');
      b.ariaLabel='Explore phases for '+s.name;
      b.title=s.path;
      const info=box('project-name',text(s.name,'b'),text(s.path,'small'));
      const attribution=text(s.ownership||s.badge,'span','project-reason');
      const last=box('project-date',text(epochs.fmt(s.stamp),'b'),text(epochs.basis()==='created'?'Created locally':'Latest signal','small'));
      b.append(glyph(s.kind),info,attribution,trace(s,range),last,text('Phases  ›','span','go'));
      deck.append(b);
    }
    if(result.total>result.rows.length){
      const more=button('Show more projects · '+count(result.total-result.rows.length)+' left',async()=>{
        if(!onMap)return refreshLibrary(true);
        const next=await api('catalog',{map:current.id,offset:result.rows.length,...epochs.params()});
        list({...result,rows:[...result.rows,...next.rows]},true,range);
      },'epoch-more border');
      root.append(more);
    }
    $('epochs').scrollTop=top;
  }
  let subject,range,record,serial=0,focus='',filterType='',agent='',limited=false,auto,query='',facet='';
  const incoming=new URLSearchParams(location.search);
  let requested=incoming.get('project');
  function resume(){
    if(!requested||!/^[0-9a-f]{24}$/.test(requested))return;
    if(desk.open){requested='';return;}
    const entry=data.cards[requested]||catalog.rows.find(s=>s.id===requested);
    if(!entry&&!data.scan.scanned)return;
    const id=requested;
    requested='';
    open(entry||{id},epochs.window(),incoming.get('phase')||'');
  }
  function address(p){
    const url=new URL(location.href);
    for(const k of ['start','end','days','unit'])url.searchParams.delete(k);
    if(limited)for(const k of ['start','end'])url.searchParams.set(k,range[k]);
    url.searchParams.set('project',subject.id);
    url.searchParams.set('phase',p.id);
    return url.href;
  }
  const brief=p=>[p.counts.Commit&&plural(p.counts.Commit,'commit'),
    p.counts.Waypoint&&plural(p.counts.Waypoint,'update'),p.counts.Decision&&plural(p.counts.Decision,'decision'),
    p.counts.Landmark&&plural(p.counts.Landmark,'landmark'),p.counts.Session&&plural(p.counts.Session,'session'),
    p.counts.Files&&plural(p.counts.Files,'file group'),p.counts.Output&&plural(p.counts.Output,'output')].filter(Boolean).join(' · ');
  function open(s,w=epochs.window(),target=''){
    subject=s;range=w;focus=target;filterType=agent=query=facet='';
    limited=!!range.start;
    desk.replaceChildren(box('epoch-empty',text('Reading project evidence…','h2'),button('Close',()=>desk.close(),'border')));
    if(!desk.open)desk.showModal();
    reload();
    clearInterval(auto);
    auto=setInterval(()=>{if(!document.hidden&&desk.open&&data.cards[s.id])reload(true);},20000);
  }
  desk.onclose=()=>{serial++;clearInterval(auto);};
  async function reload(quiet=false){
    const id=++serial;
    const map=current?.nodes.some(n=>n.source===subject.id)?current.id:'';
    try{
      const result=await api('phases',{source:subject.id,map,...(limited?range:{})});
      if(id!==serial||!desk.open)return;
      if(quiet&&JSON.stringify(record)===JSON.stringify(result))return;
      record=result;
      if(!subject.name)subject=result.source;
      if(!result.phases.some(p=>p.id===focus))focus=result.phases[0]?.id||'';
      paint(quiet);
    }catch(e){
      if(id!==serial||!desk.open)return;
      desk.replaceChildren(box('epoch-empty',text('Project unavailable','h2'),paragraph('Refresh the inventory, then try again.'),
        button('Back to Atlas',()=>desk.close(),'border')));
    }
  }
  async function mark(value){
    try{
      const result=await api('edit',{action:'ownership',rev:data.rev,source:subject.id,value},true);
      data.rev=result.rev;await reload();await refreshLibrary();
    }catch(e){desk.close();notice(e.message);}
  }
  function paint(quiet=false){
    const oldScroll=$('phaseBody')?.scrollTop||0,oldList=$('phaseList')?.scrollTop||0;
    const terms=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const ps=record.phases.filter(p=>{
      if(facet&&(facet.startsWith('by:')?!p.agents.includes(facet.slice(3)):!p.counts[facet]))return false;
      if(!terms.length)return true;
      const corpus=[p.title,p.source,p.origin,...p.agents,...p.topics,...p.items.flatMap(e=>[e.text,e.file,e.result,e.ref,e.day])].join(' ').toLocaleLowerCase();
      return terms.every(word=>corpus.includes(word));
    });
    if(!ps.some(p=>p.id===focus)){focus=ps[0]?.id||'';agent=filterType='';}
    const back=button('‹  Atlas',()=>desk.close(),'border');
    const title=box('phase-project',text(subject.name,'h2'),text(subject.path,'small'));
    const header=box('phase-header',back,title);
    if(record.members){
      header.append(button('Sources · '+record.members.length,()=>{desk.close();defineProject(record.source,record.members);},'border'));
    }else if(subject.kind!=='Drive'){
      const controls=select('Our projects','choice',[['auto','Automatic'],['include','Always include'],['hide','Hide from ours']],record.choice);
      controls.lastChild.ariaLabel='Our projects membership';
      controls.lastChild.onchange=e=>mark(e.target.value);
      header.append(controls);
    }
    const refresh=button('',()=>reload(),'border');refresh.title=refresh.ariaLabel='Refresh project history';refresh.append(icon('refresh'));
    header.append(refresh);
    const totals=record.totals;
    const stats=box('phase-totals',text(plural(record.phases.length,'phase'),'strong'),text(plural(record.agents.length,'agent')),
      text(plural(totals.Decision||0,'decision')),text(plural(totals.Landmark||0,'landmark')));
    if(totals.Commit)stats.append(text(plural(totals.Commit,'commit')));
    if(range.start)stats.append(button(limited?'Show full history':'Use date window',()=>{limited=!limited;focus=agent=filterType=facet=query='';reload();},'border'));
    const find=el('input',{id:'phaseQuery',type:'search',ariaLabel:'Search project history',placeholder:'Find work, agents or files',value:query});
    const applySearch=()=>{query=find.value;agent=filterType='';paint();};
    find.oninput=e=>{if(!e.isComposing)applySearch();};
    find.oncompositionend=applySearch;
    const matches=select('','matches',[['','All phases'],['Decision','With decisions'],['Landmark','With landmarks'],
      ...record.agents.map(a=>['by:'+a,a])],facet).lastChild;
    matches.ariaLabel='Filter project phases';
    matches.onchange=()=>{facet=matches.value;agent=filterType='';paint();};
    const search=box('phase-search',find,matches,text(count(ps.length)+(ps.length===1?' match':' matches'),'small'));
    const sections=box('phase-sections'),nav=box('phase-index'),body=box('phase-body');
    body.id='phaseBody';nav.id='phaseList';
    const choose=i=>{
      if(!ps[i])return;focus=ps[i].id;agent=filterType='';paint();
    };
    const picker=el('select',{ariaLabel:'Choose project phase',className:'phase-picker'});
    picker.onchange=()=>choose(Number(picker.value));
    ps.forEach((p,i)=>{
      const b=button('',()=>choose(i),'phase-stop'+(p.id===focus?' active':''));
      b.setAttribute('aria-pressed',String(p.id===focus));
      b.dataset.source=p.source;
      b.append(text([when(p),p.origin,p.source].filter(Boolean).join('  ·  '),'small'),text(p.title,'b'),text(brief(p),'small'));
      nav.append(b);
      picker.append(el('option',{textContent:stamp(p.toTime)+' · '+p.title,value:i,selected:p.id===focus}));
    });
    const intro=box('phase-meta',stats,text(limited?epochs.fmt(range.start)+' – '+epochs.fmt(range.end):'Full history','small'));
    if(!ps.length&&record.phases.length){
      body.append(box('epoch-empty',text('No phases match','h2'),button('Clear filters',()=>{facet=query='';paint();},'border')));
    }else if(!ps.length){
      body.append(box('epoch-empty',text('No recorded work in this window','h2'),
        paragraph(limited?'Use Show full history to look outside these dates.':'Link an existing Wayz drive or open a project with local commits or file evidence.')));
    }else{
      const i=ps.findIndex(p=>p.id===focus),p=ps[i];
      const previous=button('← Older',()=>choose(i+1)),next=button('Newer →',()=>choose(i-1));
      previous.disabled=i===ps.length-1;next.disabled=i===0;
      body.append(box('phase-nav',text([p.origin,p.source,when(p)].filter(Boolean).join('  ·  '),'strong'),previous,next),
        text(p.title,'h2'),paragraph(brief(p)+(p.counts.Tool?' · '+plural(p.counts.Tool,'tool call'):'')));
      const copy=button('Copy phase link',async()=>{
        try{await navigator.clipboard.writeText(address(p));copy.textContent='Link copied';}
        catch{copy.replaceWith(el('input',{value:address(p),readOnly:true,ariaLabel:'Phase link',onfocus:e=>e.target.select()}));}
      });
      const homes=(record.projects||[]).map((url,i)=>link('Project map'+(i?' '+(i+1):'')+' ↗',url));
      body.append(box('phase-links',...homes,...(p.review?[link('Open drive review ↗',p.review)]:[]),copy));
      if(p.topics.length>1&&p.source==='Wayz'){
        const more=p.topics.filter(t=>t!==p.title&&t!=='Untitled waypoint');
        if(more.length)body.append(el('details',{className:'phase-related'},text('Also in this phase · '+more.length,'summary'),
          ...more.map(t=>text(t,'div'))));
      }
      const actors=box('phase-actors',text('Agents','strong'));
      if(!p.agents.length)actors.append(text('No agent recorded','small'));
      for(const name of p.agents){
        const a=button(name,()=>{agent=agent===name?'':name;paint();},agent===name?'chosen':'');
        a.prepend(glyph('Agent'));actors.append(a);
      }
      body.append(actors);
      // Cross-reference evidence in the same calendar period. A matching
      // date alone cannot identify who made a commit or decided its scope.
      const days=new Set(p.items.map(e=>e.day));
      const nearby=record.phases.filter(q=>q.source!==p.source&&q.items.some(e=>days.has(e.day)));
      if(nearby.length){
        const related=el('details',{className:'phase-near'},text('Other work on these dates · '+nearby.length,'summary'),
          paragraph('These phases share a date. Their contributors and decisions are listed separately.'));
        for(const q of nearby){
          const go=button('',()=>{query=facet=agent=filterType='';focus=q.id;paint();});
          go.append(text(q.title,'b'),text([q.source,when(q),...q.agents.slice(0,3)].join(' · '),'small'));
          related.append(go);
        }
        body.append(related);
      }
      const choices=box('phase-filters');
      for(const [k,label] of [['','All evidence'],['Decision','Decisions'],['Landmark','Landmarks']]){
        const b=button(label+(k?' · '+(p.counts[k]||0):''),()=>{filterType=k;paint();},filterType===k?'chosen':'');
        choices.append(b);
      }
      body.append(choices);
      const evidence=box('phase-events');
      const events=p.items.filter(e=>(!filterType||e.kind===filterType)&&(!agent||e.actor===agent));
      for(const e of events){
        const entry=box('work-fact '+e.kind);
        const meta=[e.kind,stamp(e.t,true),e.actor,e.ref].filter(Boolean).join('   ·   ');
        entry.append(text(meta,'small'),text(e.text,'b'));
        if(e.result)entry.append(text(e.result,'div','phase-result'));
        if(e.kind==='Landmark'){
          entry.append(text(e.file,'small'));
          if(e.url)entry.append(link('Preview landmark ↗',e.url));
          else entry.append(text('Open the drive to preview this file.','small'));
        }
        evidence.append(entry);
      }
      if(!events.length)evidence.append(paragraph('No matching evidence was recorded in this phase.'));
      if(p.more)evidence.append(paragraph(count(p.more)+' additional entries. Narrow the date range for more detail.'));
      body.append(evidence);
    }
    const about=el('details',{className:'phase-about'},text('About this evidence','summary'),
      paragraph('Wayz groups work by request. Git phases use related commit subjects, release boundaries and pauses. File dates and session summaries appear separately.'));
    for(const n of record.notes)about.append(paragraph(n));
    body.append(about);
    sections.append(nav,body);
    const typing=document.activeElement?.id==='phaseQuery',cursor=$('phaseQuery')?.selectionStart;
    desk.replaceChildren(header,intro,...(record.phases.length?[search]:[]),...(ps.length?[picker]:[]),sections);
    if(typing&&find.isConnected){find.focus({preventScroll:true});find.setSelectionRange(cursor,cursor);}
    nav.scrollTop=oldList;
    const target=nav.querySelector('.active');
    if(target&&(target.offsetTop<nav.scrollTop||target.offsetTop+target.offsetHeight>nav.scrollTop+nav.clientHeight))
      target.scrollIntoView({block:'nearest'});
    if(quiet)body.scrollTop=oldScroll;
  }
  return {open,list,resume};
}
