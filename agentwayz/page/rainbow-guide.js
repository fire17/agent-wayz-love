// One client-side guide. Reads the current projection and journal, never sends a request.
(() => {
  'use strict';
  let story,review,requirements,navigate,lastRequest,lastDelivery,lastWork,lastGap,lastCheck,lastDesktop,lastBus,lastInvite,latest,he=false,localeChosen=false;
  let bird,portrait,caption,count,sheet,title,body,close,lang,place='',mode='',lastSignature='',tracking;
  const translated=(en,iv)=>he?iv:en;
  const node=(name,cls,text)=>{
    const e=document.createElement(name);
    if(cls)e.className=cls;
    if(text!=null)e.textContent=text;
    return e;
  };
  const button=(name,cls,text,fn)=>{
    const el=node('button',cls,text);
    el.type='button';el.id=name;el.onclick=fn;
    return el;
  };
  const current=()=>story&&story===app.story&&story.board&&!story.routes&&review?.reviewEvent&&review.guide.activeA>0;
  const rows=()=>review.batches.flatMap(b=>b.items.filter(r=>r.plot==='A'&&r.state==='active'&&!r.ready)
    .map(r=>({item:r,group:b}))).sort((a,b)=>(a.item.priority||'P2').localeCompare(b.item.priority||'P2'));
  const totals=()=>rows().reduce((n,x)=>n+x.item.missing.length,0);
  const axes=()=>he?['מימוש','קלות מציאה','איכות שימוש']:['Implementation','Discovery','UI / UX'];
  const legacyRequest=e=>e?.by==='rainbowguide'&&e.kind==='continuation'&&e.o?.op==='note'&&typeof e.o.text==='string';
  // Acknowledgement proves delivery to the bridge listener only. A legacy
  // request or arbitrary journal note must never count as a receipt.
  const bridgeLine=/^Love Bridge · acked · ([a-z][a-z0-9_-]{0,31}) · ([0-9]{1,9}) A checks? open · ([0-9a-fA-F]{8})$/;
  function bridgeReceipt(events){
    const event=events.findLast(e=>e.kind==='bridge'&&e.by==='rainbowguide'&&
      e.o?.op==='note'&&typeof e.o.text==='string'&&bridgeLine.test(e.o.text));
    if(!event)return null;
    const [,action,checks,id]=bridgeLine.exec(event.o.text);
    return {n:event.n,t:event.t,action,checks,id,text:event.o.text};
  }
  // A delivery receipt and evidence of a later model turn have distinct origins.
  const workLine=/^Love Bridge · model work · (heartbeat|native|peer) · ([0-9a-fA-F]{8}) · ([0-9a-fA-F]{8})$/;
  function workReceipt(events){
    for(let i=events.length-1;i>=0;i--){
      const event=events[i];
      if(event.kind!=='bridge_work'||event.by!=='rainbowguide'||event.o?.op!=='note'||typeof event.o.text!=='string')continue;
      const parts=workLine.exec(event.o.text);
      if(!parts)continue;
      const [,mode,id,turn]=parts;
      const begin=Date.parse(event.o.turnStart)/1000;
      const step=events.find(e=>e.n===event.o.workEvent&&e.n<event.n&&e.t>=begin&&e.t<=event.t&&
        ['step','arrive','upgrade'].includes(e.o?.op)&&typeof e.o.text==='string'&&typeof e.o.id==='string');
      const peerAt=Date.parse(event.o.peerAt)/1000;
      if(mode==='peer'){
        if(event.o.source!=='agent_message'||!step||!Number.isFinite(peerAt)||peerAt>begin)continue;
        const ack=events.find(e=>e.kind==='bridge'&&e.n<step.n&&e.t<=peerAt&&bridgeReceipt([e])?.id===id);
        if(!ack)continue;
      }
      return {n:event.n,t:event.t,mode,id,turn,text:event.o.text,begin,step,peerAt};
    }
    return null;
  }
  // This event describes one past host interval, independent of subsequent receipts.
  const gapLine=/^Love Bridge · user return · ([1-9]\d{0,10}) · (\d{13}) · (\d{13})$/;
  function userInterval(events){
    const row=events.findLast(e=>e.kind==='bridge_interval'&&e.by==='rainbowguide'&&
      e.o?.op==='note'&&typeof e.o.text==='string'&&gapLine.test(e.o.text));
    if(!row)return null;
    const [,ref,start,end]=gapLine.exec(row.o.text);
    const ack=events.find(e=>e.n===Number(ref));
    if(!ack||ack.n>=row.n||!Number.isFinite(ack.t)||!Number.isFinite(row.t)||
       ack.t*1000>+start||+end<=+start||+end>row.t*1000+1)return null;
    const receipt=bridgeReceipt([ack]);
    return receipt?{n:row.n,receipt,start:+start,end:+end}:null;
  }
  function intervalPanel(gap){
    const t=translated,box=node('section','rwg-gap');
    box.setAttribute('aria-labelledby','rwg-gap-heading');
    const heading=node('h3','',t('Your message resumed the session','ההודעה שלך חידשה את השיחה'));
    heading.id='rwg-gap-heading';
    box.append(heading);
    const date=new Date(gap.end).toLocaleDateString('en-GB');
    const code=node('bdi','rwg-receipt',date+'  ·  #'+gap.receipt.id);
    code.dir='ltr';
    box.append(code);
    const list=node('ol','rwg-moments');
    for(const [ms,label] of [
      [gap.receipt.t*1000,t('Guide delivered to the listener','הגייד הגיע למאזין')],
      [gap.start,t('Previous turn ended','הסבב הקודם הסתיים')],
      [gap.end,t('You sent a message','שלחת הודעה')]]){
      const date=new Date(ms),row=node('li','');
      const clock=node('time','',date.toLocaleTimeString('en-GB',{hour12:false}));
      clock.dir='ltr';clock.dateTime=date.toISOString();clock.title=date.toLocaleString(he?'he-IL':'en-GB');
      row.append(clock,node('span','',label));list.append(row);
    }
    const seconds=Math.floor((gap.end-gap.start)/1000);
    const duration=seconds>=60?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):null;
    const elapsed=duration?t(duration+' min',Math.floor(seconds/60)===1&&seconds%60?'דקה ו־'+seconds%60+' שניות':seconds+' שניות'):t(seconds+' s',seconds+' שניות');
    box.append(list,node('p','',t('No automatic turn or agent work in the '+elapsed+' gap.',
      'במשך '+elapsed+' לא נפתח סבב אוטומטי ולא בוצעה עבודה.')));
    return box;
  }
  // A passive check cannot grant a wake. Require the corresponding real receipt.
  const checkLine=/^Love Bridge · peer check · (notLoaded|active|ready|queued|unsupportedThread) · ([0-9a-f]{8}) · ([0-9a-f]{8})$/;
  function hostCheck(events,receipt){
    if(!receipt)return null;
    const e=events.findLast(e=>e.by==='rainbowguide'&&e.kind==='bridge_check'&&e.o?.op==='note');
    if(!e||!Number.isFinite(e.t)||e.n<=receipt.n||e.t<receipt.t)return null;
    const parts=checkLine.exec(e.o.text);
    if(!parts||parts[2]!==receipt.id)return null;
    const ended=e.o.phase==='task_complete';
    const finish=ended?Date.parse(e.o.finished)/1000:null;
    if(ended?(!Number.isFinite(finish)||finish>e.t||finish<receipt.t):
      e.o.phase!=='task_started'||e.o.finished!==null)return null;
    return {n:e.n,t:e.t,state:parts[1],turn:parts[3],id:parts[2],finish};
  }
  function hostPanel(check,receipt){
    const t=translated,box=node('section','rwg-gap rwg-host');
    box.setAttribute('aria-live','polite');
    const header=node('div','rwg-bridge-head');
    const host=node('bdi','rwg-receipt',check.state);
    host.dir='ltr';
    header.append(node('h3','',t('Peer wake check','בדיקת התעוררות מעמית')),host);
    box.append(header);
    const messages={
      notLoaded:t('The Bridge server could not see this chat in memory. It could not start a turn.',
        'השיחה לא הייתה טעונה בשרת שאליו הגשר מחובר. הגשר לא יכול היה לפתוח סבב.'),
      active:t('The server reported an active chat.','השרת דיווח שהשיחה פעילה.'),
      ready:t('The server was ready to receive a peer message.','השרת היה מוכן לקבל הודעת עמית.'),
      queued:t('Input was already waiting.','כבר היה קלט בהמתנה.'),
      unsupportedThread:t('This chat type cannot receive a direct wake.','סוג השיחה אינו תומך בהתעוררות ישירה.')
    };
    const list=node('ol','rwg-moments');
    function moment(ts,label){
      const row=node('li',''),date=new Date(ts*1000);
      const value=node('time','',date.toLocaleTimeString('en-GB',{hour12:false}));
      value.title=date.toLocaleString(he?'he-IL':'en-GB');value.dateTime=date.toISOString();value.dir='ltr';
      row.append(value,node('span','',label));list.append(row);
    }
    moment(receipt.t,t('Guide reached listener','הגייד הגיע למאזין'));
    if(check.finish)moment(check.finish,t('Current turn ended','הסבב הסתיים'));
    moment(check.t,check.finish?t('Checked after turn ended','בדיקת הגשר אחרי הסיום'):t('Checked during active turn','בדיקת הגשר בזמן העבודה'));
    box.append(list,node('p','',messages[check.state]),node('strong','',
      t('No wake or follow-up work verified','טרם אומתו התעוררות ועבודה בעקבותיה')));
    return box;
  }
  function peerInvite(events){
    const row=events.findLast(e=>e.kind==='bridge_invite'&&e.by==='rainbowguide');
    if(!row||row.o?.op!=='note'||!Number.isFinite(row.t)||!Number.isFinite(row.o.expires))return null;
    const parts=/^Love Bridge · peer invited · ([0-9a-f]{8}) · ([0-9a-f]{8})$/.exec(row.o.text);
    if(!parts||!/^[0-9a-f]{8}$/.test(row.o.prior)||!/^[A-Za-z0-9_-]{1,80}$/.test(row.o.stop))return null;
    if(row.n<=(latest?.n||0)||row.o.expires<row.t||row.o.expires-row.t>1800)return null;
    return {n:row.n,t:row.t,expires:row.o.expires,prior:row.o.prior,id:parts[1],sender:parts[2],stop:row.o.stop};
  }
  function invitePanel(invite,check,expired){
    const t=translated,box=node('section','rwg-bridge rwg-invite');
    const header=node('div','rwg-bridge-head');
    const id=node('bdi','rwg-receipt','#'+invite.id);id.dir='ltr';
    header.append(node('h3','',t('Peer test · Love Bridge','בדיקת עמית · Love Bridge')),id);
    const completed=check?.turn===invite.prior&&check.finish&&check.finish>=invite.t;
    const message=expired?t('Invitation expired','תוקף ההזמנה פג'):completed?
        t('Previous turn ended. Waiting for the peer.','הסבב הסתיים. ממתינים להודעת עמית.'):
        t('Receiver ready for one message after this turn.','המאזין מוכן להודעה אחת אחרי סיום הסבב.');
    const note=node('strong','',message);
    const clock=node('p','',t('Invitation recorded ','ההזמנה נרשמה '));
    clock.append(stamp(invite));
    const source=node('small','',t('Sender #'+invite.sender+' · Stop '+invite.stop,'שולח #'+invite.sender+' · תחנה '+invite.stop));
    box.append(header,note,clock);
    if(completed){
      const end=node('p','',t('Turn ended ','הסבב הסתיים '));
      end.append(stamp({t:check.finish}));box.append(end);
    }
    const limit=node('p','',t('Valid until ','בתוקף עד '));limit.append(stamp({t:invite.expires}));
    box.append(limit,source,node('small','',t('No peer delivery recorded for this test.','טרם נרשמה מסירת עמית בבדיקה הזאת.')));
    return box;
  }
  function busMessage(row){
    if(row?.kind!=='bridge_peer'||row.by!=='rainbowguide'||row.o?.op!=='note')return null;
    const m=/^Love Bridge · peer received · ([a-f0-9]{8}) · ([a-f0-9]{8})$/.exec(row.o.text);
    const finish=Date.parse(row.o.finished),sent=row.o.sent;
    if(!m||!Number.isSafeInteger(sent)||!(finish<=sent+1&&sent<=row.t*1000+1))return null;
    return {n:row.n,id:m[1],sender:m[2],finish:finish/1000,sent:sent/1000,received:row.t};
  }
  function peerWaiting(message){
    const t=translated,box=node('section','rwg-gap rwg-relay');
    box.setAttribute('aria-live','polite');
    box.append(node('h3','',t('Peer delivery · Love Bridge','מסירת עמית · Love Bridge')));
    const id=node('bdi','rwg-receipt','#'+message.id);
    id.dir='ltr';box.append(id);
    const start=node('p','',t('Previous turn ended ','הסבב הקודם הסתיים '));
    start.append(stamp({t:message.finish}));
    const received=node('p','',t('Listener received the message ','ההודעה הגיעה למאזין '));
    received.append(stamp({t:message.received}));
    box.append(start,received,node('strong','',t('Waiting for a verified turn and work.','ממתינים לאימות סבב חדש ופעולה.')));
    return box;
  }
  // A sender's app tool can start a turn. It cannot count as Love Bridge itself.
  function desktopWork(events){
    const row=events.findLast(e=>e.by==='rainbowguide'&&e.kind==='bridge_desktop'&&e.o?.op==='note');
    if(!row||row.o.source!=='app_tool_send_message')return null;
    const match=/^Codex · desktop peer · ([0-9a-f]{8}) · ([0-9a-f]{8})$/.exec(row.o.text);
    const [finish,start,delivery]=[row.o.finished,row.o.turnStart,row.o.peerAt].map(s=>Date.parse(s)/1000);
    if(!match||!(finish<start&&start<=delivery))return null;
    const step=events.find(e=>e.n===row.o.workEvent&&e.n<row.n&&delivery<=e.t&&e.t<=row.t&&
      ['step','arrive','upgrade'].includes(e.o?.op)&&typeof e.o.id==='string'&&typeof e.o.text==='string');
    let bus=null;
    if(['receipt','bridgeEvent','ack'].some(k=>k in row.o)){
      bus=busMessage(events.find(e=>e.n===row.o.bridgeEvent));
      if(!bus||!step||bus.n>=step.n||bus.sender!==match[1]||bus.id!==row.o.receipt||
        finish!==bus.finish||!Number.isSafeInteger(row.o.ack)||bus.sent*1000>row.o.ack||
        row.o.ack>start*1000+1||bus.received>start+.001)return null;
      bus.ack=row.o.ack/1000;
    }
    if(step)return {n:row.n,finish,start,delivery,step,sender:match[1],turn:match[2],bus};
  }
  function desktopPanel(d){
    const t=translated,box=node('section','rwg-bridge rwg-desktop');
    const header=node('div','rwg-bridge-head');
    const heading=d.bus?t('Love Bridge via Codex','הודעת Love Bridge דרך Codex'):t('Peer handoff via Codex','הודעת עמית דרך Codex');
    header.append(node('h3','',heading),node('bdi','rwg-receipt','#'+(d.bus?.id||d.sender)));
    box.append(header);
    const list=node('ol','rwg-moments');
    for(const [at,label] of [
      [d.finish,t('Previous turn ended','הסבב הקודם הסתיים')],
      ...(d.bus?[[d.bus.sent,t('Bridge sent peer message','הגשר שלח הודעת עמית')],[d.bus.ack,t('Listener acknowledged','המאזין אישר מסירה')]]:[]),
      [d.start,t('Codex started a turn','קודקס פתח סבב')],
      [d.delivery,t('Handoff recorded','הודעת העמית נרשמה')],
      [d.step.t,t('Work recorded','העבודה תועדה')]]){
      const date=new Date(at*1000),row=node('li','');
      const field=node('time','',date.toLocaleTimeString('en-GB',{hour12:false,fractionalSecondDigits:3,hour:'2-digit',minute:'2-digit',second:'2-digit'}));
      field.dir='ltr';field.dateTime=date.toISOString();
      row.append(field,node('span','',label));list.append(row);
    }
    const progress=node('p','rwg-work-action',d.step.o.id+' · '+d.step.o.text);
    progress.dir='auto';
    if(d.bus){
      const delay=Math.round((d.start-d.bus.sent)*1000);
      box.append(node('strong','',t('Turn began '+delay+' ms after send','הסבב נפתח '+delay+' אלפיות שנייה אחרי השליחה')));
      const path=node('small','',t('Sender #'+d.sender+' · Turn #'+d.turn,'שולח #'+d.sender+' · סבב #'+d.turn));
      box.append(list,progress,path,node('small','',t('Love Bridge delivered the message. Codex started the turn via its peer tool.',
        'הגשר מסר את ההודעה. כלי העמיתים של Codex פתח את הסבב.')));
      return box;
    }
    box.append(list,progress,node('small','',t('Codex started turn #'+d.turn+'. A direct Love Bridge wake remains unverified.',
      'קודקס הפעיל את הסבב #'+d.turn+'. התעוררות ישירה דרך הגשר טרם אומתה.')));
    return box;
  }
  function workPanel(work,receipt){
    const t=translated;
    const panel=node('section','rwg-model-work');
    panel.setAttribute('aria-labelledby','rwg-work-title');
    const head=node('div','rwg-bridge-head');
    const label=node('h3','',t('Verified model work','פעילות המודל אומתה'));
    label.id='rwg-work-title';
    const mode=node('bdi','rwg-work-mode',work.mode);
    mode.dataset.mode=work.mode;
    mode.dir='ltr';
    head.append(label,mode);
    const meta=node('div','rwg-bridge-meta');
    meta.title=work.text;
    for(const [name,id] of [[t('Delivery','מסירה'),work.id],[t('Turn','סבב'),work.turn]]){
      const field=node('span','',name+' ');
      const token=node('bdi','rwg-receipt','#'+id);
      token.dir='ltr';field.append(token);
      if(meta.childElementCount)meta.append(' · ');
      meta.append(field);
    }
    const origin={
      peer:t('A peer message triggered this turn','הודעת עמית הפעילה את הסבב'),
      heartbeat:t('Codex scheduled this turn','הסבב הופעל בידי המתזמן של Codex'),
      native:t('Guide tool output triggered this turn','פלט כלי הגייד הפעיל את הסבב')
    }[work.mode];
    const source=node('p','rwg-source',origin);
    source.dataset.mode=work.mode;
    panel.append(head,source,meta);
    if(work.mode==='peer'){
      const when=node('p','rwg-peer-time',t('Peer message received ','הודעת העמית התקבלה '));
      when.append(stamp({t:work.peerAt}));
      panel.append(when);
    }
    const time=stamp(work);
    if(time){
      const recorded=node('p','rwg-work-at',t('Work recorded ','העבודה נרשמה '));
      recorded.append(time);
      panel.append(recorded);
    }
    if(work.step){
      const resume=node('p','',t('Turn started at ','תחילת הסבב '));
      resume.append(stamp({t:work.begin}));
      const action=node('p','rwg-work-action',work.step.o.id+' · '+work.step.o.text);
      action.dir='auto';
      panel.insertBefore(resume,panel.querySelector('.rwg-work-at'));
      panel.append(action);
    }
    const other=receipt&&receipt.id.toLowerCase()!==work.id.toLowerCase();
    panel.append(node('small','',other?
      t('This record covers a different delivery. Completion is unconfirmed.',
        'התיעוד מתייחס למסירה אחרת. אין אישור להשלמת המשימה.'):
      t('This records past work on this turn only. Completion is unconfirmed.',
        'תועדה פעילות בעבר בסבב הזה בלבד. אין אישור להשלמת המשימה.')));
    return panel;
  }
  function stamp(event){
    if(!Number.isFinite(event.t))return;
    const date=new Date(event.t*1000);
    if(!Number.isFinite(date.getTime()))return;
    const time=node('time','',date.toLocaleString(he?'he-IL':'en-GB'));
    time.dateTime=date.toISOString();
    time.dir='ltr';
    return time;
  }
  function deliveryPanel(receipt,work){
    const t=translated;
    const panel=node('section','rwg-bridge');
    panel.setAttribute('aria-labelledby','rwg-bridge-title');
    panel.setAttribute('aria-live','polite');
    const head=node('div','rwg-bridge-head');
    const label=node('h3','','Love Bridge');
    label.id='rwg-bridge-title';label.dir='ltr';
    head.append(label);panel.append(head);
    if(!receipt){
      panel.append(node('p','',t('No delivery receipt recorded on this map.','עדיין לא נרשם אישור מסירה במפה הזו.')),
        node('small','',t('The listener’s connection status is unknown.','אין מידע על מצב החיבור של המאזין.')));
      if(work)panel.append(workPanel(work,receipt));
      return panel;
    }
    const {action,checks,id}=receipt;
    const actions={plan:t('Planning','תכנון'),work:t('Work request','בקשת עבודה'),verify:t('Verification','אימות')};
    const name=Object.hasOwn(actions,action)?actions[action]:action;
    const total=t(checks+' A '+(checks==='1'?'check':'checks')+' open at delivery',
      checks==='1'?'בדיקת A אחת הייתה פתוחה בעת המסירה':checks+' בדיקות A היו פתוחות בעת המסירה');
    head.append(node('span','rwg-acked',t('Delivery acknowledged','המסירה אושרה')));
    const description=node('p','');
    description.append(node('bdi','',name),' · ',total);
    const meta=node('div','rwg-bridge-meta');
    meta.title=receipt.text;
    const token=node('bdi','rwg-receipt','#'+id);
    token.dir='ltr';
    meta.append(token);
    const time=stamp(receipt);
    if(time)meta.append(' · ',time);
    const note=work?
      t('This acknowledgement confirms delivery only.','האישור מתעד מסירה בלבד.'):
      t('This confirms delivery only. The model may not have resumed work.',
        'האישור מתעד מסירה בלבד. אין אישור שהמודל חזר לעבוד.');
    panel.append(description,meta,node('small','',note));
    if(work)panel.append(workPanel(work,receipt));
    return panel;
  }
  const human=e=>e.o?.op==='said'&&e.o.who==='you'&&(e.by==='you'||e.kind==='message'||e.kind==='page');
  // This display never authorizes a task. Defer to the owner and to wayz guide for permissions.
  function decide(){
    if(app.tracking==='Paused')return {kind:'paused'};
    if(/(?:^|[.!?;\n])\s*(?:(?:please|just)\s+)?(?:stop|pause|wait|hold on|do nothing|leave (?:it|this|that) alone|leave it|cancel|don't continue|אל תמשיך|עצור|תעצור|להפסיק|תפסיק|חכה|המתן|עזוב|עזבי|לא להמשיך)(?=\s|[.!?,;]|$)/iu.test(latest?.o.text||''))return {kind:'paused'};
    if(review.issues?.length)return {kind:'integrity'};
    if(review.coverage.pending.length||review.guide.uncertain||latest?.n>review.reviewEvent)return {kind:'review'};
    if(review.guide.ready)return {kind:'done'};
    const refs=new Set((latest?.o.phrases||[]).map(x=>'P'+x.n));
    const queue=rows(),options=[];
    const now=story.ended??story.now?.()??Infinity;
    const parked=who=>who&&(story.calm?.get(who)||story.gearOf?.(who,now)==='park');
    const graph=story.graph?.(now);
    const principal=story.events.findLast(e=>e.n===review.reviewEvent)?.by;
    for(const [at,{item,group}] of queue.entries()){
      if(!item.missing.length||parked(group.owner))continue;
      const tasks=item.tactics||[],held=new Set(requirements(tasks).map(x=>x.task.id));
      const allArrived=tasks.length>0&&tasks.every(t=>t.status==='arrive');
      const available=tasks.filter(t=>{
        const p=graph?.places.get(t.id),who=p?.who||t.by;
        const sign=story.signs?.(t.id,now);
        if(held.has(t.id)||parked(who)||sign?.question||sign?.no||p?.rest||p?.oneway&&!sign?.yes)return false;
        if(who&&who!==group.owner&&who!==principal)return false;
        if(p?.needs?.some(id=>!story.arrived(id,now)))return false;
        return allArrived||['place','back','drive','step','wait'].includes(t.status);
      });
      if(tasks.length&&(!available.length||allArrived&&available.length!==tasks.length))continue;
      const running=available.find(t=>t.status==='drive'||t.status==='step');
      const recent=item.refs.some(r=>refs.has(r));
      const rank=recent&&running?0:recent&&!allArrived?1:2;
      options.push({item,group,at:at+1,rank,task:running||available[0],kind:allArrived?'verify':tasks.length?'work':'plan'});
    }
    return options.sort((a,b)=>a.rank-b.rank)[0]||{kind:'held'};
  }
  function init(){
    if(bird)return;
    bird=button('rainbow-guide-bird','',null,open);
    bird.hidden=true;
    bird.setAttribute('aria-haspopup','dialog');bird.setAttribute('aria-controls','rainbow-guide-details');
    portrait=node('canvas');portrait.setAttribute('aria-hidden','true');
    caption=node('span','rwg-label');
    count=node('span','rwg-count');
    caption.append(node('strong','','Rainbow Guide'),count);
    bird.append(portrait,caption);
    sheet=node('dialog','');sheet.id='rainbow-guide-details';sheet.setAttribute('aria-labelledby','rwg-title');
    const head=node('div','rwg-head');
    title=node('h2','','Rainbow Guide');title.id='rwg-title';
    lang=button('rwg-language','',null,()=>{he=!he;localeChosen=true;render(true)});
    close=button('rwg-close','','×',()=>sheet.close());
    head.append(title,lang,close);
    body=node('div','rwg-body');sheet.append(head,body);
    sheet.addEventListener('keydown',e=>e.stopPropagation());
    sheet.addEventListener('close',()=>{
      bird.setAttribute('aria-expanded','false');
      if(!bird.hidden&&(!document.activeElement||document.activeElement===document.body))bird.focus({preventScroll:true});
    });
    sheet.addEventListener('click',e=>{
      if(e.target!==sheet)return;
      const r=sheet.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)sheet.close();
    });
    document.body.append(bird,sheet);
  }
  function receive(board,model,prerequisite,inspect){
    if(story!==board){clear();localeChosen=false}
    story=board;review=model;requirements=prerequisite;navigate=inspect;
    if(!current()){clear();return}
    init();
    latest=story.events.findLast(human);
    lastRequest=story.events.findLast(legacyRequest);
    lastDelivery=bridgeReceipt(story.events);
    lastInvite=peerInvite(story.events);
    lastBus=busMessage(story.events.findLast(e=>e.kind==='bridge_peer'&&e.by==='rainbowguide'));
    lastDesktop=desktopWork(story.events);
    lastCheck=hostCheck(story.events,lastDelivery);
    lastWork=workReceipt(story.events);
    lastGap=userInterval(story.events);
    if(!localeChosen)he=/[\u0590-\u05ff]/.test(latest?.o.text||'');
    const n=review.guide.open,missing=totals();
    const label=review.guide.ready?'Checks verified':n+' A · '+missing+' checks';
    if(count.textContent!==label){
      count.textContent=label;
      bird.title='Rainbow Guide · Love Bridge · '+(review.guide.ready?label:n+' A open · '+missing+' checks');
      bird.setAttribute('aria-label',bird.title);
    }
    if(sheet.open)render();
  }
  function leave(which){
    if(mode!==which)return;
    if(bird)bird.hidden=true;
    mode='';place='';
  }
  function clear(){
    leave(mode);
    if(sheet?.open)sheet.close();
    if(body)body.replaceChildren();
    story=review=lastRequest=lastDelivery=lastWork=lastInvite=lastBus=lastDesktop=lastCheck=lastGap=latest=null;
    lastSignature='';
  }
  function show(which,x,y,scale,narrow){
    if(sheet.open&&tracking!==app.tracking)render();
    const key=[which,x,y,scale,narrow].join('/');
    if(key===place)return;
    mode=which;place=key;
    bird.className='rwg-'+which+(narrow?' rwg-compact':'');
    bird.style.left=Math.round(x)+'px';bird.style.top=Math.round(y)+'px';
    bird.style.setProperty('--rwg-scale',scale);
    bird.hidden=false;
    portrait.hidden=which!=='vision';
    if(which==='vision'){
      const ratio=Math.min(3,window.devicePixelRatio||1);
      portrait.width=Math.ceil(44*scale*ratio);
      portrait.height=Math.ceil(41*scale*ratio);
      const c=portrait.getContext('2d');c.scale(ratio,ratio);
      drawGuide(c,'rainbowguide',22*scale,37*scale,scale,1.3);
    }
  }
  function perch(S,c,bx,by){
    if(!current()||S.story!==story||!document.getElementById('av-geo')?.hidden||app.pick||app.who){
      leave('drive');return;
    }
    const small=S.w<=760,tight=S.w<386;
    const scale=small?2.08:2.72;
    const x=small?Math.min(bx+78,S.w-114):Math.min(bx+88,S.w-258);
    const y=small?by-(tight?98:55):by-20;
    show('drive',x,y,scale,small);
    drawGuide(c,'rainbowguide',x,y,scale,S.now);
    return {x,y,scale};
  }
  function vision(board,w,h,hide){
    if(!current()||story!==board||hide){leave('vision');return}
    const small=w<=760;
    show('vision',small?66:82,h-(small?161:90),small?2.08:2.72,small);
  }
  function render(force=false){
    if(!current()){clear();return}
    tracking=app.tracking;
    let choice;
    try{choice=decide()}catch{choice={kind:'integrity'}}
    const t=translated,g=review.guide,n=totals(),{item,group,task,kind}=choice;
    const expired=lastInvite&&Date.now()>lastInvite.expires*1000;
    const signature=[he,expired,lastInvite?.n,review.reviewEvent,n,g.open,g.uncertain,kind,item?.id,task?.id,task?.status,lastRequest?.n,lastDelivery?.n,lastDelivery?.id,lastWork?.n,lastWork?.text,lastGap?.n,lastBus?.n,lastDesktop?.n,lastCheck?.n,lastCheck?.t,lastCheck?.finish,lastCheck?.state,review.coverage.pending.length].join('/');
    if(!force&&signature===lastSignature)return;
    lastSignature=signature;
    const at=body.scrollTop,focus=sheet.contains(document.activeElement)?document.activeElement.id:'';
    body.replaceChildren();sheet.dir=he?'rtl':'ltr';sheet.lang=he?'he':'en';
    title.textContent=t('Rainbow Guide','מדריך הקשת');
    lang.textContent=he?'English':'עברית';
    lang.setAttribute('aria-label',t('Switch to Hebrew','Switch to English'));
    close.setAttribute('aria-label',t('Close Rainbow Guide','סגירת מדריך הקשת'));
    const headline=node('div','rwg-score');
    headline.append(node('strong','',t(g.open+' of '+g.activeA+' A goals open',g.open+' מתוך '+g.activeA+' יעדי A פתוחים')),
      node('span','',t(n+' checks left · '+g.uncertain+' to clarify',n+' בדיקות נותרו · '+g.uncertain+' לבירור')));
    body.append(headline);
    const newer=lastGap&&(!lastWork||lastGap.n>lastWork.n);
    const invited=lastInvite&&lastInvite.n>Math.max(lastDesktop?.n||0,lastWork?.n||0,lastBus?.n||0,lastGap?.n||0);
    if(invited)body.append(invitePanel(lastInvite,lastCheck,expired));
    const received=!invited&&lastBus&&lastBus.n>Math.max(lastDesktop?.n||0,lastWork?.n||0,lastGap?.n||0,latest?.n||0);
    if(received)body.append(peerWaiting(lastBus));
    const checked=lastCheck&&lastCheck.n>Math.max(lastGap?.n||0,lastWork?.n||0);
    const desktop=!invited&&lastDesktop&&lastDesktop.n>Math.max(lastCheck?.n||0,lastWork?.n||0,lastGap?.n||0);
    if(desktop&&!received)body.append(desktopPanel(lastDesktop));
    if(checked&&!desktop&&!received)body.append(hostPanel(lastCheck,lastDelivery));
    if(newer&&!checked&&!desktop&&!received)body.append(intervalPanel(lastGap));
    const delivery=deliveryPanel(lastDelivery,(checked||desktop||received)?null:lastWork);
    if(invited||received||desktop&&lastDesktop.bus){
      const more=node('details','rwg-past');
      more.append(node('summary','',t('Separate Guide notifications','התראות נפרדות של הגייד')),delivery);
      body.append(more);
    }else body.append(delivery);
    if((checked||desktop)&&(lastWork||lastGap||desktop&&lastCheck)){
      const past=node('details','rwg-past');
      past.append(node('summary','',t('Earlier turns on this map','סבבים קודמים במפה')));
      if(desktop&&checked)past.append(hostPanel(lastCheck,lastDelivery));
      if(newer)past.append(intervalPanel(lastGap));
      if(lastWork)past.append(workPanel(lastWork,lastDelivery));
      if(lastGap&&!newer)past.append(intervalPanel(lastGap));
      body.append(past);
    }else if(lastGap&&!newer)body.append(intervalPanel(lastGap));
    const panel=node('section','rwg-next');
    const messages={
      paused:t('Work is paused. Wait for new instructions.','העבודה מושהית. יש להמתין להוראות חדשות.'),
      integrity:t('Check the review and sources before proceeding.','יש לבדוק את הסקירה והמקורות לפני המשך העבודה.'),
      review:t('Review the latest input and resolve open questions before relying on the plan.','יש לבדוק את ההודעה האחרונה ולברר שאלות פתוחות לפני שמסתמכים על התוכנית.'),
      held:t('No eligible check is visible. Record the blocker and wait.','אין בדיקה זמינה כרגע. יש לתעד את החסימה ולהמתין.'),
      done:t('Every applicable A check is verified.','כל הבדיקות הנדרשות ביעדי A אומתו.'),
      plan:t('Link a tactical stop to the original source before work.','יש לקשר תחנת עבודה למקור לפני שמתחילים.'),
      verify:t('The linked work arrived. Check the evidence before changing the grade.','התחנות המקושרות הושלמו. יש לבדוק את הראיות לפני שינוי הציון.'),
      work:t('Check the linked stop, its dependencies and the latest instructions.','יש לבדוק את התחנה המקושרת, את התלויות ואת ההנחיות האחרונות.')
    };
    panel.dataset.reason=kind;
    panel.append(node('h3','',item?t('Next eligible check · #','הבדיקה הזמינה הבאה · #')+choice.at:t('Next step','הצעד הבא')));
    if(item){
      const goal=node('strong','',item.ask);goal.dir='auto';
      panel.append(goal,node('p','rwg-axis',item.missing.map(i=>axes()[i]).join(' · ')));
      if(item.next){const next=node('p','',item.next);next.dir='auto';panel.append(next)}
      if(group.owner){const owner=node('span','rwg-owner','@'+group.owner);owner.dir='auto';panel.append(owner)}
      if(task){const link=node('p','',task.id+' · '+task.title);link.dir='auto';panel.append(link)}
    }
    panel.append(node('p','',messages[kind]));
    body.append(panel);
    const go=(what,id)=>{if(!current())return;sheet.close();navigate(what,id)};
    const actions=node('div','rwg-actions');
    if(item)actions.append(button('rwg-item','rwg-primary',t('Inspect next check','פתיחת הבדיקה'),()=>go('item',item.id)));
    actions.append(button('rwg-checks',item?'':'rwg-primary',t('All open checks','כל הבדיקות הפתוחות'),()=>go('guide')));
    if(kind==='review'||kind==='integrity')actions.append(button('rwg-sources','',t('Review sources','בדיקת מקורות'),()=>go('coverage')));
    body.append(actions);
    if(lastRequest){
      const last=node('section','rwg-last');
      last.append(node('h3','',t('Last continuation request · previous Stop hook','בקשת ההמשך האחרונה ממנגנון העצירה הקודם')));
      const text=node('p','',lastRequest.o.text);
      text.dir='auto';last.append(text);
      const time=stamp(lastRequest);
      if(time)last.append(time);
      last.append(node('small','',t('This earlier request is separate from Love Bridge deliveries.','זו בקשה קודמת, נפרדת מהמסירות של Love Bridge.')));
      body.append(last);
    }
    const steps=node('section','rwg-steps');
    steps.append(node('h3','',t('How to continue','איך ממשיכים')));
    const list=node('ol');
    for(const line of [
      t('Recheck the latest input and layers. Update the plan if the request changed.','בדקו את ההנחיה האחרונה ואת השכבות. עדכנו את התוכנית אם הבקשה השתנתה.'),
      t('Continue only authorized, unblocked work. When authorized, launch one agent per independent field. Work in waves as needed, coordinate dependencies and verify the combined result.','המשיכו רק בעבודה מורשית ופנויה מחסימות. אם יש אישור להפעיל סוכנים, הקצו סוכן לכל תחום עצמאי. תאמו ביניהם, עבדו בגלים לפי הצורך ובדקו את התוצאה המשולבת.'),
      t('Keep the tactical route current. Use drive when starting, step at milestones, block for obstacles and arrive after checking the result.','עדכנו את מסלול העבודה. השתמשו ב־drive בתחילת הדרך, ב־step באבני דרך, ב־block לחסימות וב־arrive אחרי בדיקת התוצאה.'),
      t('Respect stops, limits and approvals. A completed stop does not prove an A check.','כבדו עצירות, מגבלות ואישורים. הגעה לתחנה אינה מאמתת לבדה בדיקת A.')
    ])list.append(node('li','',line));
    steps.append(list);
    if(/^[a-zA-Z0-9_-]+$/.test(story.id)){
      const command=node('code','','wayz guide '+story.id);command.dir='ltr';steps.append(command);
    }
    body.append(steps);body.scrollTop=at;
    if(focus)sheet.querySelector('#'+focus)?.focus({preventScroll:true});
  }
  function open(){
    if(!current()||bird.hidden)return;
    render(true);body.scrollTop=0;
    if(!sheet.open)sheet.showModal();
    bird.setAttribute('aria-expanded','true');close.focus({preventScroll:true});
  }
  window.RainbowGuide=Object.freeze({receive,open,clear,perch,vision,
    leaveDrive:()=>leave('drive'),leaveVision:()=>leave('vision')});
})();
