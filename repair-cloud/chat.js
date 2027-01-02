(()=>{
const $=id=>document.getElementById(id),book=$('book'),talk=$('talk'),key='fc.chat.v1'
let session=JSON.parse(sessionStorage.getItem(key)||'null'),busy=false,last='',choices=[]
async function api(op,p={}){
 const r=await fetch(FC_CLOUD.projectUrl+'/functions/v1/repair-chat',{method:'POST',headers:{'Content-Type':'application/json',apikey:FC_CLOUD.publishableKey},body:JSON.stringify({...session,op,...p}),signal:AbortSignal.timeout(35000)})
 if(!r.ok)throw Error()
 return r.json()
}
async function run(op,p={}){
 if(busy||(!session&&op==='read'))return
 busy=true
 if(op!=='read')$('error').textContent='Sending…'
 try{
 if(!session){session=await api('start');sessionStorage.setItem(key,JSON.stringify(session))}
 const d=await api(op,p)
 if(op==='intake'&&d.ticket){
 $('requestPanel').hidden=true
 $('savedRequest').textContent='Repair Request Received · '+d.ticket+' · Appointment not confirmed yet. '
 if(/^[0-9a-f]{64}$/i.test(d.tracking)){
 const a=document.createElement('a');a.href='/t/#'+d.tracking;a.textContent='Open and save your private tracking link';a.target='_blank';a.rel='noopener';$('savedRequest').append(a)
 }
 }
 if(d.refer){$('error').textContent='This time requires technician review. Daily starts are 9:30 AM–6 PM ET. Tap Talk to a technician or call 302-727-3842. No booking was made.';return}
 if(op==='send'&&talk.elements.message.value===p.text)talk.reset()
 if(op!=='read')$('error').textContent=d.warning?'Saved. Phone alert unconfirmed. Please call if urgent.':''
 $('mode').textContent={AI:'AI assistant',Waiting:'Waiting for a technician',Technician:'Technician chat'}[d.mode]
 const current=JSON.stringify([d.messages,d.state,d.revision,d.offers])
 if(current!==last){
 const log=$('log')
 log.replaceChildren(...d.messages.map(m=>{const b=document.createElement('p');b.dataset.by=m.by;b.textContent=m.by+' · '+m.text;return b}))
 log.scrollTop=log.scrollHeight
 choices=d.offers
 book.hidden=!!d.state||!choices.length
 book.elements.choice.replaceChildren(...choices.map((r,i)=>new Option([r.model,r.part,r.quality,'$'+(r.cents/100).toFixed(2)].join(' · '),i)))
 const status=$('status')
 status.textContent=d.state?d.state+' · '+new Date(d.proposal||d.slot).toLocaleString():''
 if(d.state==='Proposed')for(const action of ['accept','decline']){
 const b=document.createElement('button');b.textContent=action==='accept'?'Accept time for technician approval':'Decline';b.onclick=()=>run(action,{revision:d.revision});status.append(b)}
 last=current
 }
 }catch{$('error').textContent='Could not verify updates. Check your connection, time and availability, or call us.'}finally{busy=false}
}
talk.onsubmit=e=>{e.preventDefault();run('send',{text:talk.elements.message.value})}
$('find').onclick=async()=>{
 const f=book.elements,r=choices[f.choice.value],out=$('times')
 if(!f.address.reportValidity())return
 out.textContent='Checking…'
 try{
 const d=await api('times',{address:f.address.value,job:r.model+' '+r.part,slot:f.slot.value?new Date(f.slot.value).toISOString():new Date().toISOString()})
 out.textContent=d.times.length?(d.traffic?'Google Maps · traffic estimate':'Town estimate · no live traffic')+' · local time · technician approval required':'No estimate. Request a technician review.'
 for(const t of d.times){
 const b=document.createElement('button'),date=new Date(t)
 b.type='button';b.textContent=date.toLocaleString()
 b.onclick=()=>{f.slot.value=new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,16)}
 out.append(b)
 }
 }catch{out.textContent='Unable to check travel. Please call.'}
}
book.onsubmit=e=>{e.preventDefault();const f=book.elements,r=choices[f.choice.value];run('book',{sku:r.sku,cents:r.cents,agreed:true,address:f.address.value,phone:f.phone.value,customer:f.customer.value,slot:new Date(f.slot.value).toISOString()})}
$('requestForm').onsubmit=e=>{
 e.preventDefault()
 if(busy){$('error').textContent='Checking chat. Please try again in a moment.';return}
 run('intake',{...Object.fromEntries(new FormData(e.target)),agreed:true})
}
$('human').onclick=()=>run('human')
$('reset').onclick=()=>{if(!session||confirm('Lose access to this chat and appointment updates?')){sessionStorage.removeItem(key);location.reload()}}
run('read');setInterval(()=>{if(!document.hidden)run('read')},7000)
})()
