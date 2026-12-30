'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const path = process.env.RAINBOW_CORE || join(__dirname, '../agentwayz/page/rainbow-core.js');
const {fromChat,project,validate} = require(path);
const {create} = require(join(path,'../rainbow-play.js'));
const all = x => x.batches.flatMap(b => b.items);
const first = x => all(x)[0];
const event = (n,o,by='worker',kind='') => ({n,t:n,o,by,kind});
const say = (n,phrase,text) => event(n,{op:'said',who:'you',text,phrases:[{n:phrase,a:0,b:[...text].length}]},'you','page');
const op = (n,op,id,extra={},by) => event(n,{op,id,...extra},by);
const checkpoint = (n,review) => event(n,{op:'rainbow',review},'reviewer','rainbow');
const one = say(1,1,'Save 🌍 now.');
function review() {
  return {session:'trial',scope:'full',lang:'en',title:'Save',version:'1',intro:'Local files',coverage:'Input',start:'Home',
    turns:['P1'],plots:{A:'Save',B:'Support',C:'Personal',Q:'Clarify'},dispositions:{},
    batches:[{id:'01',name:'Files',goal:'Offline editing',note:'Keep drafts',owner:'file team',items:[
      {id:'save',ask:'Save this page',refs:['P1'],plot:'A',via:'Home → Save',scores:[5,5,5],
       basis:['Saved locally even offline','Found on both screens unassisted','Undo restored focus and contents'],
       priority:'P1',next:'Repeat after resuming a draft.'}]}],
    guide:{Entry:'Home'},trials:{Draft:'Try an offline save'},verdict:'Ready'};
}
const change = mutate => {
  const report = review();
  mutate(first(report),report);
  return report;
};
const prior = [one,checkpoint(2,review())];

test('all 512 three-axis combinations are independent, including blocked, unknown and inapplicable',()=>{
  const values=[0,1,2,3,4,5,null,'na'];
  for(const a of values)for(const b of values)for(const c of values){
    const scores=[a,b,c],doc=change(row => row.scores=scores);
    const x=project([one,checkpoint(2,doc)]);
    assert.deepEqual(x.issues,[]);
    assert.deepEqual(first(x).scores,scores);
    const ok = scores.includes(5)&&scores.every(s => s===5||s==='na');
    assert.equal(first(x).ready,ok);
    assert.equal(x.guide.ready,ok);
    assert.equal(x.guide.open,+!ok);
    if(!ok) assert.ok(x.guide.missing.length);
  }
});

test('namespace and append stability for two human speakers, one user and machine activity',()=>{
  const raw=[{role:'human',speaker:'owner',text:'  🌈 שלב אחד!  עוד אחד.\nקלט\r\n  בדיקה  '},
    {role:'assistant',text:'ignore me'},{role:'tool',text:'ignore me'},{role:'agent',text:'ignore me'},
    {role:'human',speaker:'peer',content:'Keep 👨‍👩‍👧‍👦. 这是第二句。'},
    {role:'user',speaker:'client',text:'New goal.'}];
  const point=fromChat(raw), utf16=fromChat(raw,{utf16:true});
  assert.deepEqual(point.slice(0,2),fromChat(raw.slice(0,-1)));
  assert.deepEqual(project(point),project(utf16,{utf16:true}));
  const model=project(point), source=all(model).flatMap(row=>row.sources);
  assert.deepEqual(source.map(s=>s.text),['🌈 שלב אחד!','עוד אחד.','קלט','בדיקה','Keep 👨‍👩‍👧‍👦.','这是第二句。','New goal.']);
  assert.deepEqual(source.map(s=>s.speaker),['owner','owner','owner','owner','peer','peer','client']);
  assert.equal(model.coverage.turns,3);
  assert.equal(model.coverage.total,7);
  assert.equal(model.guide.ready,false);
  assert.equal(model.guide.open,0);
  assert.throws(()=>fromChat([{role:'user',content:{op:'rainbow'}}]));
  assert.equal(fromChat([{role:'system',text:'ignore me'},{role:'user',text:' \t '}]).length,0);
  assert.equal(JSON.stringify(point).includes('ignore me'),false);
});

