(()=>{
'use strict'
const el=id=>document.getElementById(id)
let token=FC_FORMAT.token(location.hash.slice(1))
if(location.hash)history.replaceState(null,'',location.pathname)
window.addEventListener('hashchange',()=>{if(location.hash)location.reload()})
function render(r){
 const parts=FC_FORMAT.device(r.device)
 el('device').textContent=parts.device
 el('repair').textContent=parts.repair
 el('ticket').textContent=r.ticket_number
 const done=['Repair Completed','Repair Finished','Delivered'].includes(r.status)
 const closed=['Cancelled','Refunded'].includes(r.status)
 const waiting=['Item Ordered','Waiting for Part','Item Shipped','Item Received'].includes(r.status)
 const label=done?'Repair Done'+(r.payment==='Paid'?' & Paid':r.payment?' · '+r.payment:''):r.status
 el('status').textContent=label
 const steps=el('steps')
 steps.replaceChildren()
 const stages=['Booked',waiting?'Parts':'Device received','In repair','Done']
 const index=done||r.status==='Ready for Pickup'?3:r.status==='In Repair'?2:waiting||r.status==='Device Received'?1:0
 if(!closed)stages.forEach((s,i)=>{
 const li=document.createElement('li')
 li.textContent=s
 if(i<=index)li.className='active'
 if(i===index)li.setAttribute('aria-current','step')
 steps.append(li)
 })
 steps.hidden=closed
 el('estimate').hidden=done||closed||r.status==='Ready for Pickup'
 el('estimate').textContent='Estimated completion · '+(r.estimated_completion||'Your technician will confirm the timing.')
 el('note').textContent=r.public_message||(done?'Thank you for choosing Fix & Chill.':'')
 el('updated').textContent='Updated '+new Date(r.updated_at).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET'
 el('result').hidden=false
 el('message').textContent=''
}
async function check(){
 if(!token){el('message').textContent='Please enter the complete link or code.';return}
 el('lookup').hidden=true
 el('refresh').disabled=true
 el('message').textContent='Checking repair status…'
 try{
 const res=await fetch(FC_CLOUD.projectUrl+'/rest/v1/rpc/fc_track_progress',{method:'POST',headers:{apikey:FC_CLOUD.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({p_token:token}),cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})
 if(!res.ok)throw Error()
 const [r]=await res.json()
 if(!r){
 el('message').textContent='This link is invalid or expired. Contact your technician for a new link.'
 el('result').hidden=true;el('lookup').hidden=false;token='';return
 }
 render(r)
 }catch{
 el('message').textContent='Unable to check your repair. Please try again.'
 el('lookup').hidden=false;el('result').hidden=true
 }finally{el('refresh').disabled=false}
}
el('lookup').onsubmit=e=>{e.preventDefault();token=FC_FORMAT.token(el('code').value);el('code').value='';check()}
el('refresh').onclick=check
if(token)check()
})()
