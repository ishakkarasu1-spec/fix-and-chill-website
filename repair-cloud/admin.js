(function(){
'use strict';
const $=s=>document.querySelector(s),cfg=window.FC_CLOUD;
const statuses=['Booked','Appointment Pending','Item Ordered','Item Shipped','Item Received','Waiting for Part','On My Way','Arrived','Device Received','In Repair','Ready for Pickup','Repair Finished','Repair Completed','Delivered','Cancelled','Refunded'];
const form=$('#ticket-form');let accessToken='',rows=[],editing=null,sourceId=null,localTickets=[],linkTicket='';
function note(s){$('#notice').textContent=s;}
const assistant=document.createElement('section')
assistant.hidden=true
assistant.innerHTML='<h2>AI Assistant · Technician preview</h2><p role="status"></p><form><label>Test message<input required maxlength="500" placeholder="My iPhone 15 Pro rings but the screen is black"></label><small>Use fictional messages only. Sending uses OpenAI credit. No booking or stock change.</small><br><button disabled>Send test</button></form><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>'
$('#reload').after(assistant)
const aiStatus=assistant.querySelector('p'),aiSend=assistant.querySelector('button'),aiInput=assistant.querySelector('input'),aiAnswer=assistant.querySelector('pre')
let assistantEpoch=0
async function callAssistant(body){
 const token=await FC_SESSION.access()
 if(!token)throw Error('Sign in again.')
 const response=await fetch(cfg.projectUrl+'/functions/v1/owner-repair-assistant',{method:'POST',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000),cache:'no-store'})
 if(!response.ok)throw Error('Cloud assistant HTTP '+response.status+'. Check owner access, inventory and API settings.')
 return response.json()
}
const center=document.createElement('div')
center.id='training'
center.innerHTML=`<div class="learn-nav"><button data-tab="library">Knowledge & rules</button><button data-tab="test">Test assistant</button><a href="#inbox">Conversation history →</a></div>
<div id="learn-library">
<p id="learn-stats"></p>
<details id="lesson-edit"><summary>+ New lesson</summary>
<form id="lesson-form">
<label>Category<select name="kind"><option>Business</option><option>Repair</option><option>Example</option><option>Rule</option><option>Correction</option></select></label>
<label>When should this answer apply?<input name="question" required minlength="2" maxlength="220" placeholder="Do I need to back up my phone?"></label>
<label>Customer-facing answer<textarea rows="4" required name="answer" minlength="2" maxlength="500" placeholder="Write the reply in English or translate a Turkish draft."></textarea></label>
<small>Remove personal information. Use general guidance only. Stock, prices, discounts and appointments stay under system control.</small>
<div><button type="button" class="secondary" id="translate-tip">Translate to English</button> <button>Save draft</button> <button type="button" class="secondary" id="forget-tip">Cancel</button></div>
</form></details>
<input id="lesson-filter" type="search" aria-label="Search lessons" placeholder="Search questions, answers or categories">
<div id="lessons"></div></div><p role="status" id="learn-note"></p>`
const testBox=document.createElement('div')
testBox.append(...assistant.children)
testBox.querySelector('h2').remove()
testBox.insertAdjacentHTML('afterbegin','<label>Test version<select id="test-version"></select></label>')
assistant.append(Object.assign(document.createElement('h2'),{textContent:'AI Training Center'}),center,testBox)
const learnForm=$('#lesson-form'),lf=learnForm.elements,versionList=$('#test-version'),editTip=$('#lesson-edit'),learnNote=$('#learn-note')
let lessonRows=[],lessonEdit=null,lessonEpoch=0
function tab(which){
 testBox.hidden=which!=='test';$('#learn-library').hidden=!testBox.hidden
 center.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('secondary',b.dataset.tab!==which))
}
center.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
function beginTip(row,seed){
 lessonEdit=row
 learnForm.reset()
 for(const [k,v] of Object.entries(row?.draft||seed||{}))lf[k].value=v
 editTip.open=!!(row||seed)
 editTip.querySelector('summary').textContent=row?'Edit lesson':'+ New lesson'
 if(editTip.open){lf.question.focus();editTip.scrollIntoView({block:'center'})}
}
$('#forget-tip').onclick=()=>beginTip(null)
function drawLessons(){
 const list=$('#lessons'),term=$('#lesson-filter').value.toLowerCase()
 list.replaceChildren()
 for(const r of lessonRows){
 const d=r.draft
 if(!Object.values(d).join(' ').toLowerCase().includes(term))continue
 const card=document.createElement('article');list.append(card)
 const changed=r.live&&JSON.stringify(r.live)!==JSON.stringify(d)
 const put=(tag,s)=>{const el=document.createElement(tag);el.textContent=s;card.append(el);return el}
 put('small',d.kind+' · '+(!r.live?'Draft':changed?'Draft · previous answer still live':'Published'))
 put('h3',d.question);put('p',d.answer)
 if(changed)put('p','Live: '+r.live.question+' — '+r.live.answer)
 const action=(s,fn)=>{const b=put('button',s);b.className='secondary';b.onclick=fn}
 action('Edit',()=>beginTip(r))
 action('Test',()=>{tab('test');versionList.value=r.id;aiInput.value=d.question;aiAnswer.textContent='';aiInput.focus()})
 const change=op=>{if(confirm(op+' this lesson? This changes customer replies.'))lessons({action:op.toLowerCase(),id:r.id,revision:r.revision})}
 if(!r.live||changed)action('Publish',()=>change('Publish'))
 if(r.live)action('Pause',()=>change('Pause'))
 action('Delete',()=>change('Delete'))
 }
 if(!list.children.length)list.textContent=term?'No matching lessons.':'Start with a common customer question. Save a draft, test it, then publish.'
}
$('#lesson-filter').oninput=drawLessons
async function lessons(p){
 const n=++lessonEpoch
 learnNote.textContent='Loading…'
 try{
 const data=await api('/rest/v1/rpc/fc_lessons','POST',{p})
 if(n!==lessonEpoch||assistant.hidden)return
 lessonRows=data.rows||[]
 versionList.replaceChildren(new Option('Published answers',''),...lessonRows.map(r=>new Option('Draft · '+r.draft.question,r.id)))
 $('#learn-stats').textContent=lessonRows.filter(r=>r.live).length+' published · '+(data.good||0)+' good replies · '+(data.bad||0)+' flagged replies'
 drawLessons()
 if(p.action!=='list')beginTip(null)
 learnNote.textContent=p.action==='save'?'Draft saved. Test before publishing.':p.action==='list'?'':'Updated.'
 }catch{if(n===lessonEpoch)learnNote.textContent='Could not confirm the change. Reload before retrying.'}
}
learnForm.onsubmit=e=>{
 e.preventDefault()
 const d=Object.fromEntries(new FormData(learnForm))
 if(restrictedReply(d.answer)){alert('Remove private details, links, prices, discounts or promises about stock and appointments.');return}
 lessons({...d,action:'save',id:lessonEdit?.id,revision:lessonEdit?.revision})
}
$('#translate-tip').onclick=async e=>{
 const text=lf.answer.value,n=lessonEpoch
 if(!text.trim())return
 e.target.disabled=true
 try{const result=await callAssistant({action:'english',text});if(n===lessonEpoch&&text===lf.answer.value)lf.answer.value=result.text}
 catch{learnNote.textContent='Translation unavailable. Your draft is unchanged.'}finally{e.target.disabled=false}
}
let teachSeed=null
document.addEventListener('fc-teach',e=>{teachSeed=e.detail;location.hash='#assistant'})
document.addEventListener('fc-rate',async e=>{
 const {chat,pos,good}=e.detail
 try{await api('/rest/v1/rpc/fc_lessons','POST',{p:{action:'rate',chat,pos,good}});alert('Feedback saved. Only published lessons affect answers.')}catch{alert('Could not save feedback.')}
})
function openLearning(){
 lessonEpoch++;lessonRows=[];$('#lessons').replaceChildren();$('#learn-stats').textContent='';versionList.replaceChildren();$('#lesson-filter').value='';tab('library')
 beginTip(null)
 if(assistant.hidden){if($('#workspace').hidden)teachSeed=null;return}
 if(teachSeed){beginTip(null,teachSeed);teachSeed=null}
 lessons({action:'list'})
}
function restrictedReply(s){
 return /[$€£%]|\b(?:usd|dollars?|discount|indirim|in stock|out of stock|stokta|reserved|booked|confirmed|appointment is set|onaylandı|guaranteed|\d{1,2}(:\d\d)?\s*[ap]m)\b|https?:|@|(?:\d[ ().+-]*){7,}/i.test(s)
}

