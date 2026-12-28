(()=>{
const w=document.querySelector('#workspace'),section=document.createElement('section')
section.hidden=true
section.innerHTML='<h2>Imported contacts</h2><p></p><button>Import browser contacts</button><div style="overflow-wrap:anywhere;max-height:18rem;overflow:auto"></div>'
w.prepend(section)
const b=section.querySelector('button'),note=section.querySelector('p'),list=section.querySelector('div')
let epoch=0
async function sync(importing=false){
 const n=++epoch
 section.hidden=w.hidden||location.hash!=='#customers'
 list.replaceChildren();note.textContent=''
 if(section.hidden)return
 b.disabled=true
 try{
 let batch=[]
 if(importing){
 const local=JSON.parse(localStorage.getItem('fixChillRepairManager.v1')||'{}')
 batch=(local.customers||[]).map(x=>({id:String(x.id||''),name:x.fullName||'',phone:x.phone||'',email:x.email||''}))
 if(!batch.length){note.textContent='No contacts in this browser.';batch=[]}
 else if(!confirm('Copy names, phones and emails for '+batch.length+' contacts to your private cloud account? Existing IDs will be skipped.'))batch=[]
 }
 const token=await FC_SESSION.access()
 if(n!==epoch||!token)return
 const r=await fetch(FC_CLOUD.projectUrl+'/rest/v1/rpc/fc_contacts',{method:'POST',headers:{apikey:FC_CLOUD.publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({batch})})
 if(!r.ok)throw Error()
 const rows=await r.json()
 if(n!==epoch)return
 note.textContent+=rows.length+' cloud contacts. '+batch.filter(x=>!rows.some(y=>y.source_id===x.id)).length+' unmatched. Browser originals unchanged.'
 for(const x of rows){const p=document.createElement('p');p.textContent=[x.full_name,x.phone,x.email].filter(Boolean).join(' · ');list.append(p)}
 }catch{note.textContent='Could not load contacts. Check your session and browser data (500 per import).'}finally{b.disabled=false}
}
b.onclick=()=>sync(true)
new MutationObserver(()=>sync()).observe(w,{attributes:true,attributeFilter:['hidden']})
addEventListener('hashchange',()=>sync());sync()
})()