test('signed speaker, journal kind and operation must agree before sourcing or grading',()=>{
  const p=say(1,1,'Human');
  const events=[{...p,by:'codex',kind:'message',o:{...p.o,direct:'codex'}},
    {...say(2,2,'secret delegation'),kind:'delegated'},
    {...say(3,3,'secret reply'),kind:'reply'},
    {...say(4,4,'secret tool'),kind:'tool'},
    {...say(5,5,'secret hearsay'),kind:'',by:'codex'},
    {...p,n:6,o:{...p.o,text:'secret quote',who:'Delegated task'}},
    event(7,{op:'note',text:'secret note'},'you','message'),
    event(8,{op:'rainbow',review:review()},'assistant','reply'),
    event(9,{op:'note',review:review()},'reviewer','rainbow'),
    {...say(10,10,'Page'),kind:''}];
  const x=project(events);
  assert.equal(x.coverage.turns,2);
  assert.deepEqual(x.coverage.pending,['P1','P10']);
  assert.equal(x.reviewEvent,null);
  assert.equal(JSON.stringify(x).includes('secret'),false);
  assert.equal(x.guide.ready,false);
  assert.deepEqual(x.batches[0].items[0].scores,[null,null,null]);
  assert.equal(project([]).guide.ready,false);
});

test('long split message keeps one turn and the next real turn remains distinct',()=>{
  const a=say(1,1,'Part 1'), b=say(2,2,'Part 2');
  a.o.part=[1,2]; b.o.part=[2,2];
  const x=project([a,b,say(3,3,'Next')]);
  assert.equal(x.coverage.turns,2);
  assert.deepEqual(first(x).refs,['P1','P2']);
  assert.deepEqual(all(x)[1].refs,['P3']);
});

test('typed clarification retains only its answer and treats metadata as dispositions',()=>{
  const chunks=['<send_user_message_question_reply>\n[{"questionItemId":"private","question":"Which one?','You might mean X.',
    'Try Y.","answer":"Agent Wayz"}]\n</send_user_message_question_reply>'];
  const text=chunks.join(' ');
  const phrases=chunks.map((part,i)=>({n:286+i,a:text.indexOf(part),b:text.indexOf(part)+part.length}));
  const wrapper=event(1,{op:'said',text,who:'you',phrases},'codex','message');
  const x=project([wrapper]);
  assert.deepEqual(first(x).sources,[{ref:'P288',turn:1,text:'Agent Wayz'}]);
  assert.doesNotMatch(JSON.stringify(x),/questionItemId|private|Try Y|Which one/);
  const doc=change((row,doc)=>{
    doc.turns=['P286','P287','P288'];
    doc.dispositions={P286:'metadata',P287:'question'};
    row.refs=['P288'];
  });
  assert.deepEqual(validate(doc,[wrapper]),[]);
  const y=project([wrapper,checkpoint(2,doc)]);
  assert.deepEqual(y.coverage,{total:3,reviewed:3,turns:1,pending:[],excluded:2});
  first(doc).refs.push('P286');delete doc.dispositions.P286;
  assert.match(validate(doc,[wrapper])[0],/metadata/);
  const broken=project([say(1,1,'<send_user_message_question_reply>private')]);
  assert.equal(broken.guide.ready,false);
  assert.ok(broken.issues.length);
  assert.doesNotMatch(JSON.stringify(broken),/private/);
});

