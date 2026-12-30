// Use graphAt and the live motion controller. Only the canvas is a test double.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(require.resolve('../agentwayz/page/'+name+'.js'),'utf8');

const drive=fs.readFileSync(require.resolve('../love/love.js'),'utf8')
  .replace('__MODULE__',fs.readFileSync(require.resolve('../love/drive.wasm')).toString('base64'));

function scene() {
  const reduced={matches:false}, realm=vm.createContext({atob,matchMedia:()=>reduced});
  vm.runInContext(drive+';\n'+source('story')+'\n'+source('request-motion'),realm);
  const {graphAt,RequestMotion:m}=realm;
  const log=[], spots=new Map([['destination',{x:400,y:80}],['one',{x:400,y:80}],['two',{x:400,y:80}]]);
  const pos=new Map([['destination',{x:400,y:80}],['one',{x:0,y:40}],['two',{x:20,y:40}]]);
  const drops=new Map(),S={now:0,story:{id:'map',board:true},base:'streets',L:{spots},cam:{screen:(x,y)=>[x,y]}};
  const arcs=[];
  const ctx=new Proxy({arc:(...v)=>arcs.push(v)}, {get:(o,k)=>o[k]??(()=>{})});
  function apply(...items){
    for(const o of items){log.push({o});if(o.op==='drop')drops.set(o.id,1)}
    S.g=graphAt(log,log.length);
  }
  function at(t,live=true){
    S.now=t;arcs.length=0;
    m.track(S,pos,live);m.move(S,pos,drops);m.draw(ctx,S);
    return arcs.slice();
  }
  apply({op:'area',id:'a',title:'Exports'},{op:'place',id:'destination',in:'a',said:[3]},
        {op:'place',id:'one',draft:true,said:[1]},{op:'place',id:'two',draft:true,said:[2]});
  assert.deepEqual(at(0),[]);
  return {pos,S,drops,apply,at,reduced};
}
const file={op:'change',id:'one',in:'a'};
test('a renamed or completed stop waits until actually filed, then travels to the layout position',()=>{
  const {apply,at,pos}=scene();
  apply({op:'change',id:'one',title:'Download'},{op:'arrive',id:'one'});
  assert.deepEqual(at(0),[]);
  apply(file);at(0);
  assert.equal(at(.52).length,1);
  assert.equal(pos.get('one').x,200);
  at(1.04);assert.deepEqual(pos.get('one'),{x:400,y:80});
  assert.deepEqual(at(1.5),[]);
});
test('a true dependency grows a new junction',()=>{
  const {apply,at}=scene();
  apply({op:'change',id:'one',after:['destination']});at(0);
  const arcs=at(.7);
  assert.equal(arcs.length,2);
  assert.deepEqual(arcs[0].slice(0,2),[400,80]);
});
test('two distinct points can merge only by a unique source transfer',()=>{
  const {apply,at,drops}=scene();
  apply({op:'change',id:'destination',said:[1,2,3]},{op:'drop',id:'one'},{op:'drop',id:'two'});
  at(0);assert.equal(drops.size,0);
  const dots=at(.48);
  assert.equal(dots.length,2);assert.notEqual(dots[0][0],dots[1][0]);
  const end=at(1.2);assert.equal(end.length,4);
  for(const dot of end)assert.deepEqual(dot.slice(0,2),[400,80]);
});
test('only a recorded aside shrinks, an ambiguous source keeps the default drop',()=>{
  const {apply,at,drops}=scene();
  apply({op:'aside',at:[1]},{op:'change',id:'destination',said:[2,3]},
        {op:'place',id:'duplicate',in:'a',said:[2]},{op:'drop',id:'one'},{op:'drop',id:'two'});
  const start=at(0);
  assert.equal(start.length,1);assert.equal(drops.has('one'),false);assert.equal(drops.has('two'),true);
  assert.ok(at(.65)[0][2]<start[0][2]);assert.deepEqual(at(2),[]);
});
for(const mode of ['reduce','replay','new drive','different world','another sheet','ended']){
  test('do not invent a transfer on '+mode,()=>{
    const {apply,at,S,reduced}=scene();
    if(mode==='reduce')reduced.matches=true;
    if(mode==='new drive')S.story.id='next';
    if(mode==='different world')S.base='another';
    if(mode==='ended')S.story.ended=true;
    apply(mode==='another sheet'?{...file,map:'m2'}:file);
    assert.deepEqual(at(0,mode!=='replay'),[]);
    assert.deepEqual(at(.6),[]);
  });
}
