/* Task controls for the private example board. Love owns the policy and journal.
   A rendered action captures exactly the revision, title and actor it refers to. */
'use strict'
;(() => {
 const map='own-00000000000000000002'
 const nav=document.getElementById('wayz-nav')
 if(!nav||!window.LIVE)return
 const local=document.createElement('button')
 local.id='unity-open';local.type='button';local.textContent='Tasks';local.setAttribute('aria-haspopup','dialog')
 const dialog=document.createElement('dialog')
 dialog.id='unity';dialog.setAttribute('aria-labelledby','unity-title')
 dialog.innerHTML=`<div class="u-head"><h2 id="unity-title">Local tasks</h2><button type="button" id="unity-close" aria-label="Close tasks">×</button></div>
 <p>These examples stay on this Mac. You play each role. No agents run or send messages.</p>
 <form id="unity-form"><label class="u-text">New task<input id="unity-new" maxlength="180" dir="auto" placeholder="Describe the next stop" autofocus required autocomplete="off"></label>
 <div class="u-line"><select id="unity-who" aria-label="Assigned to"><option>Ada</option><option>Ben</option></select>
 <label><input type="checkbox" id="unity-gate">Ask first</label><button class="u-primary" type="submit">Add</button></div></form>
 <div class="u-line u-summary"><span id="unity-count"></span><button type="button" id="unity-refresh">Refresh</button></div>
 <div id="unity-feedback" role="status"></div><div id="unity-items"></div>
 <div class="u-footer"><a target="_blank" rel="noopener" href="/compare">Compare engines ↗</a><a target="_blank" rel="noopener" href="/inspect">Native Lens ↗</a></div>`
 document.body.append(dialog)
 nav.append(local)
 const find=id=>dialog.querySelector('#unity-'+id)
 const labels={open:'Ready',drive:'Working',step:'Working',wait:'Paused',block:'Blocked',arrive:'Finished'}
 const verbs={yes:'Approve',no:'Decline',drive:'Start',step:'Add note',wait:'Pause',block:'Block',arrive:'Finish'}
 let book=null,busy=false,timer
 const status=t=>{find('feedback').textContent=t}
 const text=(tag,content)=>Object.assign(document.createElement(tag),{textContent:content,dir:'auto'})
 const drafts=new Map()
 function paint(){
   const active=document.activeElement,activeId=active?.closest('[data-item]')?.dataset.item,focusKey=active?.dataset?.key
   const tasks=Object.values(book.items).sort((a,b)=>Number(a.state==='arrive')-Number(b.state==='arrive')||Number(b.id.slice(1))-Number(a.id.slice(1)))
   const rev=book.rev
   const waiting=tasks.filter(item=>item.permit==='pending').length
   local.textContent=waiting?'Tasks · '+waiting:'Tasks'
   local.title=waiting?waiting+' awaiting your approval':'Local tasks'
   const rows=tasks.map(item=>{
     const row=document.createElement('section')
     row.dataset.item=item.id
     const title=text('h3',item.title)
     const state=item.permit==='pending'?'Needs approval':item.permit==='no'?'Declined':item.permit==='yes'&&item.state==='open'?'Approved':labels[item.state]
     row.append(title,text('small',item.who+' · '+state))
     if(item.text)row.append(text('p',item.text))
     if(item.actions.length){
       const actions=document.createElement('div');actions.className='u-line'
       const note=Object.assign(document.createElement('input'),{dir:'auto',placeholder:'Optional progress note',maxLength:180,value:drafts.get(item.id)||''})
       note.setAttribute('aria-label','Progress note for '+item.title);note.dataset.key='note'
       note.oninput=()=>drafts.set(item.id,note.value)
       if(item.actions.some(a=>a!=='yes'&&a!=='no'))row.append(note)
       for(const type of item.actions){
         const approval=type==='yes'||type==='no'
         const label=type==='no'&&item.permit==='yes'?'Revoke':type==='drive'&&item.state!=='open'?'Resume':verbs[type]
         const b=text('button',label);b.type='button';b.dataset.key=type
         if(['yes','drive','arrive'].includes(type))b.className='u-primary'
         b.onclick=()=>{
           if(type==='step'&&!note.value.trim()){status('Write the progress note first.');note.focus();return}
           transact({rev,type,id:item.id,who:approval?'you':item.who,read:item.title,text:approval?label:note.value.trim()||label})
         }
         actions.append(b)
       }
       row.append(actions)
     }
     return row
   })
   find('items').replaceChildren(...rows)
   find('count').textContent=tasks.filter(x=>x.state!=='arrive'&&x.permit!=='no').length+' open · Revision '+rev
   if(activeId){
     const row=rows.find(r=>r.dataset.item===activeId)
     const next=Array.from(row?.querySelectorAll('[data-key]')||[]).find(b=>b.dataset.key===focusKey)||row?.querySelector('button')||find('close')
     next.focus({preventScroll:true})
   }
 }
 async function post(message){
   const r=await fetch('/view?key='+window.LIVE,{method:'POST',body:JSON.stringify({action:'work',map,...message})})
   const data=await r.json()
   if(!r.ok)throw Object.assign(Error(data.error||'Local workspace is unavailable.'),{code:r.status})
   return data
 }
 async function refresh(){
   const next=await post({type:'read',rev:0})
   if(!book||next.rev>book.rev){book=next;paint()}
   return next
 }
 async function change(message){
   if(busy)throw Error('Wait for the previous change to finish.')
   busy=true;dialog.setAttribute('aria-busy','true')
   const pending=Array.from(dialog.querySelectorAll('#unity-items input,#unity-form input,#unity-form select,#unity-form button'))
   for(const control of pending)control.disabled=true
   try{
     await post(message)
     if(message.id)drafts.delete(message.id)
     try{await refresh();status('Saved on this Mac.')}catch{status('Saved. Refresh to check the new state.')}
   }catch(e){
     if(e.code===409)await refresh()
     throw e
   }finally{for(const control of pending)control.disabled=false;busy=false;dialog.removeAttribute('aria-busy')}
 }
 const report=e=>status(e.message)
 function transact(message){change(message).catch(report)}
 async function add(value,who='Ada',gate=false){
   const current=book||await refresh()
   await change({rev:current.rev,type:'task',who,text:value.trim(),gate})
   return {map,local:true}
 }
 async function review(path,body){
   if(path!=='yes'&&path!=='no')throw Error('This control requires the full Agent Wayz service.')
   const {id,read}=body
   const rev=app.story?.last
   if(!rev||!app.pinned||app.board!==map||!read?.title)throw Error('Review this task on the live board.')
   await change({rev,type:path,id,read:read.title,who:'you',text:path==='yes'?'Approve':'Decline'})
   return {}
 }
 function open(){
   dialog.showModal()
   status('');refresh().catch(report);find('new').focus()
 }
 local.onclick=open
 find('close').onclick=()=>dialog.close()
 find('refresh').onclick=()=>{status('');refresh().catch(report)}
 find('form').onsubmit=async e=>{
   e.preventDefault()
   const input=find('new')
   if(!input.value.trim()){input.focus();return}
   try{await add(input.value,find('who').value,find('gate').checked);input.value='';input.focus()}catch(e){report(e)}
 }
 function receive(rev){
   if(rev<=book?.rev)return
   clearTimeout(timer)
   timer=setTimeout(()=>{if(rev>(book?.rev||0))refresh().catch(report)},80)
 }
 window.Unity={open,add,review,receive}
})()
