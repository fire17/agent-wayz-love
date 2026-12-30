'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../agentwayz/page/love-lanes.js'),'utf8');
const load=(wasm=WebAssembly)=>{
  const ctx={WebAssembly:wasm,atob};
  vm.runInNewContext(source,ctx);
  return ctx.LoveRoads;
};
const runtime=load(),engine=runtime.get();
const grades=[0,1,2,3,4,5,null,'na'];
function fixture(counts){
  let i=0;
  return {batches:counts.map((n,j)=>({id:String(j),name:'Region '+j,items:Array.from({length:n},()=>{
    const k=i++;
    return {id:'row-'+k,state:'active',refs:['P'+(k+1)],scores:[0,1,2].map(z=>grades[(k+z)%8]),ask:'ניסוי '+k};
  }).reverse()}))};
}
function options(w,h,z=1,sample=false,numbers=false){
  return {w,z,sample,numbers,ox:w/2,oy:h/2,v:engine.space({w,h,bar:66,dx:520,anchorX:0,workHeight:1200,scale:.25})};
}
test('compile only on first use and retain the engine',()=>{
  assert.ok(engine);assert.equal(engine,runtime.get());
  assert.equal(load(null).get(),null);
});
test('palette covers scored, unknown and inapplicable values',()=>{
  assert.deepEqual(grades.map(engine.tint),['#e24b52','#ef8234','#ebba1b','#11a576','#2d79e5','#8650d7','#98a9be','#98a9be']);
});
test('every projected center resolves to its own request, including crowded demos',()=>{
  for(const [w,h] of [[320,660],[390,844],[680,730],[681,733],[844,390],[1112,974],[1440,900]]){
    for(const sample of [false,true])for(const z of [.57,1,2.1,4]){
      const scene=engine.project(fixture([13,4,10]),options(w,h,z,sample));
      assert.equal(scene.pins.length,27);
      scene.pins.forEach((p,i)=>{
        assert.equal(p.id,'row-'+i);
        assert.equal(scene.hit(p.sx,p.sy).id,p.id);
        assert.equal(p.lanes.length,3);
        assert.ok(p.width>0&&p.height>0);
      });
    }
  }
});
test('earlier views remain accurate after a larger layout and a language change',()=>{
  const a=engine.project(fixture([2]),options(680,700)),p=a.pins[1];
  const b=engine.project(fixture([60,80]),{...options(1024,768),query:'ניסוי 135'});
  assert.equal(b.pins.filter(x=>x.match).length,1);
  assert.equal(a.hit(p.sx,p.sy)?.id,p.id);
  assert.equal(a.hit(-200,-200),null);
});
test('numeric key marks unknown separately and never promotes a score',()=>{
  const data=fixture([8]),before=JSON.stringify(data);
  const pins=engine.project(data,options(1112,974,1,false,true)).pins;
  assert.deepEqual(Array.from(pins,p=>p.lanes[0].label.text),['0','1','2','3','4','5','?','–']);
  assert.equal(JSON.stringify(data),before);
});
test('empty and over-capacity layouts are explicit',()=>{
  assert.equal(engine.project(fixture([]),options(390,844)).pins.length,0);
  assert.throws(()=>engine.project(fixture([4097]),options(390,844)),/4,096/);
  assert.throws(()=>engine.project(fixture([2]),options(390,844,NaN)),/finite/);
});

test('opt-in inspector gets only export indices and releases its sole listener',()=>{
  const seen=[], input=fixture([3,12,12]),opts=options(1112,974);
  const baseline=engine.project(input,opts);
  const off=engine.observe((...args)=>seen.push(args));
  try{
    assert.equal(typeof off,'function');
    assert.equal(engine.observe(()=>{}),null);
    const plan=engine.project(input,opts);
    assert.deepEqual(plan.pins,baseline.pins);
    const p=plan.pins[0];
    assert.equal(plan.hit(p.sx,p.sy)?.id,p.id);
    assert.ok(seen.every(a=>a.length===1 && Number.isInteger(a[0])&&a[0]>=0&&a[0]<5));
    assert.deepEqual([1,2,3,4].map(i=>seen.filter(a=>a[0]===i).length),[1,81,162,1]);
  }finally{off?.()}
  const n=seen.length;
  let count=0;
  const reset=engine.observe(()=>{count++;throw Error('test a detached observer')});
  off();
  assert.deepEqual(engine.project(input,opts).pins,baseline.pins);
  reset();
  assert.equal(count,1);
  assert.equal(seen.length,n);
});