async function showAssistant(){
 const epoch=++assistantEpoch
 assistant.hidden=$('#workspace').hidden||location.hash!=='#assistant'
 aiInput.value=aiStatus.textContent=aiAnswer.textContent=''
 aiSend.disabled=true
 openLearning()
 if(assistant.hidden)return
 assistant.scrollIntoView()
 aiStatus.textContent='Checking cloud configuration…'
 try{
  const result=await callAssistant({action:'check'})
  if(epoch!==assistantEpoch)return
  aiSend.disabled=!result.keyConfigured
  aiStatus.textContent=result.keyConfigured?'Cloud inventory connected · Key configured · OpenAI response not tested yet':'Add OPENAI_API_KEY in Supabase Secrets, then reload.'
 }catch(e){if(epoch===assistantEpoch)aiStatus.textContent=e.message}
}
testBox.querySelector('form').onsubmit=async e=>{
 e.preventDefault()
 if(aiSend.disabled||!aiInput.value.trim())return
 const epoch=assistantEpoch
 aiSend.disabled=true
 aiStatus.textContent='Waiting for the cloud assistant…'
 aiAnswer.textContent=''
 try{
  const result=await callAssistant({messages:[aiInput.value.trim()],draftId:versionList.value})
  if(epoch!==assistantEpoch)return
  aiAnswer.textContent=result.text
  aiStatus.textContent=result.match?'Matched lesson · '+result.match:'System response · no lesson applied.'
 }catch(e){if(epoch===assistantEpoch)aiStatus.textContent=e.message}
 finally{if(epoch===assistantEpoch)aiSend.disabled=false}
}
new MutationObserver(showAssistant).observe($('#workspace'),{attributes:true,attributeFilter:['hidden']})
window.addEventListener('hashchange',showAssistant)
const booking=$('#approved-booking'),fields=booking.elements,feedback=$('#booking-result')
const calendar=$('#visits'),manual=$('#manual'),mf=manual.elements
const schedule=p=>p.directIntake?api('/rest/v1/rpc/fc_save_visit_request','POST',{p}):p.intake?api('/rest/v1/rpc/fc_schedule_intake','POST',{p}):['move','pause'].includes(p.action)?api('/rest/v1/rpc/fc_change_visit','POST',{p}):api(p.deposit&&p.stage==='save'?'/rest/v1/rpc/fc_initial_payment':'/rest/v1/rpc/fc_schedule','POST',{p})
mf.job.onchange=()=>{mf.minutes.value=[35,60,75,50,80,''][mf.job.selectedIndex]}
const eastern=x=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x))
const yyyy=d=>d.toISOString().slice(0,10)
const shift=(value,days)=>yyyy(new Date(Date.parse(value+'T00:00Z')+days*86400000))
let selected=eastern(Date.now()),month=selected.slice(0,7),blocks=[],allVisits=[],calendarEpoch=0
const off=$('#off-form').elements,offAPI=p=>api('/rest/v1/rpc/fc_time_off','POST',{p})
function drawMonth(){
 const grid=$('#month-grid'),start=new Date(month+'-01T00:00Z')
 $('#month-label').textContent=start.toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})
 grid.replaceChildren()
 for(const label of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']){const e=document.createElement('small');e.textContent=label;grid.append(e)}
 for(let i=0;i<start.getUTCDay();i++)grid.append(document.createElement('span'))
 for(let i=1;i<=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();i++){
 const date=month+'-'+String(i).padStart(2,'0'),b=document.createElement('button')
 const count=allVisits.filter(v=>eastern(v.starts)===date).length
 const blocked=blocks.some(v=>eastern(v.starts)<=date&&eastern(Date.parse(v.ends)-1)>=date)
 b.textContent=i
 b.setAttribute('aria-pressed',String(date===selected))
 b.setAttribute('aria-label',date+' · '+count+' visits'+(blocked?' · time off':''))
 if(blocked)b.className='timeoff'
 const tag=document.createElement('small');tag.textContent=[count||'',blocked?'Off':''].filter(Boolean).join(' ');b.append(tag)
 b.onclick=()=>{selected=date;showVisits();$("#day").scrollIntoView({block:"nearest"})}
 grid.append(b)
 }
 const list=$('#off-list');list.replaceChildren()
 for(const v of blocks){
 const row=document.createElement('p'),b=document.createElement('button')
 const fmt=x=>new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})
 row.textContent=fmt(v.starts)+' – '+fmt(v.ends)+' ET · '+v.existing+' existing visits '
 b.textContent='Reopen';b.className='secondary'
 b.onclick=()=>busy(b,async()=>{if(confirm('Reopen this time range?')){await offAPI({action:'open',id:v.id});await showVisits();$('#off-result').textContent='Time block removed.'}})
 row.append(b);list.append(row)
 }
}
function overlap(list,start,end){
 return list.find(v=>Date.parse(v.starts)<+fromET(end)&&Math.ceil(Date.parse(v.ends)/1800000)*1800000>+fromET(start))
}
function warning(v){
 return 'Active appointment · '+localET(v.starts).replace('T',' ')+' – '+localET(Math.ceil(Date.parse(v.ends)/1800000)*1800000).slice(11)+' ET (protected time). Choose another date or time.'
}
async function readAgain(fn){
 try{return await fn()}catch(err){
 if(!accessToken||$('#workspace').hidden)throw err
 await new Promise(resolve=>setTimeout(resolve,450))
 return fn()
 }
}
function halfHours(){
 const box=$('#half-hours')
 box.replaceChildren()
 if(!off.first.value)return
 const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
 const close=1080
 for(let m=570;m<close;m+=15){
  const b=document.createElement('button')
  b.type='button';b.className='secondary';b.textContent=fmt(m)+' – '+fmt(m+15)
  const clash=overlap(allVisits,off.first.value+'T'+fmt(m),off.first.value+'T'+fmt(m+15))
  if(clash){b.textContent+=' · Booked';b.title=warning(clash);b.style.background='#ffe3d9'}
  b.onclick=()=>{
   if(clash){alert(warning(clash));return}
   off.last.value=off.first.value;off.full.checked=false;$('#partial').hidden=false
   off.begin.value=fmt(m);off.until.value=fmt(m+15)
   $('#off-form').requestSubmit($('#off-form button:not([type=button])'))
  }
  box.append(b)
 }
}
function blockPanel(){
 off.first.value=off.last.value=selected
 halfHours()
 off.full.checked=true;$('#partial').hidden=true
 $('#off-result').textContent=''
}
$('#today-btn').onclick=()=>{selected=eastern(Date.now());month=selected.slice(0,7);showVisits()}
for(const [id,delta] of [['#prev-month',-1],['#next-month',1]])$(id).onclick=()=>{
 const d=new Date(month+'-01T00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);selected=yyyy(d);month=selected.slice(0,7);showVisits()
}
$('#date-job').onclick=()=>{choose('new');jobDate.value=selected;queueSlots()}
$('#date-off').onclick=()=>choose('block')
off.full.onchange=()=>{$('#partial').hidden=off.full.checked}
off.first.onchange=()=>{if(off.last.value<off.first.value)off.last.value=off.first.value;halfHours()}
$('#off-form').onsubmit=e=>{
 e.preventDefault()
 const out=$('#off-result')
 if(off.last.value<off.first.value||(!off.full.checked&&off.first.value===off.last.value&&off.begin.value>=off.until.value)){out.textContent='End must be later than start.';return}
 const start=off.first.value+'T'+(off.full.checked?'00:00':off.begin.value)
 const end=off.full.checked?shift(off.last.value,1)+'T00:00':off.last.value+'T'+off.until.value
 const clash=overlap(allVisits,start,end)
 if(clash){out.textContent=warning(clash);alert(out.textContent);return}
 if(!confirm('Block one continuous period from '+start.replace('T',' ')+' until '+end.replace('T',' ')+' ET? Existing appointments stay booked.'))return
 busy(e.submitter,async()=>{try{
 const current=await schedule({action:'list'})
 const conflict=overlap(current,start,end)
 if(conflict){allVisits=current;halfHours();out.textContent=warning(conflict);alert(out.textContent);return}
 await offAPI({action:'close',start,end});selected=off.first.value;month=selected.slice(0,7);await showVisits();out.textContent='Time blocked. Check existing visits below.'}catch(err){out.textContent=err.message==='Active appointment'?'Active appointment. Choose another date or time.':'Could not confirm. Refresh and check the dates.';alert(out.textContent)}})
}

function localET(t){return new Date(t).toLocaleString('sv-SE',{timeZone:'America/New_York'}).slice(0,16).replace(' ','T')}
function fromET(s){
 const u=Date.parse(s+'Z')
 if(!Number.isFinite(u))return new Date(NaN)
 return new Date(u+u-Date.parse(localET(u)+'Z'))
}
function completedVisits(date){
 return rows.filter(r=>finished(r.status)&&Number.isFinite(Date.parse(r.private_data?.appointment))&&eastern(r.private_data.appointment)===date)
 .sort((a,b)=>Date.parse(a.private_data.appointment)-Date.parse(b.private_data.appointment))
}
function showCompleted(root,visits){
 if(!visits.length)return
 const box=paymentLine(root,'section','')
 box.className='completed-visits'
 paymentLine(box,'strong','Completed visits · '+visits.length)
 for(const r of visits){
 const d=r.private_data
 paymentLine(box,'p',[new Date(d.appointment).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})+' ET',d.customer_name,r.device.replace('\nRepair: ',' / '),d.service_address,r.ticket_number,'Repair Done'].filter(Boolean).join(' · '))
 }
}
async function showVisits(){
 const epoch=++calendarEpoch
 calendar.hidden=$('#workspace').hidden||location.hash!=='#appointments'
 const day=$('#day')
 day.replaceChildren()
 if(calendar.hidden){allVisits=[];blocks=[];manual.reset();return}
 try{
 drawMonth()
 day.textContent=selected+' · Loading appointments…'
 const [vlist,blist]=await Promise.all([readAgain(()=>schedule({action:'list'})),readAgain(()=>offAPI({action:'list'})).catch(()=>null)])
 if(calendar.hidden||epoch!==calendarEpoch)return
 allVisits=vlist||[];blocks=blist||[];drawMonth();halfHours()
 const visits=allVisits.filter(v=>eastern(v.starts)===selected)
 day.textContent=selected+' · Active visits · '+visits.length
 if(!blist)day.append(' · Time off unavailable. Refresh before scheduling.')
 for(const v of visits){
 const row=document.createElement('p')
 row.textContent=[localET(v.starts).slice(11)+' – '+localET(Math.ceil(Date.parse(v.ends)/60000)*60000).slice(11)+' ET',v.name,v.job,v.location,v.drive+' min drive',v.phone].join(' · ')
 const ticket=rows.find(r=>r.status!=='Cancelled'&&(r.id===v.id||Date.parse(r.private_data?.appointment)===Date.parse(v.starts)&&r.private_data?.customer_name===v.name))
 if(ticket){
 const view=paymentLine(row,'button','Edit · '+ticket.ticket_number);view.type='button';view.onclick=()=>edit(ticket)
 }
 if(v.linked){visitButtons(row,{req:v.id,expected:v.starts},v.name);day.append(row);continue}
 const cancel=document.createElement('button')
 cancel.type='button';cancel.textContent='Cancel appointment'
 cancel.onclick=async()=>{
 if(!confirm('Remove this calendar block for '+v.name+'?'))return
 cancel.disabled=true
 try{await schedule({action:'cancel',req:v.id});document.dispatchEvent(new Event('fc-stock-changed'));await showVisits();await refresh();note('Calendar block removed.')}catch{note('Check calendar and inventory before retrying.');cancel.disabled=false}
 }
 row.append(' ',cancel);day.append(row)
 }
 showCompleted(day,completedVisits(selected))
 }catch(err){if(epoch!==calendarEpoch)return
 day.textContent=selected+' · Calendar unavailable. '+err.message
 const retry=paymentLine(day,'button','Retry calendar');retry.onclick=showVisits
 }
}
async function routeCheck(address,times,minutes){
 if(!address||!times?.length||!minutes)return null
 try{
 const r=await api('/functions/v1/repair-chat','POST',{op:'route',address,times,minutes})
 return r?.routes?.length===times.length?r.routes:null
 }catch{return null}
}
function visitButtons(root,ref,name){
 for(const pause of ref.expected?[false,true]:[false]){
 const button=paymentLine(root,'button',pause?'Cancel appointment only':ref.expected?'Reschedule':'Schedule appointment')
 button.type='button';button.className=pause?'secondary':''
 button.onclick=()=>busy(button,async()=>{
 try{
 if(pause){
 if(!confirm('Remove '+localET(ref.expected).replace('T',' ')+' ET for '+name+'? Keep the repair, payments and held parts.'))return
 await schedule({...ref,action:'pause'})
 }else{
 const dlg=document.createElement('dialog')
 dlg.innerHTML='<form method="dialog"><h2>Choose appointment</h2><p></p><label>Date · Eastern time<input name="day" type="date" required></label><label>Time · Eastern time<input name="start" type="time" min="09:30" step="900" required></label><button value="review">Review time</button><button value="back" formnovalidate>Back</button></form>'
 dlg.querySelector('p').textContent=name+(ref.expected?' · Current visit '+localET(ref.expected).replace('T',' ')+' ET. Kept until you confirm.':'')
 const f=dlg.querySelector('form').elements
 if(ref.intake){
 const label=document.createElement('label');label.innerHTML='Service address<input required maxlength="250" name="address">'
 f.day.parentElement.before(label);f.address.value=ref.address
 const duration=document.createElement('label');duration.innerHTML='Visit minutes<input name="duration" type="number" min="1" max="480" required>'
 label.after(duration)
 }
 f.day.min=eastern(Date.now());f.day.value=ref.expected?eastern(ref.expected):f.day.min
 document.body.append(dlg)
 await new Promise(resolve=>{dlg.onclose=resolve;dlg.showModal()})
 dlg.remove()
 if(dlg.returnValue!=='review')return
 const date=fromET(f.day.value+'T'+f.start.value)
 if(!(date>Date.now())||date.getTime()===Date.parse(ref.expected)){alert('Choose a different future time.');return}
 if(ref.intake){ref.address=f.address.value.trim();ref.minutes=Number(f.duration.value)}
 await plan({...ref,action:'move',appointment:date.toISOString()})
 selected=f.day.value;month=selected.slice(0,7)
 }
 if(editing)clear()
 await refresh();await showVisits()
 note(pause?'Appointment removed. Repair remains open.':'Appointment confirmed. Tracking updated.')
 }catch(err){if(!['Cancelled','Time off','Outside hours','Conflict'].includes(err.message))alert('Change not confirmed. Refresh records and check the calendar before retrying.')}
 })
 }
}
function ticketVisit(root,r){
 if(r.status==='Appointment Pending'&&r.private_data?.intake_kind&&!r.private_data.paused_visit){
 visitButtons(root,{ticket:r.id,intake:true,stamp:r.updated_at,address:r.private_data.service_address||''},r.ticket_number)
 return
 }
 const expected=balances.get(r.id)?.visit_at
 if((expected&&['Booked','On My Way'].includes(r.status))||r.private_data?.paused_visit&&r.status==='Appointment Pending')
 visitButtons(root,{ticket:r.id,expected:expected||null},r.ticket_number)
}
async function plan(p){
 const r=await schedule({...p,stage:'plan'})
 if(localET(r.slot).slice(11)>'18:00'){
 if(!confirm('Approve this after-hours appointment at '+localET(r.slot).replace('T',' ')+' ET?'))throw Error('Cancelled')
 p.owner_evening='yes'
 }
 const [trip]=await routeCheck(r.address,[r.slot],r.minutes)||[]
 const verified=trip&&trip.prev===r.prev&&trip.next===r.next
 const dialog=document.createElement('dialog')
 dialog.innerHTML='<form method="dialog"><h2>Review visit</h2><strong></strong><label>Service address<input name="address" required maxlength="250"></label><label>Repair minutes<input type="number" min="1" max="480" required name="minutes"></label><label><span></span><input type="number" min="0" max="600" required name="inbound"></label><label><span></span><input type="number" min="0" max="600" name="outbound"></label><small>Town estimates from OSRM / © OpenStreetMap contributors. Check traffic before confirming.</small><p><button value="save"></button><button class="secondary" value="back" formnovalidate>Back</button></p></form>'
 const f=dialog.querySelector('form').elements
 dialog.querySelector('strong').textContent=r.job+' · '+localET(r.slot).replace('T',' ')+' ET'+(p.customer_price!=null?' · $'+(p.customer_price/100).toFixed(2):'')
 dialog.querySelector('button').textContent={diagnostic:'Confirm diagnostic visit',move:'Confirm appointment',part:'Book & reserve',manual:'Block time',approve:'Approve & reserve',propose:'Propose time'}[p.action]
 if(p.discount)dialog.querySelector('strong').textContent+=' · Discount −'+money(p.discount.cents)
 if(p.deposit)dialog.querySelector('strong').textContent+=' · Received '+money(p.deposit)+' via '+p.method+' · Balance '+money(p.customer_price-p.deposit)
 f.address.value=r.address||'';f.address.readOnly=!!r.address
 f.minutes.value=r.minutes??''
 if(p.action==='move')f.minutes.readOnly=true
 if(verified){
 r.inbound=trip.before.minutes;r.outbound=trip.after?.minutes
 dialog.querySelector('small').textContent='Google Maps · Traffic estimate · '+trip.before.miles+' mi inbound'+(trip.cityStart?' from Salisbury center':'')+(trip.after?' · '+trip.after.miles+' mi onward':'')+(trip.fits?'':' · Travel conflict. Choose another time.')
 f.inbound.readOnly=f.outbound.readOnly=true
 f.minutes.readOnly=true
 if(!trip.fits)dialog.querySelector('button').disabled=true
 }
 if(!verified||!/^\s*\d+\s+\S+/.test(r.address||'')){
 const review=document.createElement('label'),ack=document.createElement('input')
 ack.type='checkbox';ack.required=true;ack.style.width='auto'
 review.append(ack,verified?' Town estimate only. I verified the exact destination and travel time.':' Live route unavailable. I checked the address and drive times manually.')
 dialog.querySelector('small').after(review)
 }
 f.inbound.value=r.inbound??''
 f.outbound.value=r.outbound??''
 f.outbound.required=!!r.next;f.outbound.parentElement.hidden=!r.next
 const spans=dialog.querySelectorAll('span')
 spans[0].textContent='Drive from '+r.from+' (minutes)'
 spans[1].textContent='Drive to '+r.to+' (minutes)'
 document.body.append(dialog)
 await new Promise(done=>{dialog.onclose=done;dialog.showModal()})
 dialog.remove()
 if(dialog.returnValue!=='save')throw Error('Cancelled')
 const address=f.address.value,minutes=Number(f.minutes.value),inbound=Number(f.inbound.value),outbound=Number(f.outbound.value)
 const x=await schedule({...p,address,minutes,inbound,outbound,prev:r.prev,next:r.next,stage:'save'})
 if(x.closed){alert('This time is blocked. Select another time.');throw Error('Time off')}
 if(x.refer){alert('Choose a quarter-hour start from 9:30 AM to 6 PM ET. Later visits require owner approval.');throw Error('Outside hours')}
 if(x.blocked){
 alert('Time conflict. Earliest arrival: '+new Date(x.earliest).toLocaleString()+(x.latest?' · Latest start before next visit: '+new Date(x.latest).toLocaleString():'')+'. Check a different time.')
 throw Error('Conflict')
 }
 showVisits()
 return x
}
manual.onsubmit=async e=>{
 e.preventDefault()
 const b=manual.querySelector('button'),out=$('#manual-info')
 b.disabled=true
 try{
 await plan({action:'manual',req:crypto.randomUUID(),...Object.fromEntries(new FormData(manual)),appointment:fromET(mf.slot.value).toISOString()})
 manual.reset();out.textContent='Visit saved. Time blocked for chat appointments.'
 }catch{out.textContent='Not confirmed. Check the schedule before retrying.'}finally{b.disabled=false}
}
new MutationObserver(showVisits).observe($('#workspace'),{attributes:true,attributeFilter:['hidden']})
window.addEventListener('hashchange',showVisits);showVisits()
const queue=document.createElement('section')
queue.id='pending'
calendar.before(queue)
const switcher=$('#switcher')
function choose(mode){
 if(mode==='block')blockPanel()
 $('#cloud-view').dataset.panel=mode
 calendar.querySelector('details').open=mode==='block'
 switcher.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
 if(mode==='new'){ensureDay();if(!fields.sku.value)$('#get-parts').click();else queueSlots()}
 if(mode==='list'){showVisits();pendingRequests()}
}
switcher.onclick=e=>{if(e.target.dataset.mode)choose(e.target.dataset.mode)}
let dashboardVersion=0
const money=c=>(c/100).toLocaleString('en-US',{style:'currency',currency:'USD'})
const payments=p=>api('/rest/v1/rpc/fc_checkout','POST',{p})
const finance=document.createElement('section')
$('#overview').append(finance)
const payDialog=document.createElement('dialog')
payDialog.style.cssText='width:min(520px,90vw);border:0;border-radius:16px;max-height:85vh;overflow:auto'
payDialog.id='payment-panel'
document.body.append(payDialog)
const payStyle=document.createElement('style')
payStyle.textContent=`
#payment-panel{overscroll-behavior:contain;overflow-wrap:anywhere;color:#123c40}
#payment-panel>strong{display:block;padding:12px;background:#e6f6ef;border-radius:10px}
#payment-panel details{margin-top:14px}
#payment-panel summary{padding:12px 0;cursor:pointer}
#payment-panel details p{border-top:1px solid #dce9e8;padding-top:10px}
#payment-panel details p button{display:block;margin:8px 0;width:100%}
#payment-panel>button:first-child{float:right;position:sticky;top:0;z-index:2}
@media(max-width:600px){
body:has(#payment-panel[open]){overflow:hidden}
#payment-panel{width:100%!important;max-width:100%;max-height:94dvh!important;margin:auto auto 0;padding:14px 16px max(22px,env(safe-area-inset-bottom));border-radius:18px 18px 0 0!important}
#payment-panel h2{font-size:18px;margin:8px 0 22px}
#payment-panel p{font-size:14px;line-height:1.45;margin:9px 0}
#payment-panel input,#payment-panel select,#payment-panel button{font-size:16px;min-height:44px;max-width:100%}
#payment-panel form button{width:100%}
#payment-panel details>div{max-height:none!important}
}`
document.head.append(payStyle)
function paymentLine(root,tag,value){
 const el=document.createElement(tag);el.textContent=value;root.append(el);return el
}
function receiptFile(main,filename){
 const canvas=document.createElement('canvas')
 canvas.width=1530;canvas.height=1980
 const ctx=canvas.getContext('2d')
 ctx.scale(2.5,2.5)
 ctx.fillStyle='white';ctx.fillRect(0,0,612,792)
 ctx.fillStyle='#14645e';ctx.fillRect(42,36,528,6)
 function draw(scale,paint){
 let y=60
 const font=(size,bold)=>{ctx.font=(bold?'bold ':'')+size*scale+'px Arial'}
 function text(value,x,width,size,bold=false,right=false,color='#16383b'){
 font(size,bold);ctx.fillStyle=color;ctx.textAlign=right?'right':'left'
 let line='',h=0
 for(const ch of value){
 if(line&&ctx.measureText(line+ch).width>width){if(paint)ctx.fillText(line,x,y+h);h+=size*1.25*scale;line=''}
 line+=ch
 }
 if(paint)ctx.fillText(line,x,y+h)
 return h
 }
 for(const el of main.children){
 const tag=el.tagName
 if(tag==='HR'){
 if(paint){ctx.fillStyle='#bacdca';ctx.fillRect(42,y-6,528,0.7)}
 y+=13*scale
 }else if(tag==='SECTION'||tag==='HEADER'){
 const head=tag==='HEADER'
 if(head)y+=10*scale
 y+=Math.max(text(el.firstChild.textContent,42,180,head?25:11,head),text(el.lastChild.textContent,570,332,head?13:11,true,true))
 y+=(head?27:20)*scale
 }else if(['P','SMALL','STRONG','H2'].includes(tag)){
 const amount=tag==='H2'
 if(amount)y+=9*scale
 y+=text(el.textContent,42,528,amount?25:tag==='SMALL'?10:12,amount||tag==='STRONG',false,amount?'#116a60':'#16383b')+(amount?29:20)*scale
 }
 }
 return y
 }
 let scale=1
 while(draw(scale,false)>765)scale*=0.94
 draw(scale,true)
 const jpg=atob(canvas.toDataURL('image/jpeg',0.96).split(',')[1])
 const page='q 612 0 0 792 0 0 cm /Image Do Q'
 let pdf='%PDF-1.4\n',offsets=[]
 function obj(value){offsets.push(pdf.length);pdf+=offsets.length+' 0 obj\n'+value+'\nendobj\n'}
 obj('<< /Type /Catalog /Pages 2 0 R >>')
 obj('<< /Type /Pages /Count 1 /Kids [3 0 R] >>')
 obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Image 4 0 R >> >> /Contents 5 0 R >>')
 obj('<< /Type /XObject /Subtype /Image /Width 1530 /Height 1980 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.length+' >>\nstream\n'+jpg+'\nendstream')
 obj('<< /Length '+page.length+' >>\nstream\n'+page+'\nendstream')
 const start=pdf.length
 pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF'
 return new File([Uint8Array.from(pdf,c=>c.charCodeAt(0))],filename,{type:'application/pdf'})
}
function receiptBreakdown(r,ticket,lines,items){
 const data=r?.private_data||{}
 const extra=Array.isArray(data.checkout_extras)?data.checkout_extras:[]
 const deal=data.discount
 const subtotal=ticket?.total==null?null:deal&&deal.original-deal.cents===ticket.total?deal.original:ticket.total
 const base=subtotal==null?null:subtotal-extra.reduce((a,x)=>a+x.cents,0)
 const repairs=lines.filter(l=>['used','held','restock','scrap'].includes(l.state)).map(l=>{
  const i=items.find(x=>x.sku===l.sku)
  const status={held:'Assigned',used:'Installed',restock:'Returned',scrap:'Returned'}[l.state]
  const name=i?[i.model,i.part,i.quality].filter(Boolean).join(' · '):'Part '+l.sku
  return {name,status,cents:data.part_prices?.[l.sku]}
 })
 const exact=repairs.length>0&&repairs.every(x=>Number.isSafeInteger(x.cents)&&x.cents>0)&&repairs.reduce((a,x)=>a+x.cents,0)===base
 return {extra,repairs,exact,base,subtotal}
}
async function printReceipt(entry,tickets){
 const ticket=tickets.find(t=>t.number===entry.ticket)
 const r=rows.find(t=>t.ticket_number===entry.ticket)
 const win=window.open('','_blank')
 if(!win){alert('Allow pop-ups to print a receipt.');return}
 win.opener=null
 const doc=win.document
 let lines=[],items=[],missing=false
 if(r){
  doc.body.textContent='Loading receipt…'
  try{
   lines=await api('/rest/v1/rpc/fc_ticket_part','POST',{t:r.id,op:'list',s:null,h:null,rev:null,approved:false})
   if(lines.length)items=await api('/rest/v1/rpc/fc_inventory_list','POST',{})
  }catch{missing=true}
  if(win.closed||win.document!==doc)return
  doc.body.replaceChildren()
 }
 const breakdown=receiptBreakdown(r,ticket,lines,items)
 doc.title='Fix & Chill '+entry.ticket+' receipt'
 const add=(parent,tag,label)=>{const el=doc.createElement(tag);el.textContent=label;parent.append(el);return el}
 add(doc.head,'style',`
 *{box-sizing:border-box}body{margin:0;background:#eef5f4;color:#122f33;font:15px/1.5 Arial,sans-serif}
 main{max-width:580px;margin:32px auto;padding:36px;background:white;border-top:7px solid #14645e}
 header,section{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
 h1,h2,p{margin:0}h1{font-size:29px;letter-spacing:-1px}h2{font-size:31px;color:#116a60}
 small{color:#496468}b{text-align:right;overflow-wrap:anywhere}hr{margin:21px 0;border:0;border-top:1px dashed #95aaa9}
 section{margin:7px 0;break-inside:avoid}section span{overflow-wrap:anywhere}h2+section{background:#e9f6f2;color:#11554e;padding:10px;border-radius:8px}strong{letter-spacing:1px;font-size:12px}button{background:#135855;color:white;padding:13px;border:0;border-radius:7px;width:100%;margin-top:24px}
 .actions{display:flex;gap:8px;flex-wrap:wrap}.actions button{flex:1 1 110px}button{cursor:pointer}form{margin-top:18px}input{display:block;width:100%;padding:10px;margin:8px 0;font:inherit}button:hover{background:#0a403c}
 @media print{button,form,.actions{display:none}body{background:white;font-size:11pt}main{padding:0;margin:auto;break-inside:avoid}}
 @media(max-width:450px){main{margin:0;padding:14px}header{display:block}body{font-size:14px}section span{min-width:35%}.actions button{margin-top:8px;min-height:48px}input{font-size:16px}}`)
 const main=add(doc.body,'main',''),head=add(main,'header','')
 add(head,'h1','Fix & Chill');add(head,'strong',entry.amount<0?'REFUND RECEIPT':'PAYMENT RECEIPT')
 add(main,'p','Mobile Phone Repair · 302-727-3842')
 add(main,'small','fixandchillphonerepair.com · fixandchill1@gmail.com')
 const line=(label,value)=>{const row=add(main,'section','');add(row,'span',label);add(row,'b',value)}
 const sep=()=>add(main,'hr','')
 sep()
 line('Receipt',entry.payment_id?'FC-'+entry.payment_id.slice(0,12).toUpperCase():entry.ticket+' / '+Date.parse(entry.date))
 line('Repair ticket',entry.ticket)
 line('Transaction date',new Date(entry.date).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}))
 if(r?.private_data?.customer_name)line('Customer',r.private_data.customer_name)
 if(r){
  const device=FC_FORMAT.device(r.device)
  line('Device',device.device)
  line('Repair status',statusLabel(r.status))
  sep();add(main,'strong','REPAIRS & PARTS')
  if(device.repair)line('Service',device.repair)
  if(missing)add(main,'small','Part details unavailable. Reopen this receipt to retry.')
  for(const item of breakdown.repairs)line(item.name,item.status+(breakdown.exact?' · '+money(item.cents):''))
  if(!breakdown.exact&&breakdown.base!=null&&breakdown.base>=0)line('Repair subtotal',money(breakdown.base))
  if(breakdown.extra.length){
   sep();add(main,'strong','ADDITIONAL ITEMS & SERVICES')
   for(const item of breakdown.extra)line(item.name,money(item.cents))
  }
 }
 sep()
 add(main,'strong',entry.amount<0?'AMOUNT REFUNDED':'AMOUNT RECEIVED')
 add(main,'h2',money(Math.abs(entry.amount))+' USD')
 line(entry.amount<0?'Refund method':'Payment method',entry.method||'Not recorded')
 if(ticket&&ticket.total!=null){
 sep();add(main,'strong','CURRENT ACCOUNT SUMMARY')
 const deal=r?.private_data?.discount
 if(deal&&deal.original-deal.cents===ticket.total){
 line('Subtotal before discount',money(deal.original))
 line('Discount'+(deal.kind==='percent'?' ('+deal.value/100+'%)':''),'−'+money(deal.cents))
 if(deal.reason)line('Reason',deal.reason)
 }

 line('Total including extras',money(ticket.total))
 if(ticket.credited)line('Credit',money(ticket.credited))
 line('Net paid',money(ticket.paid))
 if(!['Cancelled','Refunded'].includes(ticket.status))line('Balance due',money(Math.max(0,ticket.total-ticket.paid-(ticket.credited||0))))
 else line('Status',ticket.status)
 }
 sep();add(main,'p','Thank you for choosing Fix & Chill.')
 add(main,'small','Please keep this receipt and quote your repair ticket if you contact us.')
 const subject='Fix & Chill '+(entry.amount<0?'refund':'payment')+' receipt '+entry.ticket
 const body=Array.from(main.children,el=>el.tagName==='HR'?'':Array.from(el.children,x=>x.textContent).join(' · ')||el.textContent).join('\r\n')
 const file=()=>receiptFile(main,'Fix-Chill-'+entry.ticket+'-'+(entry.payment_id||Date.parse(entry.date))+'.pdf')
 const tools=add(main,'div','')
 tools.className='actions'
 add(tools,'button','Print').onclick=()=>win.print()
 add(tools,'button','Download PDF').onclick=()=>{
 const link=doc.createElement('a'),pdf=file()
 link.download=pdf.name;link.href=win.URL.createObjectURL(pdf)
 doc.body.append(link);link.click();link.remove();win.setTimeout(()=>win.URL.revokeObjectURL(link.href),60000)
 }
 const email=add(tools,'button','Email Receipt')
 const panel=add(main,'form','')
 panel.hidden=true
 const label=add(panel,'label','Customer email')
 const address=add(label,'input','')
 address.type='email';address.required=true;address.maxLength=254
 address.value=r?.private_data?.customer_email||''
 add(panel,'small','Opens a draft with the receipt in the message. Review and send in your email app. To attach a PDF, download it first.')
 add(panel,'button','Open email draft')
 email.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden)address.focus()}
 panel.onsubmit=e=>{
 e.preventDefault()
 const to=address.value.trim()
 if(!win.confirm('Open a receipt draft for '+to+'?'))return
 win.location.href='mailto:'+encodeURIComponent(to).replace('%40','@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)
 }
 if(win.navigator.canShare&&win.navigator.share){
 const share=add(panel,'button','Share PDF…');share.type='button'
 share.onclick=async()=>{
 try{
 const files=[file()]
 if(!win.navigator.canShare({files}))throw Error()
 await win.navigator.share({files,title:subject})
 }catch(e){if(e.name!=='AbortError')win.alert('Download the PDF and attach it in your email app.')}
 }
 }
}
function historyBox(root,data,tickets){
 const details=document.createElement('details')
 root.append(details)
 paymentLine(details,'summary','Payment History ('+data.length+')')
 const list=paymentLine(details,'div','')
 list.style.cssText='max-height:310px;overflow:auto'
 for(const x of data){const row=paymentLine(list,'p',[new Date(x.date).toLocaleString('en-US',{timeZone:'America/New_York'}),x.ticket,x.method,x.amount<0?'Refund '+money(-x.amount):money(x.amount),x.return?(x.return==='restock'?'Restocked ':'Scrapped ')+x.sku:''].filter(Boolean).join(' · '))
 const print=paymentLine(row,'button','Receipt / PDF');print.type='button';print.className='secondary';print.onclick=()=>printReceipt(x,tickets)
 }
 if(!data.length)list.textContent='No payments recorded.'
 return details
}
let reportDate=''
function dailyActivity(root){
 const panel=paymentLine(root,'section','')
 paymentLine(panel,'h3','Daily activity · Eastern time')
 const label=paymentLine(panel,'label','Report date')
 const input=paymentLine(label,'input','');input.type='date';input.value=reportDate||eastern(Date.now())
 const today=paymentLine(panel,'button','Today');today.type='button';today.className='secondary'
 const out=paymentLine(panel,'div','')
 let version=0
 async function update(){
 const id=++version
 out.textContent='Loading daily activity…'
 try{
 const data=await api('/rest/v1/rpc/fc_daily_activity','POST',{report_day:input.value})
 if(id!==version||!panel.isConnected)return
 out.replaceChildren()
 const sum=(k,list=data.payments)=>list.reduce((n,m)=>n+Number(m[k]),0)
 const gross=sum('gross'),refunds=sum('refunds')
 const grid=paymentLine(out,'div','')
 grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:12px'
 for(const [title,val] of [['Gross payments',money(gross)],['Refunds',money(refunds)],['Net payments',money(gross-refunds)],['Parts used',sum('units',data.parts)]]){
 const tile=paymentLine(grid,'div',title)
 tile.style.cssText='background:#edf6f4;padding:14px;border-radius:12px'
 paymentLine(tile,'strong',val).style.cssText='display:block;font-size:1.3rem'
 }
 paymentLine(out,'p',sum('payments')+' payments including deposits · '+sum('returns')+' refunds · '+sum('restocked')+' restocked · '+sum('scrapped')+' scrapped')
 for(const m of data.payments)paymentLine(out,'p',m.method+' · Received '+money(m.gross)+' · Refunded '+money(m.refunds))
 for(const r of data.parts)paymentLine(out,'p',[r.units+' × '+r.model,r.part,r.quality,r.sku].join(' · '))
 }catch{if(id===version)out.textContent='Daily report unavailable. Select a date to retry.'}
 }
 today.onclick=()=>{reportDate='';input.value=eastern(Date.now());update()}
 input.onchange=()=>{if(input.value){reportDate=input.value;update()}}
 update()
}
async function showFinance(v){
 try{
 const d=await readAgain(()=>payments({}))
 if(v!==dashboardVersion)return
 const open=d.tickets.filter(x=>!['Cancelled','Refunded'].includes(x.status)&&x.total!=null&&(x.entries||x.current_record)&&x.total>x.paid+(x.credited||0))
 const partial=open.filter(x=>x.paid>0)
 const unknown=d.tickets.filter(x=>!['Cancelled','Refunded'].includes(x.status)&&(x.total==null||(!x.entries&&!x.current_record)))
 const done=d.tickets.filter(x=>['Repair Finished','Repair Completed','Delivered'].includes(x.status))
 const expanded=finance.querySelector('details')?.open
 finance.replaceChildren()
 paymentLine(finance,'h2','Payments & repairs')
 const grid=paymentLine(finance,'div','')
 grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px'
 for(const [title,val] of [["Today's Revenue",money(d.today)],['Outstanding Balance',money(open.reduce((n,x)=>n+x.total-x.paid-(x.credited||0),0))],['Partial Payments',partial.length],['Completed Repairs',done.length]]){
 const tile=paymentLine(grid,'div',title)
 tile.style.cssText='padding:16px;background:#edf6f4;border-radius:12px'
 paymentLine(tile,'strong',val).style.cssText='display:block;font-size:1.4rem;margin-top:8px'
 }
 paymentLine(finance,'p','Today’s receipts less refunds · Eastern time. Other totals count tickets across all dates.')
 if(unknown.length)paymentLine(finance,'p',unknown.length+' tickets excluded from balance: missing price or previous payment history.')
 historyBox(finance,d.history,d.tickets).open=!!expanded
 dailyActivity(finance)
 }catch{if(v===dashboardVersion)finance.textContent='Payments unavailable. Refresh to retry.'}
}
const finished=s=>['Repair Finished','Repair Completed','Delivered'].includes(s)
function paymentStatus(x){
 if(!x||(!x.entries&&!x.current_record))return 'Verify history'
 if(x.has_refund||x.credited)return x.paid?'Partially Refunded':'Refunded'
 if(x.total==null)return 'Price pending'
 if(x.paid>x.total)return 'Overpaid'
 if(x.total===0)return 'No charge'
 return x.paid===x.total?'Paid in Full':x.paid?'Partially Paid':'Unpaid'
}
function partLabel(r,states){
 const labels={held:'Reserved',used:'Installed',released:'Released',restock:'Restocked',scrap:'Scrapped'}
 const parts=[...new Set((states||[]).map(s=>labels[s]||s))]
 if(['Item Ordered','Item Shipped','Item Received','Waiting for Part'].includes(r.status))parts.unshift(r.status)
 return parts.join(' · ')||(r.private_data?.order_sku?'Order on file':'No reservation')
}
function repairSummary(card,r){
 const x=balances.get(r.id),pay=paymentStatus(x),done=finished(r.status)
 const grid=paymentLine(card,'div','')
 grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(175px,100%),1fr));gap:8px;margin:14px 0'
 const visit=x?.visit_at
 const cancelled=['Cancelled','Refunded'].includes(r.status)
 const time=cancelled?'Cancelled':visit?new Date(visit).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET':done?'No visit on file':x?'Not scheduled':'Check calendar'
 const repair=r.status==='Appointment Pending'?(FC_FORMAT.device(r.device).repair||'Repair request'):done?(pay==='Paid in Full'?'Completed & Paid':'Repair Done'):['Item Shipped','Item Ordered'].includes(r.status)?'Waiting for Part':r.status==='Item Received'?'Part received':r.status==='Booked'&&!visit?'Request received':statusLabel(r.status)
 for(const [key,value] of [['Part',partLabel(r,x?.part_states)],['Appointment',time],['Repair',repair],['Payment',pay]]){
 const box=paymentLine(grid,'div','')
 box.style.cssText='padding:11px;background:#edf5f4;border-radius:10px'
 paymentLine(box,'small',key)
 const line=paymentLine(box,'strong',value)
 line.style.display='block'
 if(key==='Part')line.dataset.partState='true'
 }
}
const editorPay=document.createElement('div')
form.elements.customer_price.closest('label').after(editorPay)
async function receiptChoice(r,i){
 const lines=await api('/rest/v1/rpc/fc_ticket_part','POST',{t:r.id,op:'list',s:null,h:null,rev:null,approved:false})
 if(lines.some(x=>x.sku===i.sku&&x.state==='held'))return {mode:'held',revision:i.revision}
 const free=i.on_hand-i.reserved
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog')
  paymentLine(dialog,'h3','Receive and reserve · '+r.ticket_number)
  paymentLine(dialog,'p',i.model+' · '+i.part+' · '+i.sku)
  paymentLine(dialog,'p','Confirm physical delivery. One unit will be reserved for this customer.')
  const add=(label,mode)=>{
   const b=paymentLine(dialog,'button',label);b.type='button'
   b.onclick=()=>dialog.close(mode)
  }
  if(free>0)add('Already counted · Reserve one of '+free,'existing')
  add('New delivery · Add 1 and reserve','new')
  add('Cancel','cancel')
  dialog.onclose=()=>{dialog.remove();resolve(['new','existing'].includes(dialog.returnValue)?{mode:dialog.returnValue,revision:i.revision}:null)}
  document.body.append(dialog);dialog.showModal()
 })
}
function scheduleOrderButton(parent,r){
 const d=r.private_data
 const receive=r.status!=='Item Received'
 const btn=document.createElement('button');btn.textContent=receive?'Mark Item Received & schedule':'Schedule received part'
 btn.type='button'
 btn.onclick=async()=>busy(btn,async()=>{
 try{
 if(parent===editorPay&&(form.elements.status.value!==r.status||form.elements.customer_name.value.trim()!==d.customer_name||form.elements.customer_phone.value.trim()!==d.customer_phone||editDiscount.read().total!==d.price_cents)){alert('Save changes before scheduling.');return}
 let list=await api('/rest/v1/rpc/fc_inventory_list','POST',{})
 const i=list.find(x=>x.sku===d.order_sku)
 if(!i)throw Error('Order part missing. Refresh inventory.')
 const choice=await receiptChoice(r,i)
 if(!choice)return
 if(receive&&choice.mode==='held'&&!confirm('Confirm delivery for '+r.ticket_number+' and choose a visit time?'))return
 if(receive||choice.mode!=='held'){
  const saved=await api('/rest/v1/fc_repair_tickets?id=eq.'+r.id+'&updated_at=eq.'+encodeURIComponent(r.updated_at),'PATCH',{status:'Item Received',private_data:{...d,receipt_choice:choice}})
  if(!saved.length)throw Error('Refresh the ticket and try again.')
  r=saved[0]
  if(editing===r.id)clear()
  await refresh()
  list=await api('/rest/v1/rpc/fc_inventory_list','POST',{})
 }
 booking.reset();continuing=r
 const preferred=d.order_note?.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
 if(preferred&&preferred>=eastern(Date.now()))jobDate.value=preferred
 fields.customer.value=d.customer_name;fields.phone.value=d.customer_phone;fields.customerEmail.value=d.customer_email||'';fields.address.value=d.service_address||''
 partSearch.value=d.order_sku;catalog=list;partEpoch++;showParts(d.order_sku)
 fields.quote.value=(d.price_cents/100).toFixed(2)
 $('#start-job').click()
 }catch(e){alert(e.message);throw e}
 })

 parent.append(btn)
}
function editorPayments(r){
 editorPay.replaceChildren()
 if(!r){editorPay.textContent='Save this repair before recording a payment.';return}
 if(r.private_data?.order_sku){
 const d=r.private_data
 paymentLine(editorPay,'p',d.appointment?'Appointment · '+localET(d.appointment).replace('T',' ')+' ET':'Order · '+d.order_sku+' · '+(d.order_note||'No preferred time'))
 if(!d.appointment&&r.status==='Item Received')scheduleOrderButton(editorPay,r)
 else if(!d.appointment&&['Item Ordered','Item Shipped','Waiting for Part'].includes(r.status))paymentLine(editorPay,'p','Save Item Received to reserve this delivery for the customer, then schedule the visit.')
 }
 ticketVisit(editorPay,r)
 const b=paymentLine(editorPay,'button','Payments')
 b.type='button'
 b.onclick=()=>busy(b,async()=>{
 const field=form.elements.customer_price
 if((field.value===''?null:editDiscount.read().total)!==(r.private_data?.price_cents??null)||form.elements.status.value!==r.status){
 alert('Save the repair price and status before opening payments.');return
 }
 await checkout(r.id)
 })
 paymentLine(editorPay,'small',' Payments never close a repair. Select Repair Done and save to finish.')
}
editorPayments(null)
function extraPrice(data,delta){
 const discount=data.discount
 const original=(discount?.original??data.price_cents)+delta
 const cents=discount?(discount.kind==='percent'?Math.round(original*discount.value/10000):discount.cents):0
 return {...data,price_cents:original-cents,...(discount?{discount:{...discount,original,cents}}:{})}
}
function checkoutExtras(root,x,id){
 const r=rows.find(t=>t.id===id)
 if(!r||!r.updated_at)return
 const data=r.private_data||{},extras=data.checkout_extras||[]
 for(const item of extras)paymentLine(root,'p','Included · '+item.name+' · '+money(item.cents))
 if(x.total==null||x.total!==data.price_cents||['Cancelled','Refunded'].includes(x.status)||x.credited)return
 const box=paymentLine(root,'details','')
 paymentLine(box,'summary','+ Add sale · Manual / Excel catalog')
 paymentLine(box,'small','Add only items not included in the repair price. Catalog prices come from saved inventory. Reserve physical parts separately under Assigned Parts.')
 const field=(label,type)=>{
  const input=paymentLine(paymentLine(box,'label',label),'input','')
  input.type=type
  return input
 }
 const search=field('Find a catalog price (optional)','search')
 const hits=paymentLine(box,'div','')
 hits.style.cssText='max-height:190px;overflow:auto'
 const name=field('Item or service','text')
 name.maxLength=90
 const price=field('Extra price before discount (USD)','number')
 price.min='0.01';price.step='0.01'
 const preview=paymentLine(box,'p','')
 const save=paymentLine(box,'button','Add to total')
 save.type='button'
 let sku='',items,pending
 const amount=()=>Math.round(price.valueAsNumber*100)
 function show(){
  const cents=amount()
  save.disabled=!name.value.trim()||!price.validity.valid||!Number.isSafeInteger(cents)||cents<=0
  preview.textContent=save.disabled?'':'New total '+money(extraPrice(data,cents).price_cents)+' · Includes applicable discount'
 }
 name.oninput=()=>{sku='';show()}
 price.oninput=show
 show()
 search.oninput=async()=>{
  hits.replaceChildren()
  if(!search.value.trim())return
  try{
   items=await (pending??=api('/rest/v1/rpc/fc_inventory_list','POST',{}))
  }catch{pending=null;hits.textContent='Inventory unavailable. Retry or enter manually.';return}
  hits.replaceChildren()
  if(!search.value.trim())return
  const terms=partQuery(search.value).split(/\s+/)
  for(const i of items){
   if(i.offer==='Disabled')continue
   const label=[i.model,i.part,i.quality].filter(Boolean).join(' · ')
   const model=partQuery(i.model)
   const match=partQuery([i.brand,/^1[1-9]/.test(model)&&i.brand==='Apple'?'iphone':'',model,i.part,i.quality,i.sku].join(' '))
   if(!partMatches(match,model,terms))continue
   const b=paymentLine(hits,'button',label+' · '+i.sku+' · '+(i.repair_cents?money(i.repair_cents):'Enter price')+' · '+(i.offer==='Stock'?(i.on_hand-i.reserved)+' available':i.offer))
   b.type='button';b.className='secondary'
   b.onclick=()=>{sku=i.sku;name.value=label.slice(0,90);price.value=i.repair_cents?(i.repair_cents/100).toFixed(2):'';hits.replaceChildren();search.value='';show();price.focus()}
  }
  if(!hits.childElementCount)hits.textContent='No saved match. Enter manually below.'
 }
 save.onclick=async()=>{
  if(save.disabled||box.dataset.saving)return
  const item={name:name.value.trim(),sku,cents:amount()}
  const next=extraPrice(data,item.cents)
  next.checkout_extras=[...extras,item]
  if(editing===id&&(editStamp!==r.updated_at||editDiscount.read().total!==x.total)){alert('Save or refresh your repair edits first.');return}
  if(!confirm('Add '+item.name+' · '+money(item.cents)+' to '+x.number+'? New total '+money(next.price_cents)+'. No payment or stock change.'))return
  box.dataset.saving='1';save.disabled=true
  const v=sessionVersion
  try{
   const saved=await api('/rest/v1/fc_repair_tickets?id=eq.'+encodeURIComponent(id)+'&updated_at=eq.'+encodeURIComponent(r.updated_at),'PATCH',{private_data:next})
   if(!saved.length||saved[0].private_data?.checkout_extras?.length!==extras.length+1)throw Error()
   if(v!==sessionVersion)return
   if(editing===id&&editStamp===r.updated_at){
    form.elements.customer_price.value=(next.price_cents/100).toFixed(2)
    editDiscount.set(next.discount)
    editStamp=saved[0].updated_at
   }
   await refresh()
   if(root.open&&box.isConnected&&v===sessionVersion)await checkout(id)
  }catch{if(box.isConnected){root.close();alert('Refresh records and verify the total before retrying.')}}
 }
}
async function checkout(ticket){
 if(editing===ticket&&form.querySelector('[data-edit-parts]')?.draft?.().changes.length){alert('Save your part changes before opening payments.');return}
 const v=sessionVersion,d=await payments({ticket})
 if(v!==sessionVersion)return
 const x=d.tickets[0]
 if(!x)throw Error('Refresh tickets.')
 const due=x.total==null?null:x.total-x.paid-(x.credited||0)
 payDialog.replaceChildren()
 const close=paymentLine(payDialog,'button','Close')
 close.className='secondary';close.onclick=()=>payDialog.close()
 paymentLine(payDialog,'h2','Payments'+' · '+x.number)
 paymentLine(payDialog,'p','Repair status: '+statusLabel(x.status)+' · Recording a payment does not change this status.')
 paymentLine(payDialog,'p','Repair total '+(x.total==null?'not set':money(x.total))+' · Net paid '+money(x.paid))
 if(x.credited)paymentLine(payDialog,'p','Refund credit · '+money(x.credited))
 paymentLine(payDialog,'strong',due==null?'Set a repair price in Edit.':(['Cancelled','Refunded'].includes(x.status)?'Closed · Check refund':due<0?'Overpaid '+money(-due):due===0?(x.credited?(x.paid?'Partially refunded · No balance due':'Refunded'):paymentStatus(x)):(x.paid?'Partially paid · ':'')+'Balance '+money(due)))
 checkoutExtras(payDialog,x,ticket)
 if(!x.entries&&!x.current_record)paymentLine(payDialog,'p','Older ticket. Verify previous payments before recording any balance.')
 paymentLine(payDialog,'p','Record money already received or returned. This does not charge a card or issue a refund.')
 const form=document.createElement('form')
 form.innerHTML='<label>Transaction<select name="kind"><option>Payment</option><option>Refund</option></select></label><label>Amount (USD)<input type="number" name="amount" min="0.01" step="0.01" required></label><label>Method<select name="method"><option>Cash</option><option>Card</option><option>Zelle</option><option>Cash App</option><option>Venmo</option><option>Other</option></select></label><button>Record payment</button><p role="status"></p>'
 const f=form.elements,submit=form.querySelector('button')
 const returns=document.createElement('div')
 returns.innerHTML='<label>Part handling<select name="handling"><option value="">Refund only · no stock change</option><option value="restock">Returned and tested · return to stock</option><option value="scrap">Returned and unusable · scrap</option></select></label><label>Returned part<select name="returned"><option value="">Select the exact part</option></select></label>'
 submit.before(returns)
 for(const part of d.parts||[])f.returned.add(new Option(part.label,part.hold))
 const eligible=finished(x.status)&&d.parts?.length
 f.handling.options[1].disabled=f.handling.options[2].disabled=!eligible
 if(!eligible)paymentLine(returns,'small','Stock returns require a finished repair with a linked, unreturned part.')
 f.handling.onchange=()=>{
 f.returned.required=!!f.handling.value
 f.returned.parentElement.hidden=!f.returned.required
 f.returned.value=''
 }
 const canPay=due>0&&!['Cancelled','Refunded'].includes(x.status)
 if(canPay)payDialog.append(form)
 else if(x.paid>0){
 const refundPanel=paymentLine(payDialog,'details','')
 paymentLine(refundPanel,'summary','Record a refund')
 refundPanel.append(form)
 }
 f.kind.options[0].textContent='Partial Payment'
 f.kind.add(new Option(x.paid?'Pay Remaining Balance':'Full Payment'))
 f.kind.options[0].disabled=!canPay||due<=1;f.kind.options[1].disabled=!x.paid
 f.kind.options[2].disabled=!canPay
 f.kind.selectedIndex=canPay?(finished(x.status)||due<=1?2:0):1
 f.kind.onchange=()=>{
 const refund=f.kind.selectedIndex===1
 returns.hidden=!refund;f.handling.value='';f.handling.onchange()
 f.amount.readOnly=f.kind.selectedIndex===2
 f.amount.max=((refund?x.paid:due-(f.amount.readOnly?0:1))/100).toFixed(2)
 f.amount.value=f.amount.readOnly?f.amount.max:''
 submit.textContent=refund?'Record refund':'Record payment'
 }
 f.kind.onchange()
 form.onsubmit=async e=>{
 e.preventDefault()
 if(submit.disabled)return
 const cents=Math.round(f.amount.valueAsNumber*100)*(f.kind.selectedIndex===1?-1:1)
 const part=cents<0&&f.handling.value?d.parts.find(i=>i.hold===f.returned.value):null
 if(f.handling.value&&!part)return
 const change=part?{hold:part.hold,revision:part.revision,disposition:f.handling.value}:{}
 if(!confirm('Record '+f.kind.value+' · '+money(Math.abs(cents))+' · '+f.method.value+' for '+x.number+'?'+(cents<0?'\n'+f.handling.selectedOptions[0].text+(part?'\n'+part.label:''):'')))return
 submit.disabled=true
 try{
 await payments({ticket,paid:x.paid,total:x.total,id:crypto.randomUUID(),cents,method:f.method.value,...change})
 if(part)document.dispatchEvent(new Event('fc-stock-changed'))
 if(v!==sessionVersion||!payDialog.open||!form.isConnected)return
 await checkout(ticket)
 refresh().catch(()=>{})
 paymentLine(payDialog,'p','Saved · '+money(cents)).setAttribute('role','status')
 }catch{form.querySelector('p').textContent='Unconfirmed. Close and reopen Payments to verify history before retrying.'}
 }
 historyBox(payDialog,d.history,d.tickets).open=d.history.length>0
 if(!canPay&&d.history.length)payDialog.insertBefore(payDialog.lastElementChild,payDialog.querySelector('details'))
 if(!payDialog.open)payDialog.showModal()
 payDialog.scrollTop=0
}
function intake(row,kind){
 if(!row&&continuing){alert('Finish or cancel the existing appointment edit first.');return}
 if(!row&&Number(fields.deposit.value)>0){alert('Save without a deposit first. Record the payment on the saved ticket.');return}
 const part=row?null:catalog.find(i=>i.sku===fields.sku.value)
 const quote=!row&&fields.quote.value!==''?newDiscount.read():null
 if(quote&&!fields.quote.reportValidity())return
 const d=row?.private_data||{},dlg=document.createElement('dialog')
 dlg.innerHTML='<form><h2>Save for later</h2><p>Pending Schedule · No date or time required</p><label>Repair type (optional)<input list="repair-types" name="repair" maxlength="120" placeholder="Diagnostic, Battery, Screen…"></label><label>Customer name *<input name="customer" required maxlength="160" pattern=".*\\S.*"></label><label>Phone (optional)<input type="tel" name="phone" maxlength="40"></label><label>Device (optional)<input name="device" maxlength="160"></label><label>Service address (optional)<input name="address" maxlength="250"></label><label>Private notes (optional)<textarea name="notes" maxlength="1500"></textarea></label><p>No time or part will be reserved.</p><p role="alert"></p><button>Save for Later</button> <button type="button" class="secondary">Close</button></form>'
 const q=dlg.querySelector('form'),f=q.elements
 f.repair.value=kind==='Diagnostic Required'?'Diagnostic':row?FC_FORMAT.device(row.device).repair:part?.part||'';f.customer.value=row?d.customer_name:fields.customer.value
 f.phone.value=row?d.customer_phone||'':fields.phone.value
 f.device.value=row&&row.device!=='Device pending'?FC_FORMAT.device(row.device).device:part?.model||''
 f.address.value=row?d.service_address||'':fields.address.value
 f.notes.value=d.intake_notes||''
 const detail=paymentLine(q,'p',[part?.sku||d.requested_sku,part?.quality,quote?money(quote.total):''].filter(Boolean).join(' · '))
 q.querySelector('button').before(detail)
 q.querySelector('[type=button]').onclick=()=>dlg.close()
 const number=row?.ticket_number||'FC-'+crypto.randomUUID().slice(0,8).toUpperCase()
 q.onsubmit=async e=>{
 e.preventDefault()
 const btn=q.querySelector('button');btn.disabled=true
 try{
 const body={ticket_number:number,status:'Appointment Pending',device:FC_FORMAT.combined(f.device.value.trim()||'Device pending',f.repair.value.trim()),private_data:{...d,customer_name:f.customer.value.trim(),customer_phone:f.phone.value.trim(),customer_email:row?d.customer_email||'':fields.customerEmail.value.trim(),service_address:f.address.value.trim(),intake_kind:/^diagnostic$/i.test(f.repair.value.trim())?'Diagnostic Required':'Pending Schedule',...(part?{requested_sku:part.sku,requested_quality:part.quality}:{}),...(quote?{price_cents:quote.total,...(quote.discount?{discount:quote.discount}:{})}:{}),intake_notes:f.notes.value.trim()}}
 const result=await api('/rest/v1/fc_repair_tickets'+(row?'?id=eq.'+row.id+'&updated_at=eq.'+encodeURIComponent(row.updated_at):''),row?'PATCH':'POST',body)
 if(!result.length)throw Error('Refresh and check this ticket.')
 dlg.close();if(!row){booking.reset();resetApproval()}
 location.hash='dashboard';await refresh();await dashboard();note(number+' saved for later.')
 }catch(err){q.querySelector('[role=alert]').textContent=err.message+' Check '+number+' before retrying.';btn.disabled=false}
 }
 document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal();f.customer.focus()
}
const followups=document.createElement('section')
$('#overview .summary').after(followups)
const modes=document.createElement('div')
modes.style.cssText='grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap'
$('#pick-day').before(modes)
let pendingMode=false,diagnosing=false
const intakeFields=document.createElement('div')
intakeFields.style.cssText='grid-column:1/-1'
intakeFields.innerHTML='<label>Device (optional)<input maxlength="160" name="pendingDevice" placeholder="Example: iPhone 13 Pro Max"></label><label>Private notes (optional)<textarea maxlength="1500" name="pendingNotes"></textarea></label><label>Diagnostic duration (minutes)<input type="number" min="1" max="480" value="30" name="diagMinutes"></label><p role="status"></p>'
modes.after(intakeFields)
const diagToggle=document.createElement('button')
diagToggle.type='button';diagToggle.className='secondary';diagToggle.textContent='Diagnostic'
$('#part-search').closest('label').after(diagToggle)
function setMode(){
 const order=isOrder(),later=pendingMode&&!continuing&&!order
 const diagnostic=diagnosing&&!continuing&&!order
 modes.style.display=continuing||order?'none':'flex'
 diagToggle.hidden=!!continuing||order
 diagToggle.setAttribute('aria-pressed',String(diagnostic))
 diagToggle.textContent=diagnostic?'✓ Diagnostic · Remove':'Diagnostic'
 intakeFields.hidden=!later&&!diagnostic
 fields.diagMinutes.parentElement.hidden=later||!diagnostic
 fields.diagMinutes.disabled=later||!diagnostic
 fields.diagMinutes.required=!later&&diagnostic
 fields.pendingNotes.disabled=fields.pendingDevice.disabled=intakeFields.hidden
 fields.phone.required=!later
 fields.quote.required=!later&&!diagnostic
 for(const x of [jobDate,fields.address,fields.customerOK,fields.ownerOK])x.required=!order&&!later
 for(const el of [$('#pick-day'),slotStatus.parentElement,fields.customerOK.parentElement,fields.ownerOK.parentElement])el.style.display=later||order?'none':''
 if(later){timePick.required=false;fields.slot.value=''}
 for(const [i,b] of Array.from(modes.children).entries()){
 const active=i===Number(later)
 b.className=active?'':'secondary';b.setAttribute('aria-pressed',String(active))
 }
 intakeFields.querySelector('p').textContent=(later?'No appointment will be booked. ':'')+(fields.sku.value?'One selected part will be reserved when saved.':'No stock will be reserved.')
 booking.querySelector('[type=submit]').textContent=order?'Save order · schedule later':later?(fields.sku.value?'Save pending & reserve part':'Save pending appointment'):diagnostic?'Review diagnostic appointment':'Review & reserve'
}
function toggleDiagnosis(on){
 diagnosing=on
 if(on&&!fields.sku.value){partSearch.value='';$('#part-hits').replaceChildren();$('#part-info').textContent='Diagnostic selected. Search again to add an optional part.'}
 partState();queueSlots()
}
diagToggle.onclick=()=>toggleDiagnosis(!diagnosing)
fields.diagMinutes.onchange=queueSlots
for(const kind of ['Book Appointment','Pending Schedule']){
 const b=paymentLine(modes,'button',kind)
 b.type='button'
 b.onclick=()=>{pendingMode=kind==='Pending Schedule';queueSlots();partState();feedback.textContent=''}
}
booking.addEventListener('reset',()=>{pendingMode=diagnosing=false;queueMicrotask(setMode)})
async function savePendingOrDiagnostic(){
 const button=booking.querySelector('[type=submit]')
 if(button.disabled)return
 const customer=fields.customer.value.trim(),phone=fields.phone.value.trim()
 if(!customer){feedback.textContent='Enter the customer name.';fields.customer.focus();return}
 if(!pendingMode&&(!fields.slot.value||fields.slot.value.slice(0,10)!==jobDate.value||!/^\d{7,15}$/.test(phone.replace(/\D/g,'')))){feedback.textContent='Choose a time and enter a valid phone.';return}
 const p={...initialPayment(),directIntake:true,action:'diagnostic',req:requestId??=crypto.randomUUID(),customer,phone,customer_email:fields.customerEmail.value.trim(),address:fields.address.value.trim(),device:fields.pendingDevice.value.trim(),notes:fields.pendingNotes.value.trim(),diagnostic:diagnosing,part_sku:fields.sku.value||null,version_no:fields.sku.value?Number(fields.sku.selectedOptions[0].dataset.rev):null,customer_price:fields.quote.value===''?null:newDiscount.read().total}
 if(!booking.reportValidity())return
 if(p.deposit&&!p.customer_price){feedback.textContent='Enter a price for this deposit.';return}
 button.disabled=true
 try{
 const result=pendingMode?await schedule({...p,stage:'pending'}):await plan({...p,minutes:Number(fields.diagMinutes.value),appointment:fromET(fields.slot.value).toISOString(),customer_agreed:fields.customerOK.checked,owner_agreed:fields.ownerOK.checked})
 if(!result.ticket)throw Error('Save failed')
 booking.reset();resetApproval();feedback.textContent=''
 await refresh();await reloadParts();choose('list');await showVisits();await pendingRequests()
 note(!p.appointment?'Pending appointment saved.':'Saved. Check Appointments.')
 }catch(err){if(!['Cancelled','Conflict','Time off','Outside hours'].includes(err.message))feedback.textContent='Check Repairs before retrying. Verify available stock and refresh parts.'}
 finally{button.disabled=false}
}
function showIntakes(){
 followups.replaceChildren()
 paymentLine(followups,'h3','Daily follow-up · No appointment yet')
 const active=rows.filter(r=>r.status==='Appointment Pending'&&r.private_data?.intake_kind&&!isHidden(r))
 paymentLine(followups,'p',active.length+' pending · '+active.filter(r=>r.private_data.chat_kind).length+' from chat · '+active.filter(r=>r.private_data.chat_kind==='Part request').length+' part requests')
 for(const kind of ['Pending Schedule','Diagnostic Required']){
 const list=rows.filter(r=>r.status==='Appointment Pending'&&r.private_data?.intake_kind===kind&&!isHidden(r))
 const box=paymentLine(followups,'details','');box.open=!!list.length
 paymentLine(box,'summary',kind+' · '+list.length)
 for(const r of list){
 const d=r.private_data,line=paymentLine(box,'article','')
 paymentLine(line,'strong',[d.customer_name,r.ticket_number,r.device.replace('\nRepair: ',' · '),d.customer_phone,d.service_address].filter(Boolean).join(' · '))
 paymentLine(line,'p',[d.requested_sku&&'Requested · '+d.requested_sku,d.requested_quality,d.price_cents!=null?money(d.price_cents):'',d.intake_notes].filter(Boolean).join(' · '))
 paymentLine(line,'button','Edit details').onclick=()=>intake(r,kind)
 paymentLine(line,'button','Edit repair').onclick=()=>edit(r)
 ticketVisit(line,r)
 }
 }
}
async function dashboard(){
 showIntakes()
 const v=++dashboardVersion
 const box=$('#overview'),list=$('#today-list')
 box.hidden=location.hash!=='#dashboard'||$('#workspace').hidden
 if(box.hidden)finance.replaceChildren()
 else showFinance(v)
 list.replaceChildren()
 $('#upcoming-visits')?.remove()
 if(box.hidden)return
 $('#asof').textContent='Loading calendar…'
 $('#today-count').textContent=$('#pending-count').textContent='—'
 $('#part-count').textContent=rows.filter(r=>['Waiting for Part','Item Ordered','Item Shipped'].includes(r.status)).length
 try{
 const [visits,requests]=await Promise.all([readAgain(()=>schedule({action:'list'})),readAgain(()=>api('/rest/v1/rpc/fc_queue_action','POST',{op:'list',payload:{}})).catch(()=>null)])
 if(v!==dashboardVersion||box.hidden)return
 const day=d=>d.toLocaleDateString('en-US',{timeZone:'America/New_York'})
 const next=visits.filter(x=>Date.parse(x.ends)>Date.now()).sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts))
 const upcoming=paymentLine(box,'details','')
 upcoming.id='upcoming-visits'
 paymentLine(upcoming,'summary','Upcoming appointments · '+next.length)
 for(const visit of next.slice(0,5))paymentLine(upcoming,'p',[localET(visit.starts).replace('T',' ')+' ET',visit.name,visit.job,visit.location].join(' · '))
 const today=visits.filter(x=>day(new Date(x.starts))===day(new Date()))
 const doneToday=completedVisits(eastern(Date.now()))
 $('#today-count').textContent=today.length+doneToday.length
 $('#pending-count').textContent=requests?.filter(x=>x.state==='Pending').length??'—'
 $('#asof').textContent=day(new Date())+' · Eastern time'
 list.textContent=today.length||doneToday.length?'Active · '+today.length+' / Completed · '+doneToday.length:'No visits scheduled today.'
 for(const visit of today){
 const line=document.createElement('p')
 line.textContent=[new Date(visit.starts).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}),visit.name,visit.job,visit.location].join(' · ')
 list.append(line)
 }
 showCompleted(list,doneToday)
 }catch{if(v===dashboardVersion)$('#asof').textContent='Could not load calendar. Refresh records to try again.'}
}
setInterval(()=>{if(!document.hidden&&location.hash==='#dashboard')dashboard()},60000)
let opening=false
$('#start-job').onclick=e=>{
 if(continuing&&e.isTrusted){booking.reset();fields.sku.length=1}
 e.preventDefault()
 if(location.hash==='#appointments'){choose('new');booking.scrollIntoView()}
 else{opening=true;location.hash='appointments'}
}
function layout(){
 const active=location.hash==='#appointments'
 document.body.classList.toggle('agenda',active)
 switcher.hidden=!active
 const page=location.hash.slice(1)||'repairs'
 const title=({dashboard:'Dashboard',settings:'Settings',repairs:'Repairs',appointments:'Appointments',stock:'Inventory',customers:'Customers',waiting:'Parts waiting',assistant:'AI Assistant',inbox:'Messages',import:'Import tickets'})[page]||'Repair manager'
 document.querySelector('main>h1').textContent=title
 document.title=title+' | Fix & Chill'
 document.body.classList.toggle('inventory-page',page==='stock')
 $('#preferences').hidden=page!=='settings'
 for(const a of document.querySelectorAll('#rail nav a')){
 if(a.hash==='#'+({import:'settings',waiting:'repairs'}[page]||page))a.setAttribute('aria-current','page')
 else a.removeAttribute('aria-current')
 }
 dashboard()
 if(page==='repairs'){viewingHidden=false;$('#ticket-search').value='';renderTickets()}
 $('#saved').hidden=page!=='repairs'
 $('#legacy-panel').hidden=page!=='import'
 $('#editor').hidden=true
 $('#links').hidden=true
 if($('#stock details'))$('#stock details').open=page==='stock'
 if(!active)window.scrollTo(0,0)
 if(active){choose(opening?'new':'list');opening=false;window.scrollTo(0,0);if(continuing)requestAnimationFrame(()=>jobDate.scrollIntoView({block:'center'}))}
}
addEventListener('hashchange',layout)
queue.dataset.ready='yes'
let fetchingQueue=false
async function pendingRequests(){
 if(fetchingQueue||booking.hidden||document.hidden||$('#workspace').hidden||queue.querySelector('input:focus, input[data-draft]'))return
 const version=sessionVersion
 fetchingQueue=true
 try{
  const list=await api('/rest/v1/rpc/fc_queue_action','POST',{op:'list',payload:{}})
  if(version!==sessionVersion)return
  if(queue.querySelector('input:focus, input[data-draft]'))return
  queue.replaceChildren()
  const heading=document.createElement('h3')
  const unscheduled=rows.filter(r=>r.status==='Appointment Pending'&&!isHidden(r))
  heading.textContent='Pending appointments · '+(list.length+unscheduled.length)
  queue.append(heading)
  for(const r of unscheduled){
   const line=paymentLine(queue,'article',''),d=r.private_data||{}
   paymentLine(line,'strong',[d.customer_name,r.ticket_number,r.device.replace('\nRepair: ',' · '),d.intake_kind].filter(Boolean).join(' · '))
   paymentLine(line,'p',[d.service_address,d.customer_phone,d.intake_notes,d.requested_sku,d.price_cents!=null?money(d.price_cents):''].filter(Boolean).join(' · '))
   ticketVisit(line,r)
   paymentLine(line,'button','Edit repair').onclick=()=>{location.hash='repairs';setTimeout(()=>edit(r),60)}
  }
  for(const entry of list){
   const card=document.createElement('article'),description=document.createElement('p')
   description.textContent=[entry.customer,entry.phone,entry.address,new Date(entry.slot).toLocaleString(),entry.model,entry.part,entry.quality,entry.sku,'$'+(entry.cents/100).toFixed(2)].join(' · ')
   card.append(description)
   if(!entry.available)card.append('Check stock, price or time before approval. ')
   const proposed=entry.state==='Proposed'
   const when=document.createElement('input')
   when.type='datetime-local'
   when.oninput=()=>{if(when.value)when.dataset.draft='yes';else delete when.dataset.draft}
   if(proposed)card.append('Waiting for customer · '+new Date(entry.proposed_slot).toLocaleString())
   else card.append('Alternative time · '+Intl.DateTimeFormat().resolvedOptions().timeZone,when)
   for(const op of proposed?['reject']:['approve','reject','propose']){
    const btn=document.createElement('button')
    btn.textContent=op==='approve'?'Approve & reserve':op==='propose'?'Propose time':'Reject'
    btn.disabled=op==='approve'&&!entry.available
    btn.onclick=async()=>{
     const alt=new Date(when.value)
     if(op==='propose'&&!(alt>Date.now()))return alert('Choose a future time.')
     if(!confirm(btn.textContent+(op==='propose'?' '+alt.toLocaleString():'')+' — '+description.textContent+'?'))return
     delete when.dataset.draft
     when.disabled=true
     card.querySelectorAll('button').forEach(b=>b.disabled=true)
     try{
      if(op!=='reject')await plan({action:op,req:entry.id,revision:entry.revision,appointment:op==='propose'?alt.toISOString():entry.slot});else await api('/rest/v1/rpc/fc_queue_action','POST',{op,payload:{id:entry.id,revision:entry.revision,proposal:op==='propose'?alt.toISOString():null}})
      if(version!==sessionVersion)return
      document.dispatchEvent(new Event('fc-stock-changed'))
      await refresh()
      note('Request processed. Contact the customer to confirm the outcome.')
     }catch{note('Decision unconfirmed. Check the ticket and inventory before retrying.')}
     finally{pendingRequests()}
    }
    card.append(btn)
   }
   queue.append(card)
  }
 }catch{if(version===sessionVersion)queue.textContent='Pending requests unavailable. Refresh records.'}
 finally{fetchingQueue=false}
}
setInterval(pendingRequests,30000)
document.addEventListener('visibilitychange',pendingRequests)
let requestId=null,sessionVersion=0
$('#zone').textContent=Intl.DateTimeFormat().resolvedOptions().timeZone
function resetApproval(){
 fields.customerOK.checked=fields.ownerOK.checked=false
 requestId=null
}
const suggestions=$('#suggestions'),jobDate=$('#job-date'),slotStatus=$('#slot-status'),timePick=$('#job-time')
let optionsVersion=0,searchDelay
function ensureDay(){
 const today=eastern(Date.now())
 jobDate.min=today
 if(!jobDate.value)jobDate.value=localET(Date.now()).slice(11)>='18:00'?shift(today,1):today
}
const timeOptions=$('#time-options')
timeOptions.onchange=()=>{
 const pick=Array.from(suggestions.children).find(b=>b.dataset.time===timeOptions.value&&!b.disabled)
 if(pick)pick.click()
 else{fields.slot.value='';resetApproval();for(const b of suggestions.children)b.setAttribute('aria-pressed','false');slotStatus.textContent='Choose an available time.'}
}
function forgetTimes(){
 timeOptions.hidden=false;timeOptions.parentElement.hidden=false;timeOptions.disabled=true
 timeOptions.replaceChildren(new Option(!fields.sku.value?'Select a part first':!fields.address.value.trim()?'Enter a town first':!jobDate.value?'Choose a date first':'Checking availability…',''))
 clearTimeout(searchDelay);optionsVersion++;suggestions.replaceChildren()
 fields.slot.value='';timePick.min='09:30';timePick.value='';timePick.parentElement.hidden=true;timePick.required=false
 slotStatus.textContent='Select a part, enter a town and choose a date.'
}
let continuing=null
const isOrder=()=>fields.sku.selectedOptions[0]?.dataset.offer==='Order'
function orderMode(on){
 for(const el of [$('#pick-day'),slotStatus.parentElement,fields.customerOK.parentElement,fields.ownerOK.parentElement])el.style.display=on?'none':''
 for(const el of [jobDate,fields.customerOK,fields.ownerOK,fields.address])el.required=!on
 $('#order-note').hidden=!on
 $('#order-note').style.display=on?'block':'none'
 booking.querySelector('[type=submit]').textContent=on?'Save order · schedule later':'Review & reserve'
}
function queueSlots(){
 forgetTimes();resetApproval()
 if(!pendingMode&&!isOrder()&&(fields.sku.value||diagnosing)&&fields.address.value.trim()&&jobDate.value){
 slotStatus.textContent='Checking calendar…'
 searchDelay=setTimeout(checkSlots,400)
 }
}
booking.addEventListener('reset',()=>{forgetTimes();$('#part-hits').replaceChildren();$('#part-info').textContent=''})
async function selectTime(value,b,minutes){
 timeOptions.value=value
 fields.slot.value=value;resetApproval()
 for(const btn of suggestions.children)btn.setAttribute('aria-pressed',String(btn===b))
 slotStatus.textContent='Selected '+value.replace('T',' ')+' ET · Review checks both drives before booking.'
 feedback.textContent=''
 if(!minutes)return
 const v=optionsVersion
 const [trip]=await routeCheck(fields.address.value,[fromET(value).toISOString()],minutes)||[]
 if(v!==optionsVersion||fields.slot.value!==value)return
 if(!trip){slotStatus.textContent+=' Town estimate only. Verify travel manually.';return}
 const travel='Google Maps · '+trip.before.minutes+' min / '+trip.before.miles+' mi inbound'+(trip.after?' · '+trip.after.minutes+' min to next stop':'')
 if(!trip.fits){timeOptions.selectedOptions[0].disabled=true;timeOptions.value='';fields.slot.value='';b.disabled=true;b.setAttribute('aria-pressed','false');resetApproval();slotStatus.textContent=travel+' · Travel conflict. Choose another time.';return}
 slotStatus.textContent=value.replace('T',' ')+' ET · '+minutes+' min repair · '+travel
}
timePick.oninput=()=>{if(timePick.value)selectTime(jobDate.value+'T'+timePick.value);else fields.slot.value=''}
async function checkSlots(){
 if(pendingMode||isOrder())return
 forgetTimes();resetApproval()
 const v=optionsVersion,day=jobDate.value,addr=fields.address.value.trim()
 if((!fields.sku.value&&!diagnosing)||!addr||!day)return
 timeOptions.options[0].text='Check date and town'
 if(day<eastern(Date.now())){slotStatus.textContent='Choose today or a future date.';return}
 if(/rehobith/i.test(addr)){
 slotStatus.textContent='Check the spelling and town. '
 const fix=document.createElement('button');fix.type='button';fix.textContent='Use Rehoboth Beach, DE for travel'
 fix.onclick=()=>{fields.address.value=addr.replace(/rehobith/ig,'Rehoboth')+', Rehoboth Beach, DE';queueSlots()}
 suggestions.append(fix);return
 }
 slotStatus.textContent='Checking calendar and inventory…'
 timeOptions.options[0].text='Checking availability…'
 try{
 const d=diagnosing&&!continuing?await schedule({directIntake:true,stage:'options',address:addr,appointment:fromET(day+'T09:30').toISOString(),minutes:Number(fields.diagMinutes.value)}):await api(continuing?'/rest/v1/rpc/fc_received_options':'/rest/v1/rpc/fc_visit_options','POST',{ticket_id:continuing?.id,part_sku:fields.sku.value,rev:Number(fields.sku.selectedOptions[0].dataset.rev),location_text:addr,earliest:fromET(day+'T09:30').toISOString()})
 if(v!==optionsVersion)return
 if(d.refresh){await reloadParts();slotStatus.textContent='Stock changed. Check the part and price again.';return}
 if(d.manual){
 timeOptions.parentElement.hidden=true
 timePick.parentElement.hidden=false;timePick.required=true
 timePick.max='23:45'
 slotStatus.textContent=d.unknownTown?'Town not recognized. Include city and state or enter a time for manual route review.':'Enter a time. Confirm the repair duration and travel in Review.'
 return
 }
 const slots=d.times.filter(t=>eastern(t)===day)
 timeOptions.options[0].text=slots.length?'Select a time':'No openings'
 timeOptions.disabled=!slots.length
 const late=document.createElement('button')
 late.type='button';late.className='secondary';late.textContent='After 6 PM · Owner approval'
 late.onclick=()=>{forgetTimes();timeOptions.parentElement.hidden=true;timePick.parentElement.hidden=false;timePick.min='18:15';timePick.max='23:45';timePick.required=true;slotStatus.textContent='Choose an evening time. Travel and conflicts are checked during review.';timePick.focus()}
 suggestions.append(late)
 if(!slots.length){slotStatus.textContent='No openings on this date. Select a different day.';return}
 slotStatus.textContent=d.minutes+' min repair · Eastern time · Calendar and town travel checked. Google Maps checks the selected visit at review.'
 for(const t of slots){
 const b=document.createElement('button')
 b.type='button';b.textContent=new Date(t).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})
 b.dataset.time=localET(t);b.onclick=()=>selectTime(localET(t),b,d.minutes)
 timeOptions.add(new Option(b.textContent,b.dataset.time))
 suggestions.append(b)
 }
 }catch{if(v===optionsVersion){timeOptions.options[0].text='Refresh times';slotStatus.textContent='Could not check availability. Retry with Refresh times.'}}
}
$('#available-times').onclick=checkSlots
$('#job-next').onclick=()=>{ensureDay();jobDate.value=shift(jobDate.value,1);queueSlots()}
jobDate.onchange=queueSlots
const towns=['Bethany Beach, DE','Dagsboro, DE','Delmar, DE','Delmar, MD','Dewey Beach, DE','Fenwick Island, DE','Georgetown, DE','Laurel, DE','Lewes, DE','Millsboro, DE','Millville, DE','Milton, DE','Ocean View, DE','Rehoboth Beach, DE','Seaford, DE','Selbyville, DE','Berlin, MD','Bishopville, MD','Cambridge, MD','Fruitland, MD','Ocean City, MD','Ocean Pines, MD','Pocomoke City, MD','Princess Anne, MD','Salisbury, MD','Snow Hill, MD']
const townHits=document.createElement('div')
fields.address.parentElement.after(townHits)
fields.address.autocomplete='off'
booking.addEventListener('reset',()=>townHits.replaceChildren())
fields.address.oninput=()=>{
 townHits.replaceChildren()
 const q=fields.address.value.trim().toLowerCase().replace(/,? delaware$/,', de').replace(/,? maryland$/,', md')
 if(q)for(const town of towns.filter(t=>t.toLowerCase().startsWith(q))){
 const b=document.createElement('button')
 b.type='button';b.className='secondary';b.textContent=town
 b.onclick=()=>{fields.address.value=town;townHits.replaceChildren();queueSlots()}
 townHits.append(b)
 }
 queueSlots()
}
function discountPanel(price){
 const box=document.createElement('div')
 box.innerHTML='<div class="grid"><label>Discount type<select><option value="usd">USD ($)</option><option value="percent">Percent (%)</option></select></label><label>Discount<input type="number" min="0" step="0.01" placeholder="0.00"></label></div><label>Discount reason (optional, shown on receipt)<input maxlength="100"></label><p aria-live="polite"></p>'
 price.closest('label').after(box)
 const [amount,reason]=box.querySelectorAll('input'),kind=box.querySelector('select')
 function read(){
 const original=Math.round(price.valueAsNumber*100),value=Math.round((amount.valueAsNumber||0)*100)
 const cents=kind.value==='percent'?Math.round(original*value/10000):value
 const invalid=value>0&&(!Number.isFinite(original)||cents>original||kind.value==='percent'&&value>10000||!cents)
 amount.setCustomValidity(invalid?'Check discount and original price.':'')
 const total=original-cents
 box.querySelector('p').textContent=invalid?'Check discount and original price.':Number.isFinite(total)?'Original '+money(original)+' · Discount −'+money(cents)+' · Total '+money(total):''
 return {total,discount:!invalid&&value>0?{original,cents,kind:kind.value,value,reason:reason.value.trim()}:null}
 }
 function set(d){
 kind.value=d?.kind||'usd';amount.value=d?(d.value/100).toFixed(2):'';reason.value=d?.reason||''
 if(d)price.value=(d.original/100).toFixed(2)
 read()
 }
 price.form.addEventListener('input',read)
 price.form.addEventListener('reset',()=>queueMicrotask(read))
 return {read,set,box}
}
const newDiscount=discountPanel(fields.quote),editDiscount=discountPanel(form.elements.customer_price)
function initialPayment(){
 const deposit=continuing?0:Math.round((fields.deposit.valueAsNumber||0)*100)
 const {total,discount}=newDiscount.read()
 $('#initial-payment').style.display=continuing?'none':'block'
 fields.depositMethod.parentElement.hidden=!deposit
 fields.depositMethod.required=!!deposit
 fields.deposit.setCustomValidity(deposit>total?'Deposit exceeds the repair price.':'')
 $('#balance-preview').textContent=!Number.isFinite(total)?'Enter a repair price to see the balance.':deposit>total?'Deposit exceeds repair price.':'Paid '+money(deposit)+' · Balance '+money(total-deposit)
 return {...(discount&&!continuing?{discount}:{}),...(deposit?{deposit,method:fields.depositMethod.value}:{})}
}
booking.addEventListener('reset',()=>queueMicrotask(initialPayment))
booking.oninput=e=>{
 initialPayment()
 if(e.target.type!=='checkbox'){resetApproval();feedback.textContent=''}
}
function expanded(s){return phoneCatalog.name(s).replace(/\u0307/g,'').replace(/ı/g,'i').replace(/\bc[\s-]*port\b/g,'charging port').replace(/\b(1[1-9])\s*pm\b/g,'$1 pro max').replace(/\s+/g,' ').trim()}
function fullModel(i){
 const s=expanded(i.model)
 return i.brand==='Apple'&&/^(iphone\s*)?1[1-9] pro max$/.test(s)?'iPhone '+s.match(/\d+/)[0]+' Pro Max':i.model
}
let catalog=[],partEpoch=0,syncingJob=false
async function updateJob(){
 if(syncingJob||document.hidden||booking.hidden||$('#workspace').hidden||$('#cloud-view').dataset.panel!=='new'||document.querySelector('dialog[open]')||fields.sku.disabled)return
 syncingJob=true
 const id=partEpoch,v=optionsVersion
 try{
 const items=await api('/rest/v1/rpc/fc_inventory_list','POST',{})
 if(id!==partEpoch||v!==optionsVersion||booking.hidden||fields.sku.disabled||document.querySelector('dialog[open]'))return
 if(JSON.stringify(items)!==JSON.stringify(catalog)){
 catalog=items;showParts(fields.sku.value)
 $('#part-info').textContent='Inventory updated. Recheck the selected part and customer price.'
 return
 }
 if(diagnosing||pendingMode||!fields.sku.value||!fields.address.value.trim()||!jobDate.value||timePick.required||!suggestions.querySelector("[data-time]"))return
 const d=await api(continuing?'/rest/v1/rpc/fc_received_options':'/rest/v1/rpc/fc_visit_options','POST',{ticket_id:continuing?.id,part_sku:fields.sku.value,rev:Number(fields.sku.selectedOptions[0].dataset.rev),location_text:fields.address.value,earliest:fromET(jobDate.value+'T09:30').toISOString()})
 if(id!==partEpoch||v!==optionsVersion||booking.hidden||fields.sku.disabled||document.querySelector('dialog[open]'))return
 if(d.refresh||d.times&&d.times.map(localET).join()!==Array.from(suggestions.children,b=>b.dataset.time).join())queueSlots()
 }catch{if(v===optionsVersion)feedback.textContent='Live refresh unavailable. Check stock and times before booking.'}
 finally{syncingJob=false}
}
setInterval(updateJob,30000)
document.addEventListener('visibilitychange',updateJob)
const partSearch=$('#part-search')
let templateSource,templates
function showParts(sku=''){
 fields.sku.length=1
 const hits=$('#part-hits');hits.replaceChildren()
 const words=expanded(partSearch.value).split(/\s+/)
 hits.style.maxHeight='240px';hits.style.overflowY='auto'
 const rank=i=>i.offer==='Stock'&&i.on_hand>i.reserved&&i.repair_cents>0?0:i.on_hand>i.reserved?1:2
 for(const i of [...catalog].sort((a,b)=>rank(a)-rank(b))){
 const free=i.on_hand-i.reserved
 const name=[i.brand,fullModel(i),i.part,i.quality,i.sku].filter(Boolean).join(' · ')
 if(!words.every(w=>/^\d+$/.test(w)?expanded(fullModel(i)).match(/\d+/g)?.includes(w):expanded(name).includes(w))||i.offer==='Disabled')continue
 const held=continuing?.private_data.order_sku===i.sku
 if(continuing&&!held)continue
 const ok=held||i.offer==='Stock'&&free>0&&i.repair_cents>0
 const opt=new Option(name+' · '+(i.repair_cents?'$'+(i.repair_cents/100).toFixed(2):'Unpriced')+' · '+(held?'Reserved for this repair':ok?free+' available':i.offer==='Order'?'Special order':i.offer==='Review'?'Review required':'Unavailable'),i.sku)
 opt.dataset.offer=held?'Stock':i.offer;opt.dataset.rev=i.revision;opt.dataset.price=i.repair_cents
 fields.sku.add(opt)
 if((ok||i.offer==="Order"&&i.repair_cents>0)&&sku===i.sku)opt.selected=true
 if(partSearch.value.trim()&&(!sku||sku===i.sku&&!opt.selected)){
 const b=document.createElement('button')
 b.type='button';b.textContent=opt.textContent+(i.offer==='Review'?' · Verify & select':'');b.dataset.sku=i.sku
 if(ok||i.offer==='Order'&&i.repair_cents>0){
 b.textContent+=' · Select'
 b.onclick=()=>{
 if(fields.sku.value===i.sku)return
 fields.sku.value=i.sku
 fields.sku.onchange()
 $('#part-info').textContent='Selected part · Search again to change it.'
 }
 }else b.onclick=()=>openRepairPart(i.sku)
 hits.append(b)
 }
 }
 let suggestions=0
 if(partSearch.value.trim()&&!sku&&!continuing){
 if(templateSource!==catalog){
 templateSource=catalog
 templates=phoneCatalog.missing(catalog).map(i=>{
 const label=[i.brand,i.model,i.part,i.quality].join(' · ')
 return {i,label,search:expanded(label),digits:expanded(i.model).match(/\d+/g)||[]}
 })
 }
 for(const {i,label,search,digits} of templates){
 if(!words.every(w=>/^\d+$/.test(w)?digits.includes(w):search.includes(w)))continue
 const b=document.createElement('button')
 b.type='button';b.textContent=label+' · Catalog only · 0 available · Set up part'
 b.onclick=()=>document.dispatchEvent(new CustomEvent('fc-model-part',{detail:i}))
 hits.append(b)
 if(++suggestions===24)break
 }
 }
 const model=expanded(partSearch.value).match(/^(?:iphone\s*)?(\d{1,2})(?:\s+(pro max|pro|mini|plus))?$/)
 if(model){
 const label='iPhone '+model[1]+(model[2]?' '+model[2].replace(/\b\w/g,c=>c.toUpperCase()):'')
 const add=document.createElement('button')
 add.type='button';add.textContent='+ Add part for '+label
 add.onclick=()=>document.dispatchEvent(new CustomEvent('fc-model-part',{detail:label}))
 hits.append(add)
 }
 $('#part-info').textContent=fields.sku.length===1?'No saved matches. Add a part or save the Excel preview to cloud.':(fields.sku.length-1)+' matches · Type to filter, then click a result. Orders can be scheduled later.'
 fields.sku.onchange()
 if(fields.sku.value)$('#part-info').textContent='Selected part · Search again to change it.'
 if(suggestions)$('#part-info').textContent=(fields.sku.length-1)+' saved matches · '+suggestions+' catalog options shown. Set up pricing and stock or order before assigning.'
 feedback.textContent=!suggestions&&fields.sku.length===1?'No matching parts. Add a part or change your search.':''
}
const reservation=$('#reservation-state')
function openRepairPart(sku){
 fields.sku.value=''
 fields.sku.onchange()
 if(sku)document.dispatchEvent(new CustomEvent('fc-edit-part',{detail:sku}))
}
function partState(){
 const choice=fields.sku.selectedOptions[0]
 orderMode(isOrder())
 setMode()
 if(diagnosing&&!continuing&&!isOrder()&&!choice?.value){reservation.textContent='Diagnostic · No part selected · No stock change';return}
 if(choice?.value){
 reservation.textContent=choice.textContent+' — '+(continuing?'Scheduling '+continuing.ticket_number+' · Preference: '+(continuing.private_data.order_note||'None'):isOrder()?'Order for '+(fields.customer.value.trim()||'customer')+' · Save below. No stock or time reserved.':'Selected for '+(fields.customer.value.trim()||'this repair')+(pendingMode?' · Reserved when saved.':' · Not reserved yet. Confirm with Book & reserve.'))
 reservation.style.background='#fff2ce';return
 }
 const match=fields.sku.length===2?fields.sku.options[1]:null
 if(match&&match.dataset.offer==='Review'){
 reservation.style.background='#fff2ce'
 reservation.textContent=match.textContent+' — Not selected. Click Verify & select above, confirm the part details and save as Stock to see appointment times.'
 return
 }
 reservation.style.background=choice?.value?'#fff2ce':'#edf4f4'
 reservation.textContent=choice?.value?'Selected for '+(fields.customer.value.trim()||'this repair')+' · Not reserved yet. Confirm with Book & reserve.':'No part selected'
}
fields.customer.addEventListener('input',partState)
booking.addEventListener('reset',()=>{continuing=null;newDiscount.box.hidden=false;orderMode(false);reservation.textContent='No part selected';reservation.style.background='#edf4f4'})
fields.sku.onchange=e=>{
 if(e&&fields.sku.value)return openRepairPart(fields.sku.value)
 partState()
 const price=fields.sku.selectedOptions[0]?.dataset.price
 newDiscount.box.hidden=!!continuing
 newDiscount.set(null)
 fields.quote.value=price?(price/100).toFixed(2):''
 initialPayment()
 for(const b of $('#part-hits').children)b.setAttribute('aria-pressed',String(b.dataset.sku===fields.sku.value))
 queueSlots()
}
partSearch.oninput=()=>{
 if(!continuing&&/^diag/i.test(partSearch.value.trim())){
 const b=document.createElement('button')
 b.type='button';b.textContent='Diagnostic · Inspection only · Optional part'
 b.onclick=()=>toggleDiagnosis(true)
 $('#part-hits').replaceChildren(b);$('#part-info').textContent='Choose Diagnostic to inspect the device.';return
 }
 showParts()
}
partSearch.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#part-hits button')?.click()}}
async function reloadParts(sku){
 const id=++partEpoch,version=sessionVersion
 $('#part-hits').replaceChildren();$('#part-info').textContent='Loading inventory…'
 resetApproval();forgetTimes();catalog=[];fields.sku.length=1;fields.quote.value=''
 partState()
 try{
 const items=await api('/rest/v1/rpc/fc_inventory_list','POST',{})
 if(version!==sessionVersion||id!==partEpoch)return
 catalog=items;showParts(sku)
 }catch{$('#part-info').textContent=feedback.textContent='Inventory unavailable. Refresh parts to retry.'}
}
$('#get-parts').onclick=()=>reloadParts()
document.addEventListener('fc-part-added',e=>{
 document.querySelectorAll('[data-parts-ticket]').forEach(el=>el.reloadTicketParts?.())
 if(booking.hidden||$('#cloud-view').dataset.panel!=='new')return
 partSearch.value=e.detail.sku;reloadParts(e.detail.sku)})
