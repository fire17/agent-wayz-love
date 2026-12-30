/* The same saved file is available on its waypoint, on the map and in the gallery.
   A replacement takes over at the instant it was attached, including during replay. */
'use strict';
const landmarks = (() => {
  const box = $('#landmarks'), toggle = $('#landmark-key'), list = $('#landmark-list'),
    stage = $('#landmark-stage'), info = $('#landmark-info'), jump = $('#landmark-back'),
    open = $('#landmark-open'), save = $('#landmark-save'), status = $('#landmark-status');
  const pin = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4q4-3 8 0t7 0v11q-3 3-7 0t-8 0"/><path d="M3 21h5"/></svg>';
  const pins = new Map(), picker = $('#landmark-picker');
  const size = b => b < 1024 ? b + ' B' : b < 1048576 ? Math.ceil(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
  const type = a => a.name.split('.').at(-1).toUpperCase();
  const requested=Number(location.hash.match(/\/landmark-(\d+)$/)?.[1]||0);
  let scope=null, rows = [], selected, key = '', deepLink = !!requested || location.hash.split('/').at(-1) === 'landmarks' || location.hash === '#landmarks';
  const title = e => app.last.g.places.get(e.o.id)?.title;
  const url = (e, download = false) => 'landmark?' + new URLSearchParams({key: window.LIVE, map: app.board, n: e.n, download: Number(download)});
  const failed = () => stage.replaceChildren(para('This snapshot is unavailable. Ask the agent to attach the file again.'));

  function select(e) {
    selected = e;
    if (e) picker.value = e.n;
    for (const b of list.children) b.setAttribute('aria-pressed', String(b.event === e));
    stage.replaceChildren(); status.textContent = '';
    jump.hidden = !!scope || !e || !title(e);
    open.hidden = !e || !able('openFile'); save.hidden = !e;
    if (!e) {
      info.replaceChildren(para('No files attached yet.'));
      stage.append(el('strong', {textContent: 'Keep the work with its waypoint'}),
        para('Ask your agent to attach a finished file as a landmark.'),
        el('code', {textContent: 'wayz landmark ' + app.board + ' PLACE FILE'}));
      return;
    }
    const a = e.asset, mime = (a.preview || a).mime, src = url(e);
    const when = new Date(e.t * 1000).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
    info.replaceChildren(el('strong', {dir:'auto', textContent:a.name}), para([size(a.size), e.by, when].join(' · ')));
    jump.textContent = '↗ ' + (title(e) || e.o.id);
    jump.onclick = () => { box.close(); pick(e.o.id); app.goto = e.o.id; app.last.cam.free = false; };
    save.href = url(e, true); save.download = a.name;
    open.onclick = async () => {
      open.disabled = true;
      try {
        await post('landmark/open', {map: app.board, n: e.n});
        if (selected === e) status.textContent = 'Opened on this Mac';
      } catch (error) { if (selected === e) status.textContent = error.message; }
      finally { open.disabled = false; }
    };
    if (mime.startsWith('image/')) {
      stage.append(el('img', {src, alt:e.o.text, onerror:failed}));
    } else if (/^(audio|video)\//.test(mime)) {
      stage.append(el(mime.split('/')[0], {src, controls:true, preload:'metadata', onerror:failed}));
    } else if (mime === 'text/plain') {
      stage.append(para('Reading file…'));
      fetch(src).then(r => { if (!r.ok) throw Error(); return r.text(); }).then(text => {
        if (selected !== e) return;
        stage.replaceChildren(el('pre', {dir:'auto', textContent:text.slice(0, 60000) + (text.length > 60000 ? '\n… Open for the full file.' : '')}));
      }).catch(() => { if (selected === e) failed(); });
    } else if (mime === 'text/html') {
      const frame = el('iframe', {title: e.o.text, referrerPolicy:'no-referrer', tabIndex:-1});
      frame.setAttribute('sandbox', ''); frame.src = src; stage.append(frame);
      status.textContent = 'Static preview · Open the file to interact';
    } else stage.append(para('Open or download this PDF to read it.'));
  }

  function show(n,filter=null) {
    scope=filter;
    const items=scope?rows.filter(scope):rows;
    if(scope&&!items.some(e=>e.n===n)){if(box.open)box.close();return;}
    picker.hidden = !items.length;
    picker.replaceChildren(...items.map(e => el('option', {value:e.n, textContent:e.o.text + ' · ' + type(e.asset)})));
    picker.onchange = () => select(items.find(e => e.n === Number(picker.value)));
    list.replaceChildren(...items.map((e,i) => {
      const a = e.asset, preview = a.preview || a;
      const art = preview.mime.startsWith('image/') && (!scope || preview.size <= 1024*1024 && i<4);
      const icon = art ? el('img', {src:url(e), alt:'', loading:'lazy'}) : el('span', {className:'filetype', textContent:type(a)});
      return el('button', {type:'button', event:e, onclick:() => select(e)},
        icon, el('span', {}, el('strong', {dir:'auto', textContent:e.o.text}), el('small', {textContent:type(a) + ' · ' + (title(e) || e.o.id)})));
    }));
    $('#landmark-total').textContent = items.length;
    if (!box.open) box.showModal();
    select(items.find(e => e.n === n) || items[0]);
  }
  box.onclose = () => { scope=null;selected=null;stage.replaceChildren();list.replaceChildren();picker.replaceChildren();picker.onchange=null; };
  $('#landmark-close').onclick = () => box.close();
  toggle.onclick = () => show();
  box.addEventListener('keydown', e => e.stopPropagation());

  function paint(S) {
    const on = S.story.board && able('landmarks');
    const latest = new Map();
    if (on) for (const e of S.story.assets || []) {
      if (e.t <= S.t + S.story.t0) latest.set(JSON.stringify([e.o.id, e.asset.name]), e);
    }
    const next = [...latest.values()].sort((a,b) => b.n - a.n);
    const original=requested && S.story.assets?.find(e=>e.n===requested);
    if(original&&!next.includes(original))next.push(original);
    const stamp = [on && S.story.id, ...next.map(e => e.n)].join('/');
    if (key !== stamp) {
      if (box.open && key.split('/')[0] !== S.story.id) box.close();
      rows = next; key = stamp;
      toggle.hidden = !rows.length;
      refreshActivity();
      $('#landmark-count').textContent = rows.length;
      if (box.open) show(selected?.n,scope);
      for (const button of pins.values()) button.remove();
      pins.clear();
      for (const e of rows) {
        const id = e.o.id;
        if (pins.has(id)) continue;
        const label = 'Landmarks · ' + (title(e) || id);
        const button = el('button', {type:'button', className:'landmark-pin', ariaLabel:label,
          title:label, innerHTML:pin, onclick:() => show(e.n)});
        pins.set(id, button); $('#landmark-pins').append(button);
      }
    }
    if (on && deepLink && app.opened && app.board === S.story.id && (!requested||original)) { deepLink = false; show(requested); }
  }

  // Labels and the active caption are measured during the canvas pass.
  // Anchor flags only after that pass, without changing the gallery or replay.
  function position(S) {
    if(!pins.size)return;
    const occupied=[];
    for(const [x1,y1,x2,y2] of S.regionTitles||[])
      occupied.push([...S.cam.screen(x1,y1,S.view),...S.cam.screen(x2,y2,S.view)]);
    if(S.base==='streets'||S.base==='lines'){
      for(const {box:[x1,y1,x2,y2]} of names.items)
        occupied.push([...S.cam.screen(x1,y1,S.view),...S.cam.screen(x2,y2,S.view)]);
    }
    const k=S.cam.k;
    for(const [wx,wy,,,box] of S.hits||[]){
      if(!box?.status)continue;
      const [x,y]=S.cam.screen(wx,wy,S.view);
      occupied.push([x-box.w*k,y-box.h*k,x+box.w*k,y+box.h*k]);
    }
    for(const [id,button] of pins){
      const pt=S.at(id);
      let found=false;
      if(pt&&S.g.places.has(id)){
        const [x,y]=S.cam.screen(pt.x,pt.y,S.view),dx=18*k,dy=16*k;
        for(const [sx,sy] of [[dx,-28-dy],[-29-dx,-28-dy],[dx,dy],[-29-dx,dy],[dx+15,-14],[-44-dx,-14]]){
          const left=Math.round(x+sx),top=Math.round(y+sy);
          if(left<0||top<0||left+29>S.w||top+29>S.h)continue;
          if(occupied.some(([l,t,r,b])=>left+32>l&&left<r+3&&top+32>t&&top<b+3))continue;
          occupied.push([left,top,left+29,top+29]);
          const pos='translate('+left+'px,'+top+'px)';
          if(button.style.transform!==pos)button.style.transform=pos;
          found=true;break;
        }
      }
      if(button.hidden===found)button.hidden=!found;
    }
  }
  function card(id) {
    const files = rows.filter(e => e.o.id === id);
    return files.length && ['landmarks', files.map(e => e.n), () => [head('Landmarks'), ...files.map(e =>
      el('button', {className:'attached-file', type:'button', onclick:() => show(e.n)},
        el('small', {textContent:type(e.asset)}), el('span', {dir:'auto',textContent:e.o.text})))]];
  }
  return {paint,position,card,show,url,count:()=>rows.length};
})();
