(function(){
 'use strict';
 const params=new URLSearchParams(location.hash.slice(1))
 const resetting=params.get('type')==='recovery'||params.has('error_code')
 const token=params.get('type')==='recovery'?params.get('access_token'):null
 if(resetting)history.replaceState(null,'',location.pathname)
 const sign=document.querySelector('#login-form'),change=document.querySelector('#new-password'),msg=document.querySelector('#reset-note')
 if(sign&&change&&msg){
 const forgot=document.querySelector('#forgot-password'),reset=document.querySelector('#request-reset'),send=reset.querySelector('button')
 const heading=document.querySelector('#login h2')
 function toggle(show){
 sign.hidden=forgot.hidden=show;reset.hidden=!show
 heading.textContent=show?'Reset your password':'Technician sign in'
 msg.textContent=''
 if(show){reset.elements.email.value=sign.elements.email.value;sign.elements.password.value='';reset.elements.email.focus()}
 else{sign.elements.email.value=reset.elements.email.value;sign.elements.email.focus()}
 }
 forgot.onclick=()=>toggle(true)
 document.querySelector('#back-login').onclick=()=>toggle(false)
 const request=(path,method,body,bearer)=>fetch(FC_CLOUD.projectUrl+'/auth/v1/'+path,{method,headers:{apikey:FC_CLOUD.publishableKey,'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
 reset.onsubmit=async e=>{
 e.preventDefault()
 if(send.disabled)return
 const email=reset.elements.email
 if(!email.reportValidity())return
 send.disabled=true
 try{
 const response=await request('recover?redirect_to='+encodeURIComponent('https://fixandchillphonerepair.com/repair-cloud/index.html'),'POST',{email:email.value.trim()})
 msg.textContent=response.ok?'If your email is registered, check your inbox and spam folder for the reset link.':'Could not request a link. Please wait a minute and retry.'
 }catch{msg.textContent='Connection failed. Please try again.'}finally{send.disabled=false}
 }
 if(resetting&&!token)msg.textContent='This reset link is invalid or expired. Request a new one.'
 if(token){
 sign.hidden=forgot.hidden=true;change.hidden=false
 document.querySelector('#login h2').textContent='Reset your password'
 change.onsubmit=async e=>{
 e.preventDefault()
 if(change.elements.first.value!==change.elements.second.value){msg.textContent='Passwords do not match.';return}
 const button=change.querySelector('button');button.disabled=true
 try{
 const res=await request('user','PUT',{password:change.elements.first.value},token)
 if(!res.ok){msg.textContent=res.status===422?'Choose a different, stronger password.':'Link expired or invalid. Return to sign in and request a new link.';return}
 clear();change.reset();change.hidden=true;sign.hidden=forgot.hidden=false;sign.reset()
 document.querySelector('#login h2').textContent='Technician sign in'
 msg.textContent='Password updated. Sign in with your new password.'
 }catch{msg.textContent='Connection failed. Please try again.'}finally{button.disabled=false}
 }
 }
 }
 const key='fc.repair.session.v1';let session=null,persistent=false,pending=null,generation=0;
 function read(){try{return JSON.parse(localStorage.getItem(key)||'null');}catch(_){return null;}}
 function save(){if(persistent&&session)localStorage.setItem(key,JSON.stringify(session));}
 function clear(){generation++;session=null;persistent=false;try{localStorage.removeItem(key);}catch(_){}}
 function set(data,remember){session={access_token:data.access_token,refresh_token:data.refresh_token,expires_at:data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600)};persistent=remember;if(persistent){try{save();}catch(_){persistent=false;}}else{try{localStorage.removeItem(key);}catch(_){}}}
 async function renew(){
  if(persistent){const stored=read();if(!stored){clear();throw Error('Please sign in.');}session=stored;}
  if(session?.access_token&&session.expires_at>Date.now()/1000+60)return session.access_token;
  if(!session?.refresh_token){clear();throw Error('Please sign in.');}
  const epoch=generation,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(FC_CLOUD.projectUrl+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:FC_CLOUD.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:session.refresh_token}),signal:controller.signal});
   if(!response.ok){if(response.status===400||response.status===401)clear();throw Error('Session could not be refreshed. Please sign in again.');}
   const data=await response.json();if(epoch!==generation)throw Error('Signed out.');set(data,persistent);return session.access_token;
  }finally{clearTimeout(timer);}
 }
 async function access(){if(!pending)pending=(navigator.locks?navigator.locks.request(key,renew):renew()).finally(()=>{pending=null;});return pending;}
 window.FC_SESSION={key,set,clear,access,saved(){if(resetting)return false;const stored=read();if(!stored?.refresh_token)return false;session=stored;persistent=true;return true;}};
})();
