'use strict';
const StockData=(()=>{
const fields='sku brand model part quality on_hand repair_cents cost_cents low_alert plp_sku ms_sku revision offer'.split(' ');
const labels='SKU|Brand|Model|Part|Quality|On hand|Repair USD|Cost USD|Low alert|PLP SKU|MobileSentrix SKU|Revision|Offer'.split('|');
const options={brand:['Apple','Samsung'],part:['Screen','Battery','Charging Port','Back Glass'],offer:['Review','Stock','Order','Disabled']};
function grades(b,m,p){
 if(!options.brand.includes(b)||!options.part.includes(p))return ['Other','Aftermarket','Original Quality'];
 if(b==='Samsung')return p==='Screen'?['Aftermarket Soft OLED','Original Quality','Aftermarket']:p==='Back Glass'?['Unspecified']:['Aftermarket','Original Quality','Other'];
 if(/^ipad/i.test(m))return p==='Screen'?['Digitizer','LCD','Display Assembly','Aftermarket','Genuine Apple']:[];
 if(p==='Back Glass')return /^iPhone (14( Plus)?|1[56]( Plus| Pro( Max)?)?|16e|17(e| Pro( Max)?)?|18 Pro( Max)?|Air|Duo)$/.test(m)?['Non-laser','Unspecified']:['Unspecified'];
 return p==='Screen'?['Aftermarket Soft OLED','Genuine Apple','Aftermarket LCD',...(/^iphone/i.test(m)?['Aftermarket']:[])]:p==='Battery'?['Aftermarket','Genuine Apple']:['Aftermarket','Other',...(/^iphone/i.test(m)?['Genuine Apple']:[])];
}
function values(r){return fields.map(k=>r[k]==null?'':k.endsWith('_cents')?(r[k]/100).toFixed(2):String(r[k]))}
function validate(rows,items,correction=false){
 if(!rows.length)throw Error('No parts found. Fill the Inventory sheet below the headers before uploading.');
 if(rows.length>500)throw Error('Found '+rows.length+' rows. Upload at most 500 at a time.');
 const seen=new Set(), variants=new Set();
 return rows.map((row,i)=>{
 const fail=s=>{throw Error('Item '+(i+1)+' • '+s)};
 if(row.length!==fields.length)fail('Expected 13 columns.');
 const r=Object.fromEntries(fields.map((k,j)=>[k,String(row[j]??'').trim()]));
 if(r.quality==='Genuine')r.quality=r.brand==='Apple'?'Genuine Apple':'Original Quality';
 if((r.quality==='Unspecified'||(/^ipad/i.test(r.model)&&['Aftermarket','Genuine Apple'].includes(r.quality)))&&['Stock','Order'].includes(r.offer))fail('Choose Review until the variant is verified.');
 r.sku=r.sku.toUpperCase();
 if(!r.revision)r.revision='0';
 if(!r.low_alert)r.low_alert='1';
 if(!r.offer)r.offer='Review';
 if(!r.sku)r.sku='FC-'+crypto.randomUUID().slice(0,8).toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(r.sku)||seen.has(r.sku))fail('Use a unique uppercase SKU.');
 seen.add(r.sku);
 if(!r.model||Object.values(r).some(v=>v.length>120||/^[=+@-]|[\r\n\t]/.test(v)))fail('Check model and text fields.');
 for(const k in options)if(k==='offer'?!options[k].includes(r[k]):!r[k]||/^other$/i.test(r[k])||(k==='brand'&&r[k].length>80))fail('Enter a valid '+k+'.');
 if(!grades(r.brand,r.model,r.part).includes(r.quality))fail('Unsupported model, part or grade.');
 if(r.part==='Screen'&&r.offer==='Stock'&&(r.brand==='Samsung'||r.quality==='Genuine Apple'))fail('Use Order for this screen.');
 for(const k of ['on_hand','low_alert','revision']){
 if(!/^\d+$/.test(r[k])||+r[k]>2147483647)fail(k+' requires a whole number.');
 r[k]=Number(r[k])}
 for(const k of ['repair_cents','cost_cents']){
 if(r[k]&&!/^\d{1,6}(\.\d{1,2})?$/.test(r[k]))fail('Use USD with a decimal point.');
 r[k]=r[k]?Math.round(Number(r[k])*100):null}
 if(['Stock','Order'].includes(r.offer)&&!r.repair_cents)fail('Repair price required.');
 const old=items.find(x=>x.sku===r.sku);
 if(r.revision!==(old?.revision??0))fail('Revision mismatch. Refresh and export again.');
 if(old&&['brand','model','part','quality'].some(k=>old[k]!==r[k])){
 if(!correction||rows.length!==1)fail('Use Edit in Inventory to correct part details.')
 if(old.reserved>0)fail('Release the reserved part before changing its details.')
 r.correct_details=true
 }
 if(r.on_hand<(old?.reserved??0))fail('Count below held quantity.');
 const key=x=>JSON.stringify([x.brand,x.model.toLowerCase().replace(/ +/g,' '),x.part,x.quality]);
 if(variants.has(key(r))||items.some(x=>x.sku!==r.sku&&key(x)===key(r)))fail('Duplicate variant.');
 variants.add(key(r));return r;
 });
}
function csv(text){
 let row=[],out=[],s='',quoted=false;
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n';
 const sep=text.split('\n')[0].includes(';')?';':',';
 for(let i=0;i<text.length;i++){
 let c=text[i];
 if(c==='"'){if(quoted&&text[i+1]==='"'){s+='"';i++}else quoted=!quoted}
 else if(!quoted&&(c===sep||c==='\n')){row.push(s);s='';if(c==='\n'){if(row.some(Boolean))out.push(row);row=[]}}
 else s+=c;
 }
 if(quoted)throw Error('Unclosed CSV quote.');
 return out;
}
function sheet(rows){
 if(JSON.stringify(rows.shift())!==JSON.stringify(labels))throw Error('Use the Inventory template with all 13 headers.');
 return rows.filter(row=>row.some(v=>String(v??'').trim()));
}
return {fields,labels,options,grades,values,validate,csv,sheet};
})();
if(typeof module!=='undefined')module.exports=StockData;
