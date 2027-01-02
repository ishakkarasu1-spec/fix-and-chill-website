(()=>{
'use strict'
const el=id=>document.getElementById(id)
let token=FC_FORMAT.token(location.hash.slice(1))
if(location.hash)history.replaceState(null,'',location.pathname)
window.addEventListener('hashchange',()=>{if(location.hash)location.reload()})
function render(r){
 const parts=FC_FORMAT.device(r.device)
 const model=parts.device.trim().match(/^(?:apple\s+)?(?:iphone\s*)?(\d{1,2})\s*(pm|pro\s*max|pro|plus|mini)$/i)
 el('device').textContent=model?'Apple iPhone '+model[1]+' '+({pm:'Pro Max',promax:'Pro Max',pro:'Pro',mini:'mini',plus:'Plus'}[model[2].toLowerCase().replace(/\s/g,'')]):parts.device
 el('repair').textContent=/^battery$/i.test(parts.repair)?(r.genuine_apple?'Genuine Apple ':'')+'Battery Replacement':parts.repair
 el('ticket').textContent=r.ticket_number
 const done=['Repair Completed','Repair Finished','Delivered'].includes(r.status)
 const closed=['Cancelled','Refunded'].includes(r.status)
 const shipping=['Item Ordered','Item Shipped','Item Received']
 const order=r.special_order||shipping.includes(r.status)||r.status==='Waiting for Part'
 const confirmed=!!r.appointment
 const labels={'Item Ordered':'Part Ordered','Item Shipped':'Part Shipped','Item Received':'Part Received',Booked:confirmed?'Appointment Confirmed':'Repair Request Received'}
 const current=done?'Repair Done':labels[r.status]||r.status
 const paid=r.payment==='Paid in Full'
 el('status').textContent=current+(done&&paid?' & Paid in Full':'')
 el('payment').hidden=!r.payment||done&&paid
 el('payment').textContent=r.payment?'Payment · '+r.payment:''
 const steps=el('steps')
 steps.replaceChildren()
 const stages=['Repair Request Received']
 if(order){
 if(r.status==='Waiting for Part')stages.push('Waiting for Part')
 stages.push('Part Ordered','Part Shipped','Part Received')
 }
 if(r.status==='Appointment Pending'||r.status==='Repair Request Received')stages.push('Appointment Pending')
 stages.push('Appointment Confirmed','On My Way','Arrived')
 if(r.status==='Device Received')stages.push('Device Received')
 stages.push('In Repair')
 if(r.status==='Ready for Pickup')stages.push('Ready for Pickup')
 stages.push('Repair Done')
 const index=stages.indexOf(current)
 if(!closed)stages.forEach((s,i)=>{
 const li=document.createElement('li')
 li.textContent=s
 const visit=s==='Appointment Confirmed'||s==='On My Way'||s==='Arrived'
 if(i<=index&&(!visit||confirmed||s===current))li.className='active'
 if(i===index)li.setAttribute('aria-current','step')
 steps.append(li)
 })
 steps.hidden=closed
 const when=confirmed?new Date(r.appointment).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET':''
 const info=[]
 if(r.part_reserved&&!closed&&!done)info.push('Part reserved for your repair.')
 if(!closed&&!done&&r.status!=='Ready for Pickup'){
 if(confirmed)info.push('Appointment · '+when)
 else if(r.status==='Repair Request Received')info.push('Appointment not confirmed yet.'+(r.estimated_completion==='Diagnostic Required'?' Diagnostic Required. We’ll check the issue before recommending a repair.':''))
 else if(r.status==='Appointment Pending')info.push('Your previous appointment was removed. We’ll confirm a new time with you.')
 else if(r.status==='Item Received')info.push('Your part has arrived. We’ll contact you to confirm your appointment.')
 else if(order&&current!=='In Repair'&&current!=='On My Way'&&current!=='Arrived'&&current!=='Device Received')info.push('Appointment pending. We’ll contact you once your part arrives.')
 else if(r.status==='Booked')info.push('Appointment pending. Your technician will confirm the time.')
 if(r.estimated_completion&&r.estimated_completion!=='Diagnostic Required')info.push('Estimated completion · '+r.estimated_completion)
 }
 el('estimate').hidden=!info.length
 el('estimate').textContent=info.join('\n')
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
 const res=await fetch(FC_CLOUD.projectUrl+'/rest/v1/rpc/fc_track_progress_v3',{method:'POST',headers:{apikey:FC_CLOUD.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({p_token:token}),cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})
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