booking.onsubmit=async e=>{
 e.preventDefault()
 if(!continuing&&!isOrder()&&(pendingMode||diagnosing))return savePendingOrDiagnostic()
 const version=sessionVersion
 if(!fields.sku.value){feedback.textContent='Search and select a part first.';partSearch.focus();return}
 if(continuing&&(isOrder()||fields.sku.value!==continuing.private_data.order_sku)){alert('Select the received stock item for this ticket.');return}
 if(isOrder()){
 const customer=fields.customer.value.trim(),phone=fields.phone.value.trim()
 if(!customer||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))){feedback.textContent='Enter a name and valid phone number.';return}
 const p={...initialPayment(),action:'order',req:requestId??=crypto.randomUUID(),customer,phone,customer_email:fields.customerEmail.value.trim(),address:fields.address.value.trim(),note:[fields.preferredDay.value,fields.preferredTime.value&&'After '+fields.preferredTime.value+' ET',fields.preference.value.trim()].filter(Boolean).join(' · '),customer_price:newDiscount.read().total,part_sku:fields.sku.value,version_no:Number(fields.sku.selectedOptions[0].dataset.rev)}
 if(p.deposit&&!confirm('Record '+money(p.deposit)+' received via '+p.method+' for '+customer+'?'))return
 const controls=Array.from(fields).filter(n=>!n.disabled)
 controls.forEach(n=>n.disabled=true)
 try{
 const number=await api(p.deposit?'/rest/v1/rpc/fc_initial_payment':'/rest/v1/rpc/fc_special_order','POST',{p})
 if(version!==sessionVersion)return
 booking.reset();fields.sku.length=1;resetApproval();ensureDay()
 await reloadParts()
 if(version!==sessionVersion)return
 reservation.style.background='#ccf5df'
 reservation.textContent=feedback.textContent='✓ '+number+' · Item Ordered for '+customer+' · No appointment. '+(p.deposit?'Paid '+money(p.deposit)+' · Balance '+money(p.customer_price-p.deposit):'No deposit.')+' See Repairs.'
 await refresh().catch(()=>{})
 }catch{if(version===sessionVersion)feedback.textContent='Order not confirmed. Check Repairs and refresh inventory before retrying.'}
 finally{controls.forEach(n=>n.disabled=false)}
 return
 }
 if(!fields.slot.value||fields.slot.value.slice(0,10)!==jobDate.value){feedback.textContent='Choose an available time before review.';slotStatus.scrollIntoView({block:'center'});return}
 const time=fromET(fields.slot.value)
 if(!(time>Date.now())||!fields.customer.value.trim()||!/^\d{7,15}$/.test(fields.phone.value.replace(/\D/g,''))){
  feedback.textContent='Enter a name, phone number and future appointment.';return
 }
 if(!booking.reportValidity()||booking.querySelector('[type=submit]').disabled)return
 requestId??=crypto.randomUUID()
 const body={...initialPayment(),customer_price:newDiscount.read().total,req:continuing?.id||requestId,customer:fields.customer.value.trim(),phone:fields.phone.value.trim(),customer_email:fields.customerEmail.value.trim(),part_sku:fields.sku.value,version_no:Number(fields.sku.selectedOptions[0].dataset.rev),appointment:time.toISOString(),customer_agreed:fields.customerOK.checked,owner_agreed:fields.ownerOK.checked}
 const controls=Array.from(fields).filter(n=>!n.disabled)
 controls.forEach(n=>n.disabled=true)
 feedback.textContent='Saving ticket and reservation…'
 try{
  const id=(await plan({...body,action:'part',address:fields.address.value})).ticket
  if(version!==sessionVersion)return
  if(!id)throw Error()
  const description=fields.sku.selectedOptions[0].textContent.split(' · $')[0]
  booking.reset();catalog=[];fields.sku.length=1;resetApproval();ensureDay();await reloadParts()
  if(version!==sessionVersion)return
  reservation.style.background='#ccf5df'
  reservation.textContent='✓ Last booking · Reserved for '+body.customer+' · '+description
  feedback.textContent='Booked and reserved. Refresh records to see the ticket.'
  document.dispatchEvent(new Event('fc-stock-changed'))
  try{await refresh();if(version===sessionVersion)feedback.textContent='Booked and reserved · '+(rows.find(r=>r.id===id)?.ticket_number||'Saved online')}catch{}
 }catch(err){
  if(['Cancelled','Time off','Outside hours'].includes(err.message)){feedback.textContent='Not booked. Review the appointment time.';return}
  if(version===sessionVersion){
   reservation.textContent='Reservation unconfirmed · Check Repairs before retrying.'
   feedback.textContent='Save unconfirmed. Check saved records before changing anything. Retrying unchanged uses the same request ID.'
  }
 }finally{controls.forEach(n=>n.disabled=false)}
}
function directory(){
 const people=new Map()
 function add(name,phone,email,ticket){
  name=String(name||'').trim();phone=String(phone||'').trim();email=String(email||'').trim()
  if(!name&&!phone&&!email)return
  const key=JSON.stringify([name.toLowerCase(),digits(phone)||email.toLowerCase()||ticket?.id])
  if(!people.has(key))people.set(key,{name,phone,email,tickets:[]})
  const person=people.get(key)
  if(!person.email)person.email=email
  if(ticket)person.tickets.push(ticket)
 }
 for(const r of rows){
  const d=r.private_data||{}
  add(d.customer_name,d.customer_phone,d.customer_email,r)
 }
 for(const c of contacts)add(c.full_name,c.phone,c.email)
 try{
  const local=JSON.parse(localStorage.getItem('fixChillRepairManager.v1')||'{}')
  for(const c of local.customers||[])add(c.fullName,c.phone,c.email)
 }catch{}
 return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name))
}
function personText(x){return [x.name||'Name missing',x.phone||'No phone',x.email||'No email'].join(' · ')}
function showCustomers(out){
 $('#cloud-info').textContent='Includes hidden and cancelled repairs. Select a customer for contact links and repair history.'+(contactError?' Imported contacts unavailable.':'')
 const search=document.createElement('input'),list=document.createElement('div'),count=document.createElement('p')
 search.type='search';search.placeholder='Search all customers by name, phone, email or ticket number'
 search.setAttribute('aria-label',search.placeholder)
 out.append(search,count,list)
 const latest=x=>Math.max(0,...x.tickets.map(r=>Date.parse(r.created_at)||0))
 const people=directory().sort((a,b)=>latest(b)-latest(a))
 const draw=()=>{
 list.replaceChildren()
 const q=search.value.trim().toLowerCase()
 const found=q?people.filter(x=>[x.name,x.email,x.phone,...x.tickets.flatMap(t=>[t.ticket_number,t.private_data?.customer_email])].some(v=>String(v||'').toLowerCase().includes(q))||(/^[+()\d .-]+$/.test(q)&&digits(q)&&digits(x.phone).includes(digits(q)))):people.slice(0,10)
 count.textContent=found.length+' of '+people.length+' customers'+(!q&&people.length>10?' · Latest 10 by repair date':'')
 for(const x of found){
  const group=document.createElement('details')
  group.style.overflowWrap='anywhere'
  paymentLine(group,'summary',personText(x))
  if(digits(x.phone))paymentLine(group,'a','Call '+x.phone).href='tel:'+x.phone.replace(/[^+0-9]/g,'')
  if(/^[^@\s]+@[^@\s]+$/.test(x.email)){
   group.append(' · ')
   paymentLine(group,'a','Email '+x.email).href='mailto:'+encodeURIComponent(x.email).replace('%40','@')
  }
  for(const r of x.tickets){
   const b=paymentLine(group,'button',[r.ticket_number,r.device,r.status,isHidden(r)&&'Hidden',balanceText(r)].filter(Boolean).join(' · '))
   b.type='button';b.className='secondary';b.onclick=()=>edit(r)
   const receipts=paymentLine(group,'button','Receipts · '+r.ticket_number)
   receipts.type='button'
   const entries=paymentLine(group,'div','')
   receipts.onclick=()=>busy(receipts,async()=>{
    if(entries.childElementCount){entries.replaceChildren();return}
    const version=sessionVersion
    const data=await readAgain(()=>payments({ticket:r.id}))
    if(version!==sessionVersion)return
    historyBox(entries,data.history.filter(x=>x.ticket===r.ticket_number),data.tickets).open=true
   })
  }
  list.append(group)
 }
 if(!list.children.length)list.textContent=q?'No matching customers.':'No saved customers.'
 }
 search.oninput=draw;draw()
}
function cloudView(){
 const key=location.hash.slice(1)
 const title=new Map([['customers','Repair history by customer'],['appointments','Appointments'],['waiting','Parts waiting']]).get(key)
 const out=$('#cloud-results')
 out.replaceChildren()
 $('#cloud-view').hidden=!title
 booking.hidden=key!=='appointments'
 if(!booking.hidden)pendingRequests()
 if(!title)return
 $('#cloud-heading').textContent=title
 $('#cloud-info').textContent='From saved cloud tickets · Select a record to edit it.'
 if(key==='customers')return showCustomers(out)
 const entries=rows.filter(r=>key==='waiting'?['Waiting for Part','Item Ordered','Item Shipped'].includes(r.status):r.status!=='Cancelled'&&!finished(r.status)&&r.private_data?.appointment)
 if(key==='appointments')entries.sort((a,b)=>Date.parse(a.private_data.appointment)-Date.parse(b.private_data.appointment))
 for(const r of entries){
  const d=r.private_data||{},b=document.createElement('button')
  b.type='button';b.className='secondary'
  b.textContent=[key==='appointments'&&new Date(d.appointment).toLocaleString(),d.customer_name,d.customer_phone,r.ticket_number,r.device,r.status].filter(Boolean).join(' · ')
  b.onclick=()=>edit(r)
  out.append(b,document.createElement('br'))
 }
 if(!entries.length)out.textContent='No matching cloud tickets.'
}
function route(){
 dashboard()
 if($('#workspace').hidden){
  catalog=[];sessionVersion++;queue.replaceChildren();booking.reset();fields.sku.length=1;resetApproval();feedback.textContent=''
  $('#cloud-results').replaceChildren();$('#local-tickets').replaceChildren();localTickets=[];return
 }
 cloudView()
 if(location.hash==='#import'){$('#legacy-import').open=true;$('#legacy-import').scrollIntoView()}
 if(location.hash==='#repairs')window.scrollTo(0,0)
}
new MutationObserver(route).observe($('#workspace'),{attributes:true,attributeFilter:['hidden']})
window.addEventListener('hashchange',route)
const hiddenToggle=document.createElement('button')
hiddenToggle.type='button';hiddenToggle.className='secondary'
let viewingHidden=false
const isHidden=r=>r.private_data?.hidden_status===r.status?!!r.private_data.hidden_repair:r.status==='Cancelled'
hiddenToggle.onclick=()=>{viewingHidden=!viewingHidden;renderTickets();hiddenToggle.focus({preventScroll:true})}
hiddenToggle.style.marginTop='18px'
layout()
const finder=$('#lookup'),results=$('#found')
let contacts=[],contactError=false,lookupVersion=0
const norm=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').trim()
const digits=v=>String(v||'').replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'')
function closeSearch(){results.hidden=true;results.replaceChildren();finder.value='';if(location.hash==='#stock')document.dispatchEvent(new Event('fc-stock-search'))}
async function loadContacts(){
 const n=++lookupVersion
 contacts=[];contactError=false
 if($('#workspace').hidden){closeSearch();return}
 try{
 const data=await api('/rest/v1/rpc/fc_contacts','POST',{batch:[]})
 if(n!==lookupVersion)return
 contacts=data
 }catch{if(n===lookupVersion)contactError=true}
 if(location.hash==='#customers'&&!$('#workspace').hidden)cloudView()
 if(finder.value)findPeople()
}
const customerHits=$('#customer-hits')
booking.addEventListener('reset',()=>customerHits.replaceChildren())
for(const input of [fields.customer,fields.phone,fields.customerEmail]){
 input.addEventListener('input',()=>{
  customerHits.replaceChildren()
  const q=norm(input.value)
  if(!q||continuing)return
  for(const x of directory().filter(x=>input===fields.phone?digits(q)&&digits(x.phone).includes(digits(q)):norm(input===fields.customer?x.name:x.email).includes(q)).slice(0,6)){
   const b=paymentLine(customerHits,'button',personText(x))
   b.type='button';b.className='secondary';b.style.overflowWrap='anywhere'
   b.onclick=()=>{
    fields.customer.value=x.name;fields.phone.value=x.phone;fields.customerEmail.value=x.email
    customerHits.replaceChildren();partState();resetApproval()
   }
  }
 })
 input.addEventListener('keydown',e=>{if(e.key==='Escape')customerHits.replaceChildren()})
}
function findPeople(){
 if(location.hash==='#stock'){
 results.hidden=true;results.replaceChildren()
 document.dispatchEvent(new CustomEvent('fc-stock-search',{detail:finder.value}))
 return
 }
 const q=norm(finder.value)
 results.replaceChildren()
 results.hidden=!q
 if(!q||$('#workspace').hidden)return
 const matches=[],seen=new Set()
 const phoneQuery=/^[+()\d\s.-]+$/.test(q)&&digits(q).length>=3
 function add(name,phone,email,ticket,device,record,source){
 const key=[norm(name),digits(phone),norm(email),norm(ticket)].join('|')
 if(seen.has(key))return
 if(![name,email,ticket,phone].some(v=>norm(v).includes(q))&&!(phoneQuery&&digits(phone).includes(digits(q)))&&!(ticket&&/^[a-z]*[\s-]*\d+$/i.test(q)&&norm(ticket).replace(/[\s-]/g,'').includes(q.replace(/[\s-]/g,''))))return
 seen.add(key);matches.push({name,phone,email,ticket,device,record,source})
 }
 for(const r of rows){
 const d=r.private_data||{}
 add(d.customer_name,d.customer_phone,d.customer_email,r.ticket_number,r.device,r,'Repair')
 }
 for(const c of contacts)add(c.full_name,c.phone,c.email,null,null,null,'Contact')
 try{
 const local=JSON.parse(localStorage.getItem('fixChillRepairManager.v1')||'{}')
 const customers=new Map((local.customers||[]).map(c=>[c.id,c]))
 for(const t of local.tickets||[]){
 const c=customers.get(t.customerId)||{}
 add(t.customerName||c.fullName,t.customerPhone||c.phone,t.customerEmail||c.email,t.ticketNumber,t.deviceModel,null,'Browser ticket')
 }
 for(const c of customers.values())add(c.fullName,c.phone,c.email,null,null,null,'Browser contact')
 }catch{results.textContent='Browser records unavailable. '}
 const count=document.createElement('small')
 count.textContent=matches.length+' matches'+(contactError?' · Imported contacts unavailable':'')
 results.append(count)
 for(const x of matches){
 const row=document.createElement('div'),info=document.createElement('strong')
 info.textContent=[x.name,x.ticket,x.device,x.phone,x.email,x.source].filter(Boolean).join(' · ')
 row.append(info)
 if(x.record){
 const open=document.createElement('button')
 open.textContent='View ticket'
 open.onclick=()=>{
 closeSearch()
 const show=()=>{viewingHidden=rows.some(r=>r.ticket_number===x.ticket&&isHidden(r));$('#ticket-search').value=x.ticket;renderTickets();$('#saved').scrollIntoView()}
 if(location.hash==='#repairs')show()
 else{addEventListener('hashchange',show,{once:true});location.hash='repairs'}
 }
 row.append(open)
 }
 if(x.name||x.phone){
 const use=document.createElement('button')
 use.textContent='New repair'
 use.className='secondary'
 use.onclick=()=>{
 if((fields.customer.value||fields.phone.value)&&!confirm('Replace the current appointment draft?'))return
 closeSearch();booking.reset();resetApproval();fields.customer.value=x.name||'';fields.phone.value=x.phone||'';fields.customerEmail.value=x.email||''
 $('#start-job').click()
 }
 row.append(use)
 }
 results.append(row)
 }
}
finder.oninput=findPeople
finder.onkeydown=e=>{if(e.key==='Escape')closeSearch()}
const lookupHint=finder.placeholder
function lookupMode(){
 closeSearch()
 finder.placeholder=location.hash==='#stock'?'Search inventory by model, part or SKU':lookupHint
 finder.setAttribute('aria-label',location.hash==='#stock'?'Find parts':'Find customer or ticket')
}
addEventListener('hashchange',lookupMode)
lookupMode()
new MutationObserver(loadContacts).observe($('#workspace'),{attributes:true,attributeFilter:['hidden']})

