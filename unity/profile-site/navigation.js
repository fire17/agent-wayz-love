/* Keep the camera and the map independent of the controls around them. */
'use strict';
window.wayzNav=(()=>{
  const {btn,text}=director,body=document.body;
  const home=btn('Agent Wayz Home',()=>wayzHome.open(),'','Agent Wayz');
  const logo=el('i',{className:'wayz-mark',ariaHidden:'true'});
  logo.innerHTML='<svg viewBox="0 0 32 32"><path d="M7 23C7 12 25 20 25 9"/><circle cx="7" cy="23" r="2.1"/><circle cx="25" cy="9" r="2.1"/></svg>';
  home.id='wayz-home';home.prepend(logo);
  const title=text('','strong');
  const route=btn('Route and requests',()=>panel('route'),'overview','Route');
  const agents=btn('Agents on this drive',()=>panel('agents'),'','Agents');
  const count=text('','b');
  agents.prepend(count);
  const name=el('button',{type:'button',title:'Route and requests',id:'wayz-title',onclick:()=>panel('route')},title);
  const header=el('nav',{id:'wayz-nav',ariaLabel:'Agent Wayz navigation',hidden:true},home,name,route,agents);
  body.append(header);
  const words=$('#words'),card=$('#card');
  const close=btn('Close drive panel',()=>panel(''),'close');
  const caption=text('Route','b'),sheet=el('div',{id:'wayz-sheet'},caption,close);
  words.prepend(sheet);
  const follow=btn('Follow this agent',()=>{
    const id=app.last.people.find(p=>p.name===app.who)?.place;
    if(id){shut();director.focus(id);}
  },'center','Follow');
  follow.id='wayz-follow';
  let opened='',story,signature='',lastCard='',lastPos;
  const enabled=()=>!!app.story?.board&&!app.story.routes;
  function panel(which){
    if(!enabled()&&which)return;
    opened=which===opened?'':which;
    if(opened){
      mapMotion.setFull(false,true);shut();MENU.open(false);
      $('#av-panel').hidden=true;
      if($('#time').dataset.size!=='small')$('#dt-more').click();
      caption.textContent=opened==='route'?'Route & requests':'Agents';
    }
    body.classList.toggle('av-unfold',!!opened);
    body.classList.toggle('nav-route',opened==='route');
    body.classList.toggle('nav-agents',opened==='agents');
    for(const [b,id] of [[route,'route'],[agents,'agents'],[name,'route']]){
      b.setAttribute('aria-expanded',String(id===opened));
      b.setAttribute('aria-controls','words');
    }
    if(!opened)director.resetIdle();
  }
  function inspecting(){
    return !!(opened||window.wayzHome?.active()||!card.hidden||!$('#index').hidden||!$('#paces').hidden||
      !$('#menu').hidden||!$('#av-panel').hidden||$('#time').dataset.size!=='small'||!$('#dt-detail').hidden);
  }
  function view(S){
    const y=S.h<440?60:108;
    return {x:12,y,w:Math.max(140,S.w-24),h:Math.max(110,S.h-y-82)};
  }
  function position(S){
    if(card.hidden){lastCard='';return;}
    if(opened)panel('');
    const key=[app.pick,app.guide,app.who,S.w,S.h].join('/');
    if(app.who&&!card.contains(follow)&&S.people.some(q=>q.name===app.who&&q.place))card.querySelector('.who')?.after(follow);
    if(key===lastCard&&lastPos?.height===card.offsetHeight)return;
    lastCard=key;
    const point=app.pick?S.at(app.pick):app.flyers.get(app.who);
    let [x,y]=point?S.cam.screen(point.x,point.y,S.view):[S.w*.5,S.h*.47];
    const w=card.offsetWidth,h=card.offsetHeight;
    const ceiling=S.h<490?58:112, floor=S.h-76;
    const right=x+36+w<S.w-8,left=x-36-w>8;
    const xx=right?x+36:left?x-w-36:x-w/2;
    const yy=right||left?y-h*.4:y+h+35<floor?y+30:y-h-32;
    card.style.left=Math.round(clamp(xx,8,Math.max(8,S.w-w-8)))+'px';
    card.style.top=Math.round(clamp(yy,ceiling,Math.max(ceiling,floor-h)))+'px';
    lastPos={height:h};
  }
  function driving(s,t,people){
    if(s.ended||app.streamOffline||app.tracking==='Paused')return [];
    return people.filter(p=>{
      const last=s.latest(p.place,t);
      return !['gone','waits','sleeps','needs','done','jams'].includes(p.is)&&
        ['drive','step'].includes(last?.op)&&(p.fresh||t-Math.max(p.at||0,last.t)<180);
    });
  }
  function label(s,g){
    let title=g.title||'';
    if(!title||/^conversation(\s|·|$)|^own-[a-f0-9]+/i.test(title)){
      title=g.goal||s.messages[0]?.text?.split('\n')[0]||'Current drive';
    }
    return title.slice(0,110);
  }
  const readOnly=()=>able('atlas')&&!able('shown')&&!able('decide');
  function paint(S){
    const on=enabled();
    if(story!==S.story){
      story=S.story;signature='';panel('');header.hidden=!on;
      body.classList.toggle('wayz-nav',on);
      if(!on)wayzHome.close();
    }
    if(!on)return;
    body.classList.toggle('wayz-readonly',readOnly());
    if(app.fresh&&!opened&&!wayzHome.active())panel('route');
    const next=[app.board,app.pinned,S.story.last,Math.floor(S.t),app.streamOffline,app.tracking].join('/');
    if(next!==signature){
      signature=next;
      const live=app.pinned?driving(story,S.t,S.people):[];
      const n=live.length;
      title.textContent=label(story,S.g).replace(/^Agent Wayz · /i,"");name.title=title.textContent+' · Route and requests';
      count.textContent=n||S.people.length||'0';count.classList.toggle('active',!!n);
      agents.lastChild.textContent=n?'driving':'Agents';
      agents.title=n?live.map(p=>p.name).join(', ')+' driving':'Agents on this drive';
      const pending=$('#asks').hidden?0:$('#asks').querySelectorAll('.ask').length;
      route.lastChild.textContent='Route'+(pending?' · '+pending:'');
      route.classList.toggle('attention',!!pending);
    }
    position(S);
    wayzHome.tick(S);
  }
  document.addEventListener('pointerdown',e=>{
    if(!enabled()||wayzHome.active()||e.target.closest('dialog'))return;
    if(opened&&!words.contains(e.target)&&!header.contains(e.target))panel('');
    if(!card.hidden&&!card.contains(e.target)&&!words.contains(e.target)&&!e.target.closest('#map'))shut();
  },true);
  // Scroll and keyboard gestures over the map belong to the map, not the timeline.
  addEventListener('keydown',e=>{
    const blocked=!enabled()||wayzHome.active()||$('dialog[open]');
    const action=LoveDrive.interaction.navigate(2,e,(blocked?1:0)|(opened?32:0)|(card.hidden?0:64));
    if(action===1){panel('');route.focus()}
    else if(action===2)shut();
    else return;
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  return {paint,panel,view,inspecting,driving,label,enabled,logo,readOnly};
})();
