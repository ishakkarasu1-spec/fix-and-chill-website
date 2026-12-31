(()=>{
const w=document.querySelector('#workspace'),panel=document.createElement('section')
panel.hidden=true
panel.innerHTML='<details><summary>Conversation history</summary><small>Latest 100 conversations · Filter by last message or conversation ID</small><input type="search" aria-label="Filter conversations" placeholder="Search recent conversations"><div id="chat-history"></div></details><a href="#appointments">Review appointment requests</a><p role="status"></p><select aria-label="Conversations" style="max-width:100%"></select><div id="conversation-log" style="max-height:45vh;overflow:auto;overflow-wrap:anywhere"></div><form><button type="button" value="take">Take over</button> <button type="button" value="resume">Resume AI</button><input required maxlength="1000" placeholder="Technician reply" aria-label="Technician reply"><button>Reply</button></form>'
w.prepend(panel)
const list=panel.querySelector('select'),log=panel.querySelector('#conversation-log'),form=panel.querySelector('form'),note=panel.querySelector('p'),input=form.querySelector('input')
const history=panel.querySelector('#chat-history'),filter=panel.querySelector('input[type=search]')
let recent=[]
function showHistory(){
 history.replaceChildren()
 for(const row of recent.filter(r=>(r.last+' '+r.id).toLowerCase().includes(filter.value.trim().toLowerCase()))){
 const b=document.createElement('button')
 b.className='secondary'
 b.textContent=[new Date(row.updated).toLocaleString(),row.mode,row.last.slice(0,80)].join(' · ')
 b.onclick=()=>{
 if(busy||input.value&&!confirm('Discard your unsent reply?'))return
 list.value=row.id;filter.closest('details').open=false;list.onchange()
 }
 history.append(b)
 }
 if(!history.children.length)history.textContent='No matches'
}
filter.oninput=showHistory
let busy=false,epoch=0
async function rpc(op,p={}){
 const token=await FC_SESSION.access()
 if(!token)throw Error()
 const r=await fetch(FC_CLOUD.projectUrl+'/rest/v1/rpc/fc_dialog',{method:'POST',headers:{apikey:FC_CLOUD.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op,p}),signal:AbortSignal.timeout(12000)})
 if(!r.ok)throw Error()
 return r.json()
}
async function update(op='list'){
 if(panel.hidden||busy)return
 const n=epoch,id=list.value
 busy=true;list.disabled=true
 try{
 if(op!=='list'){
 await rpc(op,{id,text:input.value})
 if(op==='reply')input.value=''
 }
 const rows=await rpc('list')
 if(n!==epoch)return
 recent=rows;showHistory()
 list.replaceChildren(...rows.map(x=>new Option(x.mode+' · '+x.id.slice(0,8)+' · '+x.last.slice(0,55),x.id)))
 if(rows.some(x=>x.id===id))list.value=id
 else if(id)input.value=''
 form.hidden=!list.value
 if(!list.value){note.textContent='No conversations';log.replaceChildren();return}
 const d=await rpc('read',{id:list.value})
 if(n!==epoch)return
 note.textContent=d.mode+' · '+(d.state||'No appointment')
 const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<30
 log.replaceChildren(...d.messages.map((x,pos)=>{const el=document.createElement('p');el.dataset.by=x.by;el.textContent=x.by+' · '+x.text;
 if(x.by==='Assistant'){
 const chat=list.value
 const q=d.messages.slice(0,pos).reverse().find(m=>m.by==='Customer')?.text||''
 const scrub=t=>t.replace(/\S+@\S+|(?:\d[ ().+-]*){7,}/g,'[remove]').trim()
 el.append(document.createElement('br'))
 for(const label of ['Good','Wrong','Correct & Teach','Save example']){
 const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label
 b.onclick=()=>{const rating=label==='Good'||label==='Wrong'
 const detail=rating?{chat,pos,good:label==='Good'}:{question:scrub(q).slice(0,220),answer:label==='Save example'?scrub(x.text).slice(0,500):'',kind:label==='Save example'?'Example':'Correction'}
 document.dispatchEvent(new CustomEvent(rating?'fc-rate':'fc-teach',{detail}))}
 el.append(' ',b)
 }
 }
 return el}))
 if(bottom)log.scrollTop=log.scrollHeight
 }catch{note.textContent='Could not sync. Check your session and refresh before retrying.'}
 finally{list.disabled=false;busy=false}
}
function route(){
 epoch++;panel.hidden=w.hidden||location.hash!=='#inbox'
 if(panel.hidden){recent=[];history.replaceChildren();filter.value='';list.replaceChildren();log.replaceChildren();input.value='';note.textContent=''}else update()
}
list.onchange=()=>{input.value='';log.replaceChildren();update()}
form.onsubmit=e=>{e.preventDefault();update('reply')}
for(const b of form.querySelectorAll('[type=button]'))b.onclick=()=>update(b.value)
new MutationObserver(route).observe(w,{attributes:true,attributeFilter:['hidden']})
addEventListener('hashchange',route);route();setInterval(()=>{if(!document.hidden)update()},7000)
})()