function resetShare(){linkTicket='';$('#recipient-email').value='';$('#email-customer').hidden=true;$('#email-customer').removeAttribute('href');$('#customer-code').value='';$('#customer-message').value='';}
function updateEmail(){
 const input=$('#recipient-email'),email=input.value.trim(),link=$('#tracking-link').value,button=$('#email-customer');
 const valid=email&&input.checkValidity()&&!/[\r\n]/.test(email)&&link;button.hidden=!valid;
 if(!valid){button.removeAttribute('href');return;}
 const subject='Fix & Chill - Repair '+linkTicket;
 const body=$('#customer-message').value;
 const gmail=new URL('https://mail.google.com/mail/');gmail.search=new URLSearchParams({authuser:'fixandchill1@gmail.com',view:'cm',fs:'1',to:email,su:subject,body}).toString();button.href=gmail.href;
}
$('#recipient-email').addEventListener('input',updateEmail);
$('#customer-message').addEventListener('input',updateEmail);
$('#create-ticket').onclick=()=>{clear();$('#editor').hidden=false;$('#editor').scrollIntoView();form.elements.ticket_number.focus()}
$('#close-editor').onclick=()=>{$('#editor').hidden=true;clear()}
function clear(){form.querySelector('[data-edit-parts]')?.remove();editorPayments(null);$('#editor').hidden=true;resetShare();form.reset();editing=null;sourceId=null;$('#editor-title').textContent='New repair record';$('#links').hidden=true;$('#tracking-link').value='';}
function lock(){balances.clear();payDialog.close();payDialog.replaceChildren();finance.replaceChildren();dashboardVersion++;FC_SESSION.clear();accessToken='';rows=[];$('#ticket-search').value='';$('#search-count').textContent='';$('#tickets').replaceChildren();$('#workspace').hidden=true;$('#login').hidden=false;clear();}
async function api(path,method='GET',body,auth=true){
 const headers={apikey:cfg.publishableKey,'Content-Type':'application/json'};
 if(auth){accessToken=await FC_SESSION.access();if(!accessToken)throw Error('Please sign in.');headers.Authorization='Bearer '+accessToken;headers.Prefer='return=representation';}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
 try{
  const r=await fetch(cfg.projectUrl+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal,cache:'no-store'});
  if(!r.ok){if(path.endsWith("/fc_time_off")&&(await r.text()).includes("active appointment overlap"))throw Error("Active appointment");if(r.status===401&&auth){lock();throw Error('Your session expired. Sign in again. Unsaved changes were cleared.');}if(r.status===409)throw Error('That ticket number already exists. Edit the saved record instead.');throw Error(auth?'Request failed. Check your connection and administrator permissions.':'Sign in failed. Check your email and password.');}
  return r.status===204?null:await r.json();
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('Connection unavailable. Please retry. A save may have reached the server; refresh records before creating it again.');throw e;}
 finally{clearTimeout(timer);}
}
async function busy(button,fn){button.disabled=true;try{await fn();}catch(e){note(e.message);}finally{button.disabled=false;}}
function statusLabel(s){return s==='Repair Finished'?'Repair Done':s}
statuses.forEach(s=>{
 const opt=new Option(statusLabel(s),s)
 opt.hidden=['Appointment Pending','Repair Completed','Delivered','Refunded'].includes(s)
 form.elements.status.add(opt)
})
$('#login-form').addEventListener('submit',e=>{e.preventDefault();busy(e.submitter,async()=>{
 const f=e.target;const result=await api('/auth/v1/token?grant_type=password','POST',{email:f.elements.email.value.trim(),password:f.elements.password.value},false);f.elements.password.value='';FC_SESSION.set(result,$('#stay-signed-in').checked);accessToken=result.access_token;
 try{const admins=await api('/rest/v1/fc_admins?select=user_id&user_id=eq.'+encodeURIComponent(result.user.id));if(!admins.length)throw Error('This account is not authorized to manage repairs.');await refresh();loadLocal();$('#login').hidden=true;$('#workspace').hidden=false;note('Signed in. Updates are saved online.');}catch(err){lock();throw err;}
 });});
