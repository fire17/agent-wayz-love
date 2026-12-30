/* One calm place for all the other views of the map. Each view lives in its own file and knows how to open and close itself; here is only the way to it.
   A view that is not loaded is not offered. Loaded last. */
'use strict';

const MENU = (() => {
  const path = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`, map = () => app.example === 'live' ? app.board : '', knobOf = id => document.querySelector(id);
  const amount = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));
  /* what: one line that says what one finds there; tells: one word about now, if there is one */
  const VIEWS = [
    { id: 'atlas', name: 'Atlas', what: 'Group projects, products and agents on your own maps', icon: 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15', there: () => able('atlas'), open: () => window.open('/atlas','_blank','noopener'), isOpen: () => false, shut: () => {} },
    { id:'incoming', name:'Incoming requests', what:'See requests move, merge and branch on the map',
      icon:'M4 4h16v16H4zM9 8l7 4-7 4z', there:()=>!!window.IncomingDemo&&!!map()&&!app.story?.routes,
      toggle:()=>IncomingDemo.open(knob), isOpen:()=>IncomingDemo.visible(), tells:()=>'Demo' },
    { id: 'landmarks', name: 'Landmarks', what: 'Preview files made at each waypoint', icon: 'M5 21V4q4-3 8 0t7 0v11q-3 3-7 0t-8 0', there: () => able('landmarks') && !!map(), open: () => landmarks.show(), isOpen: () => knobOf('#landmarks').open, shut: () => knobOf('#landmarks').close(), tells: () => String(landmarks.count()) },
    { id: 'region-labels', name: 'Region labels', what: 'Compare lettering and zoom transitions', icon: 'M4 8V5h16v3M12 5v14m-4 0h8', there: () => !!window.labelViews && !!map() && app.last?.areas?.length>0 && app.world.id==='streets' && !app.story?.routes, open: () => labelViews.open(), isOpen: () => labelViews.visible(), shut: () => labelViews.close(), tells: () => '4 styles' },
    { id: 'themes', name: 'Themes', what: 'The same map, drawn in another way', icon: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z', there: () => !!knobOf('#more'), open: () => knobOf('#more').click(), isOpen: () => knobOf('#tray')?.hidden === false, shut: () => knobOf('#more').click(), tells: () => app.world.base ? app.world.name : '' },
    { id: 'index', name: 'Index', what: 'What every sign means. Ask for new ones', icon: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h4', there: () => true, open: () => openIndex(true), isOpen: () => !knobOf('#index').hidden, shut: () => openIndex(false), key: 'i' },
    { id: 'pace', name: 'Speed', what: 'How fast it goes, and what lies around', icon: 'M5 18a8.500 8.500 0 1 1 14 0M12 14l4-5', there: () => typeof openPace === 'function' && app.story?.board && !knobOf('#pace')?.hidden, open: () => openPace(true), isOpen: () => knobOf('#paces')?.hidden === false, shut: () => openPace(false), tells: () => { const n = new Set((picks.lying[map()] || []).flatMap(r => r.ids)).size; return n ? `${n} neglected` : ''; } },
    { id: 'costs', name: 'Costs', what: 'What every waypoint took, and cheaper ways', icon: 'M12 4c4.400 0 8 1.300 8 3s-3.600 3-8 3-8-1.300-8-3 3.600-3 8-3zM4 7v5c0 1.700 3.600 3 8 3s8-1.300 8-3V7M4 12v5c0 1.700 3.600 3 8 3s8-1.300 8-3v-5', there: () => able('costs') && !!window.openCosts && !!map(), open: () => window.openCosts(map()), isOpen: () => !!window.openCosts?.isOpen(), shut: () => window.openCosts.close() },
    { id: 'history', name: 'History', what: 'Who did what, and when, over the days', icon: 'M4 6h9M8 12h12M4 18h7M4 4v16', there: () => able('history') && !!window.openHistory, open: () => map() ? window.openHistory.map(map()) : window.openHistory(), isOpen: () => !!window.openHistory?.isOpen(), shut: () => window.openHistory.close() },
  ];

  const knob = el('button', { id: 'menu-key', type: 'button', textContent: 'Views', onclick: () => open(box.hidden) }), box = el('div', { id: 'menu', hidden: true }), kinds = $('#kinds'), home = kinds.parentElement;
  knob.setAttribute('aria-haspopup', 'menu'); knob.setAttribute('aria-expanded', 'false'); box.setAttribute('role', 'menu'); box.setAttribute('aria-label', 'Views'); $('#key').hidden = true; $('#keys').append(knob); document.body.append(box);

  const rows = () => [...box.querySelectorAll('[role=menuitem]')];
  function open(on) {
    if(!on&&!window.wayzNav?.enabled()&&box.contains($('#worlds'))){home.prepend($('#worlds'));back();}
    box.hidden = !on; knob.setAttribute('aria-expanded', on); if (!on) return; app.touched = performance.now();
    box.replaceChildren(...VIEWS.filter(v => v.there()).map(v => { const b = el('button', { type: 'button', onclick: () => go(v) }, el('i'), el('span', {}, el('b', { textContent: v.name }), el('small', { textContent: v.what })), el('em', { textContent: v.isOpen() ? 'open' : v.tells?.() || '', dir: 'auto' })); b.setAttribute('role', 'menuitem'); b.firstChild.innerHTML = path(v.icon); return b; }), ...(window.wayzNav?.enabled()?[$('#worlds'),kinds]:innerWidth <= 760 ? [kinds] : []));
    if(window.wayzNav?.enabled())box.prepend($('#worlds'),kinds);
    rows()[0]?.focus({ preventScroll: true });
  }
  /* one view at a time: the one that is open goes away before another comes */
  function go(v) { if(v.toggle){open(false);return v.toggle();} const was = v.isOpen(); open(false); for (const o of VIEWS) if (o !== v && o.there() && o.isOpen()) o.shut(); if (was) return v.shut(); v.open(); }
  function back() { if(window.wayzNav?.enabled())return; if (innerWidth > 760 && kinds.parentElement !== home) home.insertBefore(kinds, $('#keys')); else if (innerWidth <= 760 && kinds.parentElement === home) kinds.remove(); }      // on a phone, who drives is chosen in here
  addEventListener('resize', back); back();
  new ResizeObserver(() => document.body.style.setProperty('--top', $('#top').offsetWidth + 'px')).observe($('#top'));      // the name of the map gets what the bar leaves

  box.addEventListener('keydown', e => {
    const all = rows(), i = all.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus(); } if (e.key === 'Escape') { open(false); knob.focus(); } e.stopPropagation();
  });
  document.addEventListener('pointerdown', e => { if (!box.hidden && !box.contains(e.target) && e.target !== knob) open(false); }, true);
  setInterval(() => knob.setAttribute('aria-pressed', VIEWS.some(v => v.there() && v.isOpen())), 400);
  return { VIEWS, open, go };
})();

// A tab opts in explicitly. Other maps, including single-conversation pages,
// never load the experiment or inherit the preference from this browser.
window.evolutionMode=(()=>{
  const eligible=()=>able('atlas')&&app.story?.board&&app.pinned&&!app.story.routes&&app.world.id==='streets';
  let enabled=false,loading=false,failed=false;
  const requested=()=>new URLSearchParams(location.search).get('evolutions')==='1';
  function toggle(){
    if(loading||!eligible())return;
    if(!window.wayzEvolutions){
      const script=document.createElement('script');
      loading=true;failed=false;script.src='evolutions.js';
      script.onerror=()=>{loading=false;failed=true;script.remove();};
      script.onload=()=>{loading=false;if(window.wayzEvolutions)toggle();else failed=true;};
      document.head.append(script);return;
    }
    const was=geography.active();
    if(was)geography.close();
    enabled=!enabled;
    const url=new URL(location.href);
    if(enabled)url.searchParams.set('evolutions','1');else{url.searchParams.delete('evolutions');url.searchParams.delete('district');}
    history.replaceState(history.state,'',url);
    if(!enabled){wayzEvolutions.reset();document.body.classList.remove('night-wayz');}
    if(was||enabled)director.go('places');
    else director.go('overview');
  }
  MENU.VIEWS.splice(1,0,{id:'evolutions',name:'Evolutions',what:'Experimental · explore projects, sessions and evidence',
    icon:'M3 19h3c6 0 6-14 12-14h3M8 17c5-4 6 2 10 2h3M17 2l4 3-4 3M17 16l4 3-4 3',
    there:eligible,isOpen:()=>false,toggle,tells:()=>loading?'Loading':failed?'Retry':enabled?'On · Turn off':'Off · Try'});
  if(requested()){
    const start=()=>{if(!app.opened||!app.last){if(performance.now()<60000)requestAnimationFrame(start);return;}
      if(eligible()&&!window.wayzHome?.active()&&!enabled)toggle();};
    if(window.LIVE)requestAnimationFrame(start);
  }
  return {toggle,eligible,get:()=>enabled&&eligible()?window.wayzEvolutions:null};
})();