test('filtering, changing and dropping nearby work never changes a quote or score',()=>{
  const actions=[one, op(2,'place','a',{title:'Prepare',who:'pilot',said:[1,2]}),
    op(3,'place','b',{title:'Proof',meant:['1-4']}),
    op(4,'drive','a',{text:'Starting'}),op(5,'arrive','a',{text:'Verified everything'}),
    checkpoint(6,change(r=>r.scores=[null,0,4])),say(7,2,'Another outcome')];
  const x=project(actions);
  assert.equal(x.guide.ready,false);
  assert.deepEqual(first(x).scores,[null,0,4]);
  assert.deepEqual(first(x).tactics.map(t=>t.status),['arrive','place']);
  assert.deepEqual(all(x).at(-1).tactics,[]);
  assert.deepEqual(x.coverage.pending,['P2']);
  assert.equal(x.guide.itemId,all(x).at(-1).id);
  assert.deepEqual(first(x).sources,[{ref:'P1',turn:1,text:one.o.text}]);
  const y=project([...actions,op(8,'change','a',{title:'Changed',said:[2]}),op(9,'drop','b')]);
  assert.deepEqual(first(y).tactics,[]);
  assert.equal(all(y).at(-1).tactics[0].title,'Changed');
  assert.deepEqual(first(y).sources,first(x).sources);
  assert.deepEqual(first(y).scores,first(x).scores);
});

test('one-way gate, denial, rework, superseded layers and reassignment follow the tactic',()=>{
  const actions=[one,say(2,2,'Use blue'),say(3,3,'Actually green'),
    op(4,'place','p',{title:'Review',said:[1],oneway:true}),op(5,'place','q',{title:'Other'}),
    op(6,'layer','p',{key:'L2',slot:'color',refs:[2]}),
    op(7,'layer','p',{key:'L3',slot:'color',refs:[3],corrects:true})];
  const statuses=()=>all(project(actions)).map(row=>row.tactics[0]?.status);
  assert.deepEqual(statuses(),['gate',undefined,'gate']);
  actions.push(op(8,'no','p',{text:'decline'},'you'));
  assert.deepEqual(statuses(),['no',undefined,'no']);
  actions.push(op(9,'layer_move','q',{key:'L3'}),op(10,'yes','p',{},'agent'));
  assert.deepEqual(statuses(),['no','no','place']);
  actions.push(op(11,'yes','p',{},'you'),op(12,'drive','p',{text:'Work'}));
  assert.deepEqual(statuses(),['drive','drive','place']);
  actions.push(op(13,'arrive','p'),op(14,'back','p',{yes:0}));
  assert.deepEqual(statuses(),['gate','gate','place']);
  actions.push(op(15,'change','p',{oneway:false}),op(16,'wait','p'));
  assert.deepEqual(statuses(),['wait','wait','place']);
});

test('all unfinished A items count. B/C never close or block A and unresolved Q remains visible',()=>{
  const only=plot=>project([one,checkpoint(2,change(r=>r.plot=plot))]);
  for(const p of ['B','C','Q'])assert.equal(only(p).guide.ready,false);
  const active=change((r,doc)=>{
    doc.batches[0].items.push({...r,id:'test',plot:'B',scores:[0,0,0]},{...r,id:'private',plot:'C',scores:[null,null,null]});
  });
  assert.equal(project([one,checkpoint(2,active)]).guide.ready,true);
  active.batches[0].items.push({...first(active),id:'maybe',plot:'Q'});
  const q=project([one,checkpoint(2,active)]);
  assert.equal(q.guide.ready,false);
  assert.equal(q.guide.itemId,'maybe');
  assert.equal(q.guide.open,0);
  assert.equal(q.guide.uncertain,1);
  const pending=change((r,doc)=>{
    r.scores=[2,2,2];
    doc.batches[0].items.push({...r,id:'urgent',priority:'P0',next:'Look for hidden controls',scores:[5,null,5]});
  });
  const guide=project([one,checkpoint(2,pending)]).guide;
  assert.equal(guide.open,2);
  assert.equal(guide.itemId,'urgent');
  assert.deepEqual(guide.missing,[1]);
  assert.equal(guide.action,'Look for hidden controls');
});

test('aggregate view includes no content or identifiers from private, shared or unreviewed text',()=>{
  const secret=change((row,doc)=>{
    doc.batches[0].owner='private';
    doc.batches[0].items.push({...row,id:'sensitive',plot:'C',ask:'Private'});
  });
  const events=[one,checkpoint(2,secret),op(3,'place','secret',{title:'Sensitive',said:[1]}),say(4,2,'Private')];
  assert.deepEqual(project(events,{shared:true}),{guide:{ready:false,activeA:1,open:0}});
});