$('#logout').addEventListener('click',()=>{const token=accessToken;lock();note('Signed out of this page.');if(token)fetch(cfg.projectUrl+'/auth/v1/logout',{method:'POST',headers:{apikey:cfg.publishableKey,Authorization:'Bearer '+token}}).catch(()=>{});});
let editStamp
function edit(r){clear();editStamp=r.updated_at;editorPayments(r);form.elements.customer_price.value=r.private_data?.price_cents==null?'':r.private_data.price_cents/100;editDiscount.set(r.private_data?.discount);$('#editor').hidden=false;editing=r.id;sourceId=r.source_id;['ticket_number','device','status','estimated_completion','public_message'].forEach(k=>form.elements[k].value=r[k]||'');const parts=FC_FORMAT.device(r.device);form.elements.device.value=parts.device;form.elements.repair_type.value=parts.repair;
if(canAssign(r)){
 const box=document.createElement('div')
 box.dataset.editParts='true'
 box.style.gridColumn='1 / -1'
 form.elements.repair_type.closest('label').after(box)
 ticketParts(box,r,true)
}
['customer_name','customer_phone','customer_email'].forEach(k=>form.elements[k].value=r.private_data?.[k]||'');$('#editor-title').textContent='Edit '+r.ticket_number;form.scrollIntoView({behavior:'smooth'});}
let balances=new Map()
function balanceText(r){
 const x=balances.get(r.id)
 if(!x)return 'Balance unavailable'
 if(!x.entries&&!x.current_record)return 'Verify payment history'
 const paid='Paid '+money(x.paid)
 if(['Cancelled','Refunded'].includes(r.status))return paid+' · Closed'
 if(x.total==null)return paid+' · Price pending'
 const left=x.total-x.paid-(x.credited||0)
 return paid+(left<0?' · Overpaid '+money(-left):' · Balance '+money(left))
}
async function refresh(){
 const v=sessionVersion
 const data=await payments({}).catch(()=>null)
 if(v!==sessionVersion)return
 balances=new Map((data?.tickets||[]).map(x=>[x.id,x]))
 rows=await api('/rest/v1/fc_repair_tickets?select=id,source_id,ticket_number,device,status,estimated_completion,public_message,tracking_enabled,tracking_expires_at,updated_at,created_at,private_data&order=updated_at.desc,id.desc');
 renderTickets();cloudView();dashboard();if(finder.value)findPeople();
}
$('#ticket-search').addEventListener('input',renderTickets);
const partQuery=s=>phoneCatalog.name(String(s||'')).replace(/(\d)(?=pro|mini|plus)/g,'$1 ').replace(/\b(1[1-9])\s*pm\b/g,'$1 pro max').replace(/pro\s*max/g,'pro max').replace(/\s+/g,' ').trim()
function partMatches(match,model,terms){
 return terms.every(t=>/^\d+$/.test(t)?(model.match(/\d+/g)||[]).includes(t):match.includes(t))
}
function canAssign(r){return !r.private_data?.order_sku||!['Item Ordered','Item Shipped','Waiting for Part'].includes(r.status)}
function ticketParts(card,r,inline=false){
 card.dataset.partsTicket=r.id
 const add=(parent,tag,text)=>{
  const n=document.createElement(tag);n.textContent=text;parent.append(n);return n
 }
 const button=(parent,label,fn)=>{const b=add(parent,'button',label);b.type='button';b.onclick=fn}
 const panel=add(card,'details','')
 add(panel,'summary',inline?'Assign / manage parts':'Assigned Parts')
 const body=add(panel,'div','')
 let busy=false,baseline=[],items=[],changes=[],prices={...r.private_data?.part_prices}
 const price=form.elements.customer_price,type=form.elements.repair_type
 let suggested=type.value,initialType=type.value,reviewed=false,correction=''
 const fallback=r.private_data?.intake_kind==='Diagnostic Required'?'Diagnostic':''
 if(inline){
  add(panel,'small','Add or remove parts, then Save repair record to confirm stock and price.')
  card.draft=()=>({changes,baseline,prices,busy})
 }
 function stage(op,item,line){
  if(!inline||busy||!card.isConnected)return
  const sku=item.sku
  const previous=changes.find(c=>c.sku===sku)
  const cents=prices[sku]??item.repair_cents??0
  changes=changes.filter(c=>c.sku!==sku)
  if(!previous)changes.push({op,sku,rev:line?.revision??item.revision,hold:line?.hold})
  if(op==='hold')prices[sku]=cents
  const before=Math.round((price.valueAsNumber||0)*100)
  const next=before+(previous?-previous.delta:op==='hold'?cents:-cents)
  if(!previous)changes[changes.length-1].delta=next>=0?next-before:0
  if(cents>0&&next>=0){
   price.value=next?(next/100).toFixed(2):''
   price.dispatchEvent(new Event('input',{bubbles:true}))
  }
  panel.lastQuery='';panel.edited=true
  draw()
 }
 function draw(){
   body.replaceChildren()
   const lines=baseline.filter(l=>!changes.some(c=>c.op==='release'&&c.hold===l.hold)).concat(changes.filter(c=>c.op==='hold').map(c=>({...c,state:'draft'})))
   const active=lines.filter(l=>['held','used','draft'].includes(l.state))
   if(inline&&changes.length){
    add(body,'strong','Unsaved parts · Check the price before saving.')
   }
   if(inline&&card.isConnected&&panel.edited&&type.value===suggested){
    const oldParts=baseline.filter(l=>['held','used'].includes(l.state)).map(l=>items.find(i=>i.sku===l.sku)?.part)
    const keep=initialType.split(' + ').filter(t=>t&&!/^diagnostic$/i.test(t)&&!oldParts.includes(t))
    const current=active.map(l=>items.find(i=>i.sku===l.sku)?.part).filter(Boolean)
    suggested=changes.length?[...new Set([...keep,...current])].join(' + ').slice(0,120)||fallback:initialType
    type.value=suggested
   }
   for(const line of active){
    const item=items.find(i=>i.sku===line.sku)
    const row=add(body,'div',[item?.model,item?.part,item?.quality,line.sku,line.state==='draft'?'Pending save':line.state==='held'?'Assigned':'Installed'].filter(Boolean).join(' · ')+' ')
    row.style.marginBlock='14px'
    if(inline&&item&&!finished(r.status)&&!['Cancelled','Refunded'].includes(r.status)&&['held','draft'].includes(line.state)){
     button(row,'Remove Part',()=>stage('release',item,line))
     if(line.state==='held'&&!changes.length){
      const advanced=add(row,'details','')
      add(advanced,'summary','Advanced options')
      add(advanced,'p','Repair Done deducts assigned parts automatically. Early installation changes stock immediately.')
      button(advanced,'Mark installed',()=>update('use',line))
     }
    }
   }
   const history=baseline.filter(l=>!['held','used'].includes(l.state))
   if(finished(r.status)||['Cancelled','Refunded'].includes(r.status))return
   if(!inline){
    button(body,'Add / remove parts',()=>{
     if(editing!==r.id||!form.querySelector('[data-edit-parts]'))edit(r)
     const box=form.querySelector('[data-edit-parts]')
     box?.scrollIntoView({block:'center'})
     if(box)box.querySelector('details').open=true
    })
    return
   }
   if(!reviewed&&card.isConnected&&r.status==='Appointment Pending'&&type.value===initialType&&history.length&&!changes.length){
    reviewed=true
    const stale=history.filter(l=>l.state==='released').map(l=>items.find(i=>i.sku===l.sku)).find(i=>i&&i.part===initialType)
    if(stale&&!active.length){
     type.value=suggested=initialType=fallback
     const d=r.private_data,summary=balances.get(r.id)
     const clearPrice=summary&&summary.paid===0&&!summary.credited&&!d.discount&&!d.checkout_extras?.length&&stale.repair_cents>0&&d.price_cents===stale.repair_cents&&Math.round(price.valueAsNumber*100)===d.price_cents
     if(clearPrice){price.value='';editDiscount.set(null)}
     correction='Previous part released. Review the updated service and '+(clearPrice?'cleared price':'price')+', then save the repair record.'
    }
   }
   if(correction&&!changes.length)add(body,'p',correction)
   if(!r.private_data?.customer_name?.trim()){add(body,'p','Save the customer name before assigning a part.');return}
   const extra=add(body,'details','')
   const hasParts=active.length>0
   add(extra,'summary',hasParts?'+ Add another part':'Search all parts')
   extra.open=!hasParts
   const search=add(extra,'input','')
   search.type='search'
   search.placeholder='Search model, part or SKU'
   search.setAttribute('aria-label',search.placeholder)
   search.value=panel.lastQuery||''
   const info=add(extra,'small','')
   const results=add(extra,'div','')
   results.style.cssText='max-height:300px;overflow:auto;display:grid;gap:6px;grid-template-columns:minmax(0,1fr)'
   const normalize=partQuery
   const pool=items.concat(phoneCatalog.missing(items)).map(i=>{
    const model=normalize(i.model)
    const iphone=i.brand==='Apple'&&/^1[1-9](?: |$)/.test(model)?'iPhone ':''
    const title=[i.brand,iphone+model,i.part,i.quality,i.sku].filter(Boolean).join(' · ')
    const assigned=i.sku&&active.some(l=>l.sku===i.sku)
    const removed=changes.some(c=>c.sku===i.sku&&c.op==='release')
    const free=i.on_hand-i.reserved+(removed?1:0)
    const ok=removed||(!assigned&&!i.virtual&&i.offer==='Stock'&&free>0)
    const status=removed?'Available to re-add':i.virtual?'Catalog only':assigned?'Already assigned':i.offer!=='Stock'?i.offer:free>0?free+' available':i.reserved?'Fully reserved':'Out of stock'
    const label=title+' · '+(i.repair_cents>0?'$'+(i.repair_cents/100).toFixed(2):'Unpriced')+' · '+status
    return {i,ok,label,match:normalize(title+' '+i.model)+' '+String(i.sku||'').toLowerCase(),rank:ok?0:i.virtual?2:1}
   }).sort((a,b)=>a.rank-b.rank)
   search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
   search.oninput=()=>{
    panel.lastQuery=search.value
    const terms=normalize(search.value).split(/\s+/)
    if(!search.value.trim()){info.textContent='Type a model, part or SKU to search.';results.replaceChildren();return}
    const list=pool.filter(x=>partMatches(x.match,String(x.i.model),terms))
    info.textContent=list.length?list.length+' matches · Available stock first':'No matches in saved inventory or catalog'
    results.replaceChildren()
    results.scrollTop=0
    let offset=0
    function more(){
     for(const {i,ok,label} of list.slice(offset,offset+40)){
      const row=add(results,'div',label+' ')
      row.style.overflowWrap='anywhere'
      if(ok)button(row,'Add Part',()=>stage('hold',i))
      else if(i.offer!=='Disabled')button(row,i.virtual?'Set up part':'View / edit stock',()=>{
       panel.lastQuery='';search.value='';search.oninput();extra.open=false
       document.dispatchEvent(new CustomEvent(i.virtual?'fc-model-part':'fc-edit-part',{detail:i.virtual?i:i.sku}))
      })
     }
     offset+=40
     if(offset<list.length)button(results,'Show more',e=>{e.currentTarget.remove();more()})
    }
    more()
   }
   search.oninput()
   if(!changes.length)button(body,'Reload parts',()=>update())
 }
 async function update(op='list',line={}){
  if(busy||changes.length)return
  if(op==='use'&&!confirm('Mark installed and deduct one '+line.sku+' now?'))return
  busy=true
  body.replaceChildren()
  add(body,'p','Checking cloud stock…')
  try{
   baseline=await api('/rest/v1/rpc/fc_ticket_part','POST',{t:r.id,op,s:line.sku??null,h:line.hold??null,rev:line.revision??null,approved:false})
   if(op==='use'){
    const states=baseline.map(l=>l.state)
    const b=balances.get(r.id)
    if(b)b.part_states=states
    for(const target of document.querySelectorAll('[data-parts-ticket]')){
     if(target===card||target.dataset.partsTicket!==String(r.id))continue
     const badge=target.querySelector('[data-part-state]')
     if(badge)badge.textContent=partLabel(r,states)
     target.reloadTicketParts?.()
    }
    document.dispatchEvent(new Event('fc-stock-changed'))
   }
   items=await api('/rest/v1/rpc/fc_inventory_list','POST',{})
   draw()
  }catch{
   body.replaceChildren()
   add(body,'p','Stock status unconfirmed. Reload the assignment before retrying.')
   button(body,'Reload parts',()=>update())
  }finally{busy=false}
 }
 card.reloadTicketParts=()=>{if(panel.open)update()}
 panel.ontoggle=card.reloadTicketParts
 panel.open=inline
}
async function showTracking(r,replace=false){
 if(replace&&!confirm('Generate a new link for '+r.ticket_number+'? The previous link will stop working.'))return
 const v=sessionVersion
 const token=await api('/rest/v1/rpc/fc_tracking_code','POST',{t:r.id,replace_link:replace})
 if(v!==sessionVersion)return
 if(!token){alert('This older link cannot be retrieved, or tracking is disabled or expired. Use Create / replace tracking link if needed.');return}
  const link=new URL('https://fixandchillphonerepair.com/t/');link.hash=FC_FORMAT.shortToken(token);$('#tracking-link').value=link.href;$('#customer-code').value=FC_FORMAT.shortToken(token);$('#customer-message').value='Fix & Chill — Repair '+r.ticket_number+'\nTrack your repair: '+link.href+'\nKeep this link private.';linkTicket=r.ticket_number;$('#recipient-email').value=r.private_data?.customer_email||'';updateEmail();$('#links').hidden=false;
 note('Tracking link ready for '+r.ticket_number+'. Keep it private.')
 if(replace)await refresh()
 $('#links').scrollIntoView({behavior:'smooth'})
}
function renderTickets(){
 const query=$('#ticket-search').value.trim().toLocaleLowerCase(),digits=query.replace(/\D/g,'');
 const matches=rows.filter(r=>{const d=r.private_data||{};return [r.ticket_number,r.device,d.customer_name,d.customer_email,d.customer_phone].some(v=>String(v||'').toLocaleLowerCase().includes(query))||(digits.length>=3&&/^[+()\d\s.-]+$/.test(query)&&String(d.customer_phone||'').replace(/\D/g,'').includes(digits));});
 const hiddenCount=matches.filter(isHidden).length
 if(!hiddenCount)viewingHidden=false
 hiddenToggle.textContent=(viewingHidden?'Collapse hidden':'Hidden')+' ('+hiddenCount+')'
 hiddenToggle.setAttribute('aria-expanded',String(viewingHidden))
 const visible=matches.filter(r=>!isHidden(r)).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))
 const shown=query?visible:visible.slice(0,5)
 $('#search-count').textContent=shown.length+' of '+rows.filter(r=>!isHidden(r)).length+' visible repairs'+(!query&&visible.length>5?' · Latest 5 · Search all repairs above':'')
 $('#tickets').replaceChildren();if(!rows.length){$('#tickets').textContent='No online records yet.';return;}
 if(!matches.length){$('#tickets').textContent='No matching repair records.';return;}
 if(hiddenCount)$('#tickets').append(hiddenToggle)
 shown.concat(matches.filter(isHidden)).forEach(r=>{
 const hidden=isHidden(r)
 if(hidden&&!viewingHidden)return
 const card=document.createElement('article'),h=document.createElement('h3'),p=document.createElement('p');h.textContent=[r.ticket_number,r.private_data?.customer_name||'Customer name not added',r.device.replace('\nRepair: ',' / ')].join(' — ');p.textContent=statusLabel(r.status)+(r.private_data?.price_cents!=null?' · $'+(r.private_data.price_cents/100).toFixed(2):'')+' · Tracking '+(r.tracking_enabled&&new Date(r.tracking_expires_at)>new Date()?'active until '+new Date(r.tracking_expires_at).toLocaleDateString('en-US',{timeZone:'America/New_York'}):'inactive');card.append(h,p);repairSummary(card,r);ticketVisit(card,r);const contact=document.createElement('p');contact.textContent=[r.private_data?.customer_phone,r.private_data?.customer_email].filter(Boolean).join(' | ');if(contact.textContent)card.append(contact);
 if(r.private_data?.order_sku){
 const d=r.private_data,info=document.createElement('p')
 info.textContent=[d.order_sku,d.order_quality,d.service_address,d.order_note].filter(Boolean).join(' · ')
 card.append(info)
 if(d.appointment&&['Item Ordered','Item Shipped','Waiting for Part'].includes(r.status)){
  const release=paymentLine(card,'button','Release appointment · Keep order')
  release.type='button'
  release.onclick=()=>busy(release,async()=>{
   if(!confirm('Remove this appointment from the calendar? The order, part assignment and payments will stay on this ticket.'))return
   const saved=await api('/rest/v1/fc_repair_tickets?id=eq.'+r.id+'&updated_at=eq.'+encodeURIComponent(r.updated_at),'PATCH',{status:r.status})
   if(!saved.length||saved[0].private_data.appointment)throw Error('Refresh and check the appointment.')
   if(editing===r.id)clear()
   await refresh()
   note('Appointment released. The order is still open.')
  })
 }
 if(['Item Ordered','Item Shipped','Waiting for Part','Item Received'].includes(r.status)&&!d.appointment){
 scheduleOrderButton(card,r)
 }
 }
 for(const [label,fn] of [['Edit',async()=>edit(r)],['View tracking link',()=>showTracking(r)],['Create / replace tracking link',()=>showTracking(r,true)],['Disable tracking',async()=>{const updated=await api('/rest/v1/fc_repair_tickets?id=eq.'+r.id,'PATCH',{tracking_enabled:false,tracking_token_hash:null});if(!updated.length)throw Error('Record was not updated.');resetShare();$('#links').hidden=true;$('#tracking-link').value='';await refresh();note('Tracking disabled for '+r.ticket_number); } ],[hidden?'Unhide':'Hide',async()=>{
 const hide=!isHidden(r)
 if(hide&&!confirm('Hide '+r.ticket_number+' from Repairs? Appointments, stock, tracking and payments stay unchanged. Find it under Hidden.'))return
 const saved=await api('/rest/v1/fc_repair_tickets?id=eq.'+r.id+'&updated_at=eq.'+encodeURIComponent(r.updated_at),'PATCH',{private_data:{...r.private_data,hidden_status:r.status,hidden_repair:hide}})
 if(!saved.length)throw Error('Record changed. Refresh and try again.')
 if(editing===r.id)clear()
 await refresh();note(r.ticket_number+(hide?' moved to Hidden.':' visible in Repairs.'))
 }]]){
 const b=document.createElement('button');b.textContent=label;b.className='secondary';b.addEventListener('click',()=>busy(b,fn));card.append(b);
 }
 paymentLine(card,'strong',balanceText(r)).style.display='block'
 const pay=paymentLine(card,'button','Payments')
 pay.onclick=()=>busy(pay,()=>checkout(r.id))
 if(canAssign(r))ticketParts(card,r);$('#tickets').insertBefore(card,hidden||!hiddenCount?null:hiddenToggle);
 });
}
form.addEventListener('submit',e=>{e.preventDefault();busy(e.submitter,async()=>{
 const record=Object.fromEntries(['ticket_number','device','status','estimated_completion','public_message'].map(k=>[k,form.elements[k].value.trim()]));if(!record.ticket_number||!record.device)throw Error('Ticket number and device are required.');record.device=FC_FORMAT.combined(record.device,form.elements.repair_type.value.trim());if(sourceId)record.source_id=sourceId;record.private_data={...(rows.find(r=>r.id===editing)?.private_data||{}),...Object.fromEntries(['customer_name','customer_phone','customer_email'].map(k=>[k,form.elements[k].value.trim()]))};
 if(record.status==='Cancelled'&&rows.find(r=>r.id===editing)?.status!=='Cancelled'&&!confirm('Cancel the entire repair, remove its appointment and release unused parts? Payments stay recorded.'))return
 if(record.private_data.paused_visit&&!['Cancelled','Appointment Pending'].includes(record.status)){alert('Use Schedule appointment to confirm a new visit.');return}
 if(record.status==='Booked'&&record.private_data.order_sku&&!record.private_data.appointment){
 alert('Save Item Received when the part arrives, then choose Schedule received part to confirm the date and time.')
 return
 }
 if(form.elements.customer_price.value!=='')record.private_data.price_cents=editDiscount.read().total
 else delete record.private_data.price_cents
 const deal=editDiscount.read().discount
 if(deal)record.private_data.discount=deal
 else delete record.private_data.discount
 const original=rows.find(r=>r.id===editing)
 if(original?.private_data?.order_sku&&original.private_data.appointment&&['Item Ordered','Item Shipped','Waiting for Part'].includes(record.status)&&!confirm('Release the appointment and return to waiting for the part? The part stays assigned and payments are unchanged.'))return
 if(original&&record.status==='Item Received'&&original.status!==record.status&&original.private_data.order_sku&&!original.private_data.appointment){
  const i=(await api('/rest/v1/rpc/fc_inventory_list','POST',{})).find(x=>x.sku===original.private_data.order_sku)
  if(!i)throw Error('Order part missing. Refresh inventory.')
  const choice=await receiptChoice(original,i)
  if(!choice)return
  record.private_data.receipt_choice=choice
 }
 if(original&&finished(record.status)&&!finished(original.status)&&!confirm('Finish repair and deduct all parts still reserved for this ticket?'))return
 const draft=form.querySelector('[data-edit-parts]')?.draft?.()
 const changed=draft?.changes.length>0
 if(changed){
  if(['Cancelled','Refunded'].includes(record.status)&&draft.changes.some(c=>c.op==='hold')){alert('Remove new parts before cancelling.');return}
  record.private_data.part_prices={...draft.prices}
  for(const c of draft.changes)if(c.op==='release')delete record.private_data.part_prices[c.sku]
 }
 const isNew=!editing;const saved=changed?await api('/rest/v1/rpc/fc_save_repair_parts','POST',{t:editing,stamp:editStamp,patch:record,baseline:draft.baseline,changes:draft.changes}).catch(()=>{alert('Save could not be confirmed. Refresh and check stock and ticket before retrying.');throw Error('Check stock and ticket before retrying.')}):await api('/rest/v1/fc_repair_tickets'+(editing?'?id=eq.'+editing+(editStamp?'&updated_at=eq.'+encodeURIComponent(editStamp):''):''),editing?'PATCH':'POST',record);if(!saved.length)throw Error('No record was saved. Refresh and try again.');editing=saved[0].id;editStamp=saved[0].updated_at;editorPayments(saved[0]);$('#editor-title').textContent='Edit '+record.ticket_number;await refresh();if(changed||isNew||finished(record.status)||record.status==='Cancelled'||original?.status!==record.status){edit(saved[0]);document.dispatchEvent(new Event('fc-stock-changed'))}note('Saved online. Customer tracking reflects these fields.');if(isNew&&saved[0].tracking_enabled)await showTracking(saved[0]);
 });});
