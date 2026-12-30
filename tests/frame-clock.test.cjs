'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')

// Exercise the production clock with a virtual display. The display only
// delivers requested frames. Wall time can pass without delivering any.
function fixture(){
  const source=fs.readFileSync(path.join(__dirname,'../agentwayz/page/app.js'),'utf8')
  const code=source.slice(source.indexOf('let before = performance.now();'),source.indexOf('function picture_(at)'))
  const callbacks=new Map(), timers=new Map(), listeners={}
  const listen=(event,handler)=>{listeners[event]=handler}
  const story={board:true,now:()=>time/1000}
  const app={story,pinned:true,playing:true,last:{story}}
  const document={hidden:false,addEventListener:listen},window={}
  let time=0,id=0,paints=0
  const clock=vm.runInNewContext(code+'\nmapClock',{
    app,document,window,frame(){},performance:{now:()=>time},addEventListener:listen,
    pinned:()=>app.pinned&&story.board,driveTimeline:{paint(){}},
    requestAnimationFrame:fn=>{callbacks.set(++id,fn);return id},
    cancelAnimationFrame:key=>callbacks.delete(key),
    setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:key=>timers.delete(key)
  })
  function frame(ms=8){
    assert.equal(callbacks.size,1)
    callbacks.clear()
    time+=ms
    if(clock.begin()){paints++;clock.next(time)}
  }
  clock.start()
  frame(400)
  function rest(ms){
    assert.equal(callbacks.size,0)
    assert.equal(timers.size,1)
    const [tick]=timers.values()
    timers.clear()
    time+=ms
    tick()
  }
  return {app,document,window,clock,callbacks,timers,listeners,frame,rest,paints:()=>paints}
}

test('rest, burst of input, hide, data during sleep, return',()=>{
  const {app,document,clock,callbacks,timers,listeners,frame}=fixture()
  assert.equal(callbacks.size,0)
  assert.equal(timers.size,1)
  for(let i=0;i<100;i++) listeners.pointermove()
  assert.equal(timers.size,0)
  assert.equal(callbacks.size,1)
  document.hidden=true
  listeners.visibilitychange()
  app.news=500
  clock.wake()
  assert.equal(callbacks.size+timers.size,0)
  document.hidden=false
  listeners.visibilitychange()
  frame()
  assert.equal(callbacks.size,0)
  assert.equal(timers.size,1)
})

test('120 Hz playback, camera and agent animation each retain every frame',()=>{
  const {app,callbacks,clock,frame,paints}=fixture()
  app.pinned=false
  clock.wake()
  for(let i=0;i<120;i++)frame(1000/120)
  assert.equal(paints(),121)
  app.pinned=true
  app.last.gliding=true
  frame()
  app.last.gliding=false
  app.last.moving=true
  frame()
  app.last.moving=false
  app.last.settling=true
  frame()
  app.last.settling=false
  frame()
  assert.equal(callbacks.size,0)
})

test('live labels advance cheaply, camera deadlines and receipt renewal request a paint',()=>{
  const {app,window,callbacks,rest,frame}=fixture()
  rest(1000)
  assert.equal(app.t,1.4)
  assert.equal(callbacks.size,0)
  window.director={due:()=>true}
  rest(1000)
  frame()
  window.director={due:()=>false}
  rest(10000)
  assert.equal(callbacks.size,1)
})

test('paused example has no idle work until the next user input',()=>{
  const {app,callbacks,timers,clock,frame,listeners}=fixture()
  app.story.board=false
  app.playing=false
  clock.wake()
  frame()
  assert.equal(timers.size+callbacks.size,0)
  listeners.keydown()
  assert.equal(callbacks.size,1)
})