test('the same projections run under CommonJS and a browser global without mutating input',()=>{
  const events=structuredClone(prior);
  const browser={};
  vm.runInNewContext(readFileSync(path,'utf8'),browser);
  const node=project(events);
  assert.deepEqual(JSON.parse(JSON.stringify(browser.RainbowCore.project(events))),node);
  first(node).sources[0].text='rewritten'; first(node).scores[0]=0;
  assert.deepEqual(events,prior);
  assert.equal(first(project(events)).scores[0],5);
  assert.deepEqual(project(events.toReversed()),project(prior));
});

test('nine sandbox checkpoints, arrival and review remain independent including a subsequent message',()=>{
  const sim=create();
  for(let index=0;index<9;index++){
    const x=project(sim.state().events,{utf16:true});
    assert.deepEqual(x.issues,[]);
    assert.equal(x.guide.ready,index===8);
    if(index===4){
      assert.equal(x.guide.open,3);
      assert.ok(all(x).flatMap(r=>r.tactics).every(t=>t.status==='arrive'));
    }
    sim.next();
  }
  sim.say('📍 עוד בקשה. שורה שנייה.');sim.work();
  const x=project(sim.state().events,{utf16:true});
  assert.equal(x.guide.ready,false);
  assert.equal(x.guide.open,0);
  assert.deepEqual(x.coverage.pending,['P6','P7']);
});

for (const [name,mutate] of Object.entries({
  'stale scope':(row,r)=>r.scope='later',
  'wrong session':(row,r)=>r.session='different',
  'forged reference':row=>row.refs=['P99'],
  'noncanonical reference':row=>row.refs=['P01'],
  'duplicate reference':row=>row.refs=['P1','P1'],
  'missing entry route':row=>row.via=' ',
  'lost request':row=>row.id='replacement',
  'reworded request':row=>row.ask='Save later',
  'plot demotion':row=>row.plot='B',
  'invalid state':row=>row.state='done',
  'missing reason':row=>row.state='withdrawn',
  'withdrawal without new request':row=>Object.assign(row,{state:'withdrawn',reason:'P1 abandoned'}),
  'incorrect band':row=>row.scores=[-1,5,5],
  'false disguised as zero':row=>row.scores=[false,5,5],
  'score text':row=>row.scores=['5',5,5],
  'changed score without changed evidence':row=>row.scores=[4,5,5],
  'duplicate proof':row=>row.basis.fill('Everything checked repeatedly'),
  'unsupported N/A':row=>{row.basis[1]='N/A';row.scores[1]='na'},
  'incomplete grades':row=>row.scores=[1,2],
  'missing proof':row=>row.basis=['','',''],
  'malformed plot names':(row,r)=>r.plots.x='Unknown',
  'empty trials':(row,r)=>r.trials={},
  'empty index':(row,r)=>r.turns=[],
  'future entry':(row,r)=>r.turns.push('P2'),
  'duplicate item':(row,r)=>r.batches[0].items.push({...row}),
  'reserved batch ID':(row,r)=>r.batches[0].id='pending',
  'disposition collision':(row,r)=>r.dispositions.P1='Ignore',
  'empty disposition':(row,r)=>r.dispositions.P1='',
  'unknown priority':row=>row.priority='P9',
  'malformed batch owner':(row,r)=>r.batches[0].owner={}
}))test('amendments reject ' + name,()=>{
  const changed=change(mutate);
  assert.ok(validate(changed,prior).length);
  const x=project([...prior,checkpoint(3,changed)]);
  assert.equal(x.reviewEvent,2);
  assert.ok(x.issues.length);
  assert.deepEqual(first(x).sources,[{ref:'P1',turn:1,text:'Save 🌍 now.'}]);
  assert.equal(x.guide.ready,false);
});