function loadLocal(){
 const list=$('#local-tickets');list.replaceChildren(new Option('Choose a ticket',''));localTickets=[];
 try{
  const data=JSON.parse(localStorage.getItem('fixChillRepairManager.v1')||'{}')
  localTickets=Array.isArray(data.tickets)?data.tickets:[]
  localTickets.forEach((t,i)=>{
   const online=rows.some(r=>(t.id&&r.source_id===t.id)||r.ticket_number===t.ticketNumber)
   list.add(new Option((online?'Online match · ':'Review · ')+t.ticketNumber+' — '+(t.deviceModel||''),String(i)))
  })
 }catch(_){note('Local records could not be read. Online records are available.')}
}
$('#load-local').addEventListener('click',()=>{
 const index=$('#local-tickets').value
 if(index===''){note('Choose a local ticket first.');return}
 const t=localTickets[Number(index)],existing=rows.find(r=>(t.id&&r.source_id===t.id)||r.ticket_number===t.ticketNumber)
 if(existing){edit(existing);note('Already online. Review the current cloud record.');return}
 clear();$('#editor').hidden=false;sourceId=t.id||null
 const f=form.elements
 f.ticket_number.value=t.ticketNumber||''
 f.device.value=[t.deviceBrand,t.deviceModel].filter(Boolean).join(' ')
 f.status.value=statuses.includes(t.status)?t.status:'Booked'
 f.estimated_completion.value=t.estimatedCompletion||''
 f.public_message.value=t.publicMessage||''
 form.scrollIntoView();note('Review the local ticket and add contact details before saving online.')
})
$('#reload').addEventListener('click',e=>busy(e.target,async()=>{await refresh();await showVisits();loadLocal();note('Records refreshed.');}));$('#new-ticket').addEventListener('click',()=>{clear();$('#editor').hidden=false});
$('#copy-link').addEventListener('click',e=>busy(e.target,async()=>{try{await navigator.clipboard.writeText($('#tracking-link').value);note('Tracking link copied.');}catch(_){$('#tracking-link').select();note('Select and copy the link manually.');}}));
$('#copy-customer-message').addEventListener('click',e=>busy(e.target,async()=>{try{await navigator.clipboard.writeText($('#customer-message').value);note('Customer message copied. Send it by text or email.');}catch(_){$('#customer-message').select();note('Select and copy the message manually.');}}));

(async()=>{if(!FC_SESSION.saved())return;const button=$('#login-form button');button.disabled=true;note('Restoring your session...');try{accessToken=await FC_SESSION.access();const admins=await api('/rest/v1/fc_admins?select=user_id');if(!admins.length)throw Error('This account is not authorized.');await refresh();loadLocal();$('#login').hidden=true;$('#workspace').hidden=false;note('Signed in.');}catch(e){lock();note('Please sign in again. '+e.message);}finally{button.disabled=false;}})();
setMode()
window.addEventListener('storage',e=>{if(e.key===FC_SESSION.key&&!e.newValue){lock();note('Signed out on this device.');}});
})();
