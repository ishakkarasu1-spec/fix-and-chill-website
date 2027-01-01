(()=>{
'use strict';
const D=StockData,workspace=document.querySelector('#workspace'),box=document.createElement('section');
box.id='stock';
box.innerHTML=`<details><summary>Cloud inventory & pricing</summary>
<p>New Repair and AI use saved cloud inventory. Enter total quantities, not additions. Preview changes and select Save to cloud. To offer a part, set Repair USD and select Stock or Order.</p>
<fieldset disabled><button id="refreshStock">Refresh stock</button><button id="addStock">+ Add part / model</button>
<button id="uploadStock">Upload Excel / CSV</button> <button id="exportStock" class="secondary">Download stock CSV</button>
<details id="bulk"><summary>Import Excel or CSV</summary>
<a href="FixChill-Stock-Count.xlsx?v=43" download>Download zero-count Excel catalog</a> · <a href="inventory-template.xlsx" download>Original template</a>
<p>Choose a file, preview changes and select Save to cloud. Use Stock Count sheets, fill Inventory or use the iPhone, Samsung and iPad count sheets if Inventory is empty. Set Offer to Stock for available parts or Order for special orders. Up to 1,000 changes. Blank count rows add missing parts as Review and keep existing stock unchanged. Use revision 0 for new parts. Keep revisions when editing exports. Blank optional fields clear old values. Omitted items stay unchanged.</p>
<label>Preview file<input type="file" accept=".xlsx,.csv"></label><div id="file-report" role="status"></div></details>
<form hidden autocomplete="off"><h3>Part details</h3><div class="fields"></div>
<p>On hand includes held units. Select Stock for available parts, Order for special orders or Review for unverified items. Enter the full repair price in USD.</p>
<button>Preview changes</button><button type="button" class="secondary" id="cancelEdit">Cancel</button></form>
<div id="review" hidden><h3>Review changes</h3><div id="diff"></div><button id="confirmStock">Save to cloud</button><button id="discard" class="secondary">Discard</button></div>
<label class="check-row"><input type="checkbox"> Low stock only</label>
<label class="check-row"><input type="checkbox" id="removed-stock"> Deleted / disabled parts only</label>
<div id="counts" role="status"></div>
<button type="button" id="browse-parts" aria-controls="parts">Show parts</button>
<span id="part-pages" hidden><button type="button" id="prev-parts">Previous</button> <span id="page-number"></span> <button type="button" id="next-parts">Next</button></span>
<div id="parts"></div></fieldset>
<p id="stockNote" role="status"></p></details>`;
workspace.querySelector('#reload').after(box);
const modal=document.createElement('dialog')
modal.id='part-modal'
document.body.append(modal)
const $=s=>box.querySelector(s)||modal.querySelector(s), form=$('form'),panel=$('details'),file=$('[type=file]'),f={},search=document.querySelector('#lookup'),low=$('[type=checkbox]');
let items=[],pending=[],epoch=0,editing=false;
const note=s=>{$('#stockNote').textContent=s};
function node(tag,text,parent){const el=document.createElement(tag);el.textContent=text;parent.append(el);return el}
function fill(el,opts){el.replaceChildren(...opts.map(v=>new Option(v,v)))}
D.fields.forEach((k,i)=>{
 const label=node('label',D.labels[i],$('.fields'));
 const el=f[k]=node(k in D.options||k==='quality'?'select':'input','',label);
 if(D.options[k])fill(el,k==='offer'?D.options[k]:[...D.options[k],'Other']);
 if(k==='revision')el.readOnly=true;
 if(['on_hand','low_alert'].includes(k))el.inputMode='numeric';
 if(k.endsWith('_cents'))el.inputMode='decimal';
});
const custom={}
for(const k of ['brand','part']){
 const el=custom[k]=node('input','',f[k].parentElement)
 el.placeholder='Enter '+k+' name';el.maxLength=k==='brand'?80:120
}
function quality(){
 for(const k in custom){
 const active=f[k].value==='Other'
 custom[k].hidden=!active;custom[k].required=active;custom[k].disabled=!active||f[k].disabled
 }
 const choices=D.grades(f.brand.value,f.model.value.trim(),f.part.value),old=f.quality.value;
 fill(f.quality,choices.length?choices:['Not offered']);
 if(choices.includes(old))f.quality.value=old;
}
[f.brand,f.model,f.part].forEach(el=>el.oninput=quality);
const review=$('#review'),anchor=form.parentNode,afterReview=review.nextSibling
function exitModal(){
 if(!modal.open)return
 for(const el of form.querySelectorAll('[data-compact]')){el.hidden=false;delete el.dataset.compact}
 delete f.quality.dataset.verifyScreen
 form.querySelector('button').textContent='Preview changes'
 form.querySelector('h3').textContent='Part details'
 modal.close()
 anchor.insertBefore(form,afterReview)
 anchor.insertBefore(review,afterReview)
}
function cancel(){
 exitModal()
 editing=false;pending=[];form.reset();form.hidden=true;$('#review').hidden=true;$('#diff').replaceChildren();file.value='';
}
function edit(item,fromRepair=false){
 cancel();editing=!!item&&!item.virtual;
 const v=D.values(item||{on_hand:1,brand:'Apple',part:'Screen',revision:0,offer:'Review',low_alert:1});
 D.fields.forEach((k,i)=>{f[k].value=v[i];if(k!=='revision')f[k].disabled=editing&&(i===0||i<5&&(fromRepair||item.reserved>0))});
 f.sku.placeholder='Optional · auto-generated if blank'
 f.sku.parentElement.firstChild.textContent=editing?'SKU · fixed':'SKU (optional)'
 for(const k in custom){
 custom[k].value=''
 if(item&&!D.options[k].includes(item[k])){f[k].value='Other';custom[k].value=item[k]}
 }
 quality();if(item)f.quality.value=item.quality;
 form.hidden=false;form.scrollIntoView({block:'start'});
}
const removed=$('#removed-stock')
let expanded=false,page=0
const size=4
$('#browse-parts').onclick=()=>{expanded=!expanded;page=0;render()}
$('#prev-parts').onclick=()=>{page--;render()}
$('#next-parts').onclick=()=>{page++;render()}
function filterParts(){
 expanded=!!search.value.trim()||low.checked||removed.checked
 page=0;render()
}
function normalizePart(text){
 return phoneCatalog.name(text).replace(/\u0307/g,'').replace(/ı/g,'i').replace(/\bc[\s-]*port\b/g,'charging port').replace(/[^a-z0-9]+/g,' ')
 .replace(/iphone\s*(\d+)/g,'iphone $1').replace(/(\d+)\s*pm\b/g,'$1 pro max').replace(/promax/g,'pro max').trim()
}
function render(){
 const list=$('#parts');list.replaceChildren();
 const words=normalizePart(search.value).split(/ +/)
 const pool=(removed.checked||low.checked?items:items.concat(phoneCatalog.missing(items))).filter(r=>(r.offer==='Disabled')===removed.checked)
 const found=pool.filter(r=>{
 if(low.checked&&(r.offer!=='Stock'||r.on_hand-r.reserved>r.low_alert))return false
 const model=r.brand==='Apple'&&/^\s*\d/.test(r.model)?'iPhone '+r.model:r.model
 const requested=normalizePart(search.value).match(/\biphone (\d+[cse]?|xs max|xs|xr|x)\b/)
 if(requested){
 const actual=normalizePart(model).match(/\biphone (\d+[cse]?|xs max|xs|xr|x)\b/)?.[1]
 if(actual!==requested[1]&&(!/^\d+$/.test(requested[1])||actual?.replace(/[cse]$/,'')!==requested[1]))return false
 }
 const key=normalizePart([model,r.sku,r.brand,r.part,r.quality,r.plp_sku,r.ms_sku].join(' '))
 return words.every(w=>key.includes(w)||key.replaceAll(' ','').includes(w))
 })
 $('#counts').textContent=found.length+' of '+pool.length+' parts · '+pool.filter(x=>!x.virtual).length+' saved · '+pool.reduce((n,x)=>n+x.on_hand,0)+' units on hand'+(low.checked?' · Low stock filter active':'')+(removed.checked?' · Deleted / disabled':'')+(found.length?'':' · No matches. Clear filters or add a part.')
 if(search.value.trim())found.sort((a,b)=>Number(normalizePart(b.model)===normalizePart(search.value))-Number(normalizePart(a.model)===normalizePart(search.value)))
 const pages=Math.ceil(found.length/size)
 page=Math.max(0,Math.min(page,pages-1))
 $('#browse-parts').textContent=expanded?'Hide parts':'Show parts'
 $('#browse-parts').setAttribute('aria-expanded',String(expanded))
 $('#browse-parts').disabled=!found.length
 $('#part-pages').hidden=!expanded||pages<2
 $('#page-number').textContent=(page+1)+' / '+pages
 $('#prev-parts').disabled=page===0
 $('#next-parts').disabled=page>=pages-1
 if(!expanded)return
 for(const r of found.slice(page*size,(page+1)*size)){
 const card=node('article','',list),free=r.on_hand-r.reserved;
 node('strong',r.model+' · '+r.part,card);
 node('div',(r.virtual?'Catalog':r.sku)+' / '+r.quality,card);
 node('div',r.offer+' · '+(r.repair_cents==null?'Unpriced':'$'+(r.repair_cents/100).toFixed(2)),card);
 node('div',r.on_hand+' on hand · '+r.reserved+' held · '+free+' free',card);
 if(r.offer==='Stock'&&free<=r.low_alert)node('strong','Low stock ',card);
 node('button','Edit',card).onclick=()=>edit(r);
 if(r.virtual)continue
 const del=node('button',removed.checked?'Restore':'Delete',card)
 del.style.background=removed.checked?'#326965':'#a32d35'
 del.disabled=r.reserved>0&&!removed.checked
 if(del.disabled)del.title='Release reserved units first.'
 del.onclick=async()=>{
 if(pending.length||!form.hidden){alert('Save or cancel the open changes first.');return}
 const restoring=r.offer==='Disabled'
 if(!confirm(r.model+' · '+r.part+' · '+r.sku+'\n'+(restoring?'Restore to Review?':'Remove from active inventory and new repairs? History is kept. You can restore this part.')))return
 const values=D.values(r);values[12]=restoring?'Review':'Disabled'
 try{await load(D.validate([values],items))}catch(e){alert(e.message)}
 }
 if(removed.checked)continue
 for(const delta of [1,-1]){
 const btn=node('button',delta>0?'+1':'−1',card)
 btn.disabled=delta<0&&free<=0
 btn.onclick=()=>{
 if(pending.length||!form.hidden)return
 const values=D.values(r)
 values[5]=String(r.on_hand+delta)
 try{preview([values])}catch(e){note(e.message)}
 }
 }
 }
}
async function rpc(name,data,id){
 const token=await FC_SESSION.access();
 if(id!==epoch||workspace.hidden)throw Error('Sign in again.');
 const res=await fetch(FC_CLOUD.projectUrl+'/rest/v1/rpc/fc_inventory_'+name,{method:'POST',headers:{apikey:FC_CLOUD.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error(res.status===401||res.status===403?'Sign in with an owner account.':'Request failed. Refresh and check revisions, variants and quantities.');
 return res.json();
}
async function load(rows){
 const id=++epoch;$('fieldset').disabled=true;note(rows?'Saving…':'Loading…');
 try{
 if(rows)await rpc('save',{rows_in:rows},id);
 const data=await rpc('list',{},id);
 if(id!==epoch||workspace.hidden)return;
 const added=modal.open&&rows?.[0]
 items=data;cancel();
 if(added)document.dispatchEvent(new CustomEvent('fc-part-added',{detail:added}));render();note(rows?'Saved '+rows.length+' item(s).':'Cloud stock loaded.');
 }catch(e){if(id===epoch){if(modal.open)alert(e.message);cancel();items=[];render();note((rows?'Save unconfirmed. Refresh before retrying. ':'')+e.message)}}
 finally{if(id===epoch)$('fieldset').disabled=false}
}
function preview(raw,correction=false){
 const changes=D.validate(raw,items,correction),diff=$('#diff');diff.replaceChildren();
 pending=[];
 for(const r of changes){
 const old=items.find(x=>x.sku===r.sku),v=D.values(r),prior=D.values(old||{});
 const lines=v.flatMap((s,i)=>s===prior[i]?[]:[D.labels[i]+': '+(prior[i]||'—')+' → '+(s||'—')]);
 if(!lines.length)continue;
 pending.push(r);node('strong',r.sku+' · '+r.model,diff);node('p',lines.join(' · '),diff);
 }
 if(!pending.length){note('No changes.');return false}
 const summary=document.createElement('p')
 summary.textContent=pending.length+' changes · '+pending.filter(r=>r.offer==='Review').length+' for review. Review items are not offered to customers. Add missing Repair USD and choose Stock or Order in Inventory. Check all quantities and prices before saving.'
 diff.prepend(summary);
 form.hidden=true;$('#review').hidden=false;$('#review').scrollIntoView({block:'start'});note('');
}
form.onsubmit=e=>{
 e.preventDefault()
 try{
 const data=[D.fields.map(k=>custom[k]&&f[k].value==='Other'?custom[k].value:f[k].value)]
 if(!modal.open)return preview(data,editing)
 if($('fieldset').disabled)return
 if(/^ipad/i.test(f.model.value.trim())&&f.part.value==='Screen'&&(!f.quality.value||['Aftermarket','Genuine Apple'].includes(f.quality.value)))throw Error('Choose Digitizer (touch glass), LCD (display), or Display Assembly (both) under Quality.')
 const [part]=D.validate(data,items,editing&&!!modal.querySelector('[data-verify-screen]'))
 const old=items.find(i=>i.sku===part.sku)
 if(!part.repair_cents||part.offer!=='Order'&&(part.offer!=='Stock'||part.on_hand<=(old?.reserved??0)))throw Error('Set a repair price and choose Order or available Stock. No part assigned.')
 if(old&&D.values(old).every((v,i)=>v===D.values(part)[i])){
 cancel();document.dispatchEvent(new CustomEvent('fc-part-added',{detail:part}))
 }else load([part])
 }catch(err){alert(err.message)}
}
$('#uploadStock').onclick=()=>file.click();
file.onchange=async()=>{
 const selected=file.files[0];if(!selected)return;
 const id=epoch;cancel();$('fieldset').disabled=true;
 const report=$('#file-report');report.replaceChildren();$('#bulk').open=true;
 try{
 if(selected.size>3000000)throw Error('Maximum file size is 3 MB.');
 const rows=/\.xlsx$/i.test(selected.name)?await readInventoryWorkbook(selected,items):D.csv(await selected.text());
 if(id!==epoch)return
 const empty=rows.unfilled||[]
 const data=rows.length?D.sheet(rows):[]
 const msg=node('p',selected.name+' · File read. '+data.length+' rows to check. '+empty.length+' blank count rows preserved as existing parts or new Review entries.',report)
 if(empty.length){
 const details=node('details','',report);node('summary','Preview unfilled parts ('+empty.length+')',details)
 const list=node('div','',details);list.style.cssText='max-height:240px;overflow:auto'
 for(const line of empty)node('div',line,list)
 }
 if(!data.length||preview(data)===false){
 msg.textContent+=' No changes to save. Existing inventory is unchanged.'
 note('File read. No stock changes.');report.scrollIntoView({block:'center'})
 }
 }catch(e){if(id===epoch){note(selected.name+" · "+e.message);$("#stockNote").scrollIntoView({block:"center"})}}
 finally{if(id===epoch)$('fieldset').disabled=false}
};
$('#confirmStock').onclick=()=>{if(pending.length&&!$('fieldset').disabled)load(pending)};
$('#discard').onclick=$('#cancelEdit').onclick=cancel;
$('#refreshStock').onclick=()=>load();
let polling=false;
function canSync(){
 return panel.open&&!document.hidden&&!workspace.hidden&&!$('fieldset').disabled&&form.hidden&&!pending.length&&$('#review').hidden;
}
async function syncInventory(){
 if(polling||!canSync())return;
 const id=epoch;
 polling=true;
 try{
  const latest=await rpc('list',{},id);
  if(id!==epoch||!canSync())return;
  if(!Array.isArray(latest))throw Error();
  if(JSON.stringify(latest)!==JSON.stringify(items)){items=latest;render()}
  note('Cloud stock checked at '+new Date().toLocaleTimeString());
 }catch{
  if(id===epoch&&canSync())note('Cloud sync failed. Stock may be outdated. Refresh before editing.');
 }finally{polling=false}
}
setInterval(syncInventory,30000);
document.addEventListener('visibilitychange',syncInventory);
document.addEventListener('fc-stock-changed',syncInventory);
modal.oncancel=e=>{e.preventDefault();if(!$('fieldset').disabled)cancel()}
async function repairPart(sku,model){
 if(!form.hidden||pending.length){alert('Finish the pending changes in Inventory first.');return}
 try{
 const id=++epoch
 items=await rpc('list',{},id)
 if(id!==epoch||workspace.hidden)return
 const item=sku?items.find(r=>r.sku===sku):null
 if(sku&&!item)throw Error()
 const template=model?.virtual?model:null
 if(template&&items.some(r=>phoneCatalog.key(r)===phoneCatalog.key(template)))return alert('Part already saved. Refresh parts and select it.')
 edit(item||template,true);if(!item||item.offer==='Review')f.offer.value='Stock'
 {
 form.querySelector('button').textContent='Save & assign to repair'
 form.querySelector('h3').textContent='Save to inventory and select for this repair. Book & reserve holds one unit. No Excel upload needed.'
 }
 if(model&&!template){f.model.value=model;f.on_hand.value='';quality()}
 if(/^ipad/i.test(f.model.value.trim())&&f.part.value==='Screen'&&['Aftermarket','Genuine Apple'].includes(f.quality.value)){
 if(!item||item.offer==='Review'&&!item.reserved){
 if(item){
 f.quality.disabled=false
 f.quality.dataset.verifyScreen='1'
 form.querySelector('h3').textContent=item.model+' · '+item.sku+' — Confirm the screen type. Saving updates this SKU in inventory.'
 }
 fill(f.quality,['Digitizer','LCD','Display Assembly'])
 ;['Digitizer (touch glass)','LCD (display only)','Display Assembly (both)'].forEach((label,n)=>f.quality.options[n].text=label)
 f.quality.add(new Option('Choose screen type','',true,true),0)
 f.quality.value=''
 }else{
 form.querySelector('h3').textContent='Verify the screen type in Inventory before assigning this iPad part.'
 }
 }
 if(item||template){
 for(const key of ['revision','low_alert','plp_sku','ms_sku',...(item?['sku','brand']:[])]){
 const label=f[key].parentElement
 label.dataset.compact='1';label.hidden=true
 }
 }
 $('fieldset').disabled=false;modal.append(form,review);modal.showModal()
 const focus=!f.quality.value?f.quality:!Number(f.on_hand.value)&&f.offer.value==='Stock'?f.on_hand:item?f.repair_cents:f.model
 focus.focus();modal.scrollTop=0
 }catch{alert('Unable to load inventory. Refresh and try again.')}
}
document.querySelector('#new-part').onclick=()=>repairPart()
document.addEventListener('fc-edit-part',e=>repairPart(e.detail))
document.addEventListener('fc-model-part',e=>repairPart(null,e.detail))
$('#addStock').onclick=()=>{
 edit()
 const model=search.value.trim()
 if(/^iphone\s*\d+/i.test(model)){f.model.value=model.replace(/^iphone\s*/i,'iPhone ');quality()}
 f.model.focus()
}
document.addEventListener('fc-stock-search',()=>{low.checked=false;filterParts()})
window.addEventListener('hashchange',()=>{if(location.hash==='#stock'){removed.checked=low.checked=false;filterParts()}})
low.onchange=()=>{if(low.checked)removed.checked=false;filterParts()}
removed.onchange=()=>{low.checked=false;filterParts()}
$('#exportStock').onclick=()=>{
 const csv=[D.labels,...items.map(D.values)].map(row=>row.map(v=>'"'+v.replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
 a.download='FixChill-Stock.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
};
panel.ontoggle=()=>{if(panel.open&&!workspace.hidden)load()};
if(location.hash==='#stock'){
 document.title='Cloud inventory | Fix & Chill';
 document.querySelector('main h1').textContent='Cloud inventory';
 document.querySelector('main h1 + p').textContent='Manage stock and repair prices with your owner account.';
 const back=node('a','Back to admin',box);
 back.href='../admin/';
}
function session(){
 if(workspace.hidden){$('#file-report').replaceChildren();epoch++;panel.open=false;items=[];search.value='';low.checked=false;cancel();render();note('');$('fieldset').disabled=true}
 else if(location.hash==='#stock'){panel.open=true;box.scrollIntoView()}
}
new MutationObserver(session).observe(workspace,{attributes:true,attributeFilter:['hidden']});session();
})();