test('user correction preserves original, new independent evidence can regress one axis, never silently reopens',()=>{
  const correction=say(3,2,'Save to the desktop instead.');
  const old=structuredClone(prior);
  const events=[...old,correction];
  assert.match(validate(review(),events)[0],/Unindexed/);
  const updated=change((r,doc)=>{
    doc.turns.push('P2');
    doc.batches[0].items.push({...r,id:'desktop',refs:['P2'],ask:'Save to desktop',scores:[5,5,null]});
    Object.assign(r,{state:'superseded',reason:'P2 changes the save target',refs:['P1','P2']});
  });
  assert.deepEqual(validate(updated,events),[]);
  events.push(checkpoint(4,updated));
  const x=project(events);
  assert.equal(x.guide.itemId,'desktop');
  assert.equal(x.guide.open,1);
  assert.equal(first(x).state,'superseded');
  assert.equal(first(x).ready,false);
  assert.deepEqual(first(x).sources.map(s=>s.text),[one.o.text,correction.o.text]);
  const revised=structuredClone(updated);
  const r=all(revised)[1];
  r.scores=[5,0,5];
  r.basis[1]='Home route inaccessible for guests';
  r.basis[2]='Keyboard and touch tested from a link';
  assert.deepEqual(validate(revised,events),[]);
  const latest=project([...events,checkpoint(5,revised)]);
  assert.deepEqual(latest.guide.missing,[1]);
  assert.deepEqual(all(latest)[1].scores,[5,0,5]);
  assert.deepEqual(all(x)[1].scores,[5,5,null]);
  first(revised).state='active';
  assert.match(validate(revised,events)[0],/retired/);
  assert.deepEqual(prior,old);
});

test('metadata cannot retire a request; dispositions remain audited across revisions',()=>{
  const events=[...prior,say(3,2,'Thanks')];
  const doc=change((r,d)=>{
    d.turns.push('P2');d.dispositions.P2='Acknowledgement';
    r.state='withdrawn';r.reason='P2';
  });
  assert.ok(validate(doc,events).length);
  first(doc).state='active';delete first(doc).reason;
  assert.deepEqual(validate(doc,events),[]);
  events.push(checkpoint(4,doc));
  const x=project(events);
  assert.equal(x.coverage.excluded,1);
  assert.equal(x.coverage.reviewed,2);
  assert.equal(x.guide.ready,true);
  assert.ok(validate(review(),events).length);
  const losing=structuredClone(doc);
  delete losing.dispositions.P2;
  assert.match(validate(losing,events)[0],/Unaccounted reference/);
});

test('invalid source position, duplicate ID, and untrusted review never erase prior material',()=>{
  for(const phrase of [{n:0,a:0,b:1},{n:1,a:0,b:1},{n:2,a:0,b:50},{n:2,a:-1,b:8},{n:2,a:1,b:0}]){
    const e=say(3,2,'abcdefgh'); e.o.phrases=[phrase];
    const x=project([...prior,e]);
    assert.equal(x.guide.ready,false);
    assert.ok(x.issues.length);
    assert.equal(first(x).sources[0].text,one.o.text);
  }
  for(const doc of [null,[],{},false,1,'review']){
    assert.ok(validate(doc,prior).length);
    const x=project([...prior,checkpoint(3,doc)]);
    assert.equal(x.guide.ready,false);
    assert.equal(x.reviewEvent,2);
    assert.equal(first(x).sources[0].text,one.o.text);
  }
});

test('append-only sources handle a long tool history and repeated edits without duplicate tactics',()=>{
  const events=[one,op(2,'place','save',{said:['1-99'],meant:[1]})];
  for(let i=0;i<5000;i++){
    events.push(event(i+3,{op:'note',text:'Ignored output'},'worker','tool'));
  }
  events.push(op(5003,'arrive','save'),checkpoint(5004,review()));
  const x=project(events);
  assert.equal(x.guide.ready,true);
  assert.equal(first(x).tactics.length,1);
  assert.equal(x.reviewEvent,5004);
  assert.equal(x.coverage.total,1);
  assert.equal(JSON.stringify(x).includes('Ignored'),false);
});
