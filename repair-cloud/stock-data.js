'use strict';
const StockData=(()=>{
const fields='sku brand model part quality on_hand repair_cents cost_cents low_alert plp_sku ms_sku revision offer'.split(' ');
const labels='SKU|Brand|Model|Part|Quality|On hand|Repair USD|Cost USD|Low alert|PLP SKU|MobileSentrix SKU|Revision|Offer'.split('|');
const options={brand:['Apple','Samsung','Google','Motorola'],part:['Screen','Battery','Charging Port','Back Glass'],offer:['Review','Stock','Order','Disabled']};
function grades(b,m,p){
 if(p==='Screen'&&options.brand.includes(b)&&!/^ipad/i.test(m))return [b==='Apple'?'Genuine Apple':'Genuine','Aftermarket LCD','Aftermarket Soft OLED','Premium','Aftermarket',...(b==='Apple'?[]:['Original Quality','Other'])]
 if(['Google','Motorola'].includes(b))return ['Aftermarket','Original Quality','Other']
 if(!options.brand.includes(b)||!options.part.includes(p))return ['Other','Aftermarket','Original Quality'];
 if(b==='Samsung')return p==='Screen'?['Aftermarket Soft OLED','Original Quality','Aftermarket']:p==='Back Glass'?['Unspecified']:['Aftermarket','Original Quality','Other'];
 if(/^ipad/i.test(m))return p==='Screen'?['Digitizer','LCD','Display Assembly','Aftermarket','Genuine Apple']:[];
 if(p==='Back Glass')return /^iPhone (14( Plus)?|1[56]( Plus| Pro( Max)?)?|16e|17(e| Pro( Max)?)?|18 Pro( Max)?|Air|Duo)$/.test(m)?['Non-laser','Unspecified']:['Unspecified'];
 return p==='Screen'?['Aftermarket Soft OLED','Genuine Apple','Aftermarket LCD',...(/^iphone/i.test(m)?['Aftermarket']:[])]:p==='Battery'?['Aftermarket','Genuine Apple']:['Aftermarket','Other',...(/^iphone/i.test(m)?['Genuine Apple']:[])];
}
function values(r){return fields.map(k=>r[k]==null?'':k.endsWith('_cents')?(r[k]/100).toFixed(2):String(r[k]))}
function validate(rows,items,correction=false){
 if(!rows.length)throw Error('No parts found. Fill the Inventory sheet below the headers before uploading.');
 if(rows.length>1000)throw Error('Found '+rows.length+' rows. Upload at most 1000 at a time.');
 const seen=new Set(), variants=new Set();
 return rows.map((row,i)=>{
 const fail=s=>{throw Error('Item '+(i+1)+' • '+s)};
 if(row.length!==fields.length)fail('Expected 13 columns.');
 const r=Object.fromEntries(fields.map((k,j)=>[k,String(row[j]??'').trim()]));
 if(r.quality==='Genuine'&&(r.brand==='Apple'||r.part!=='Screen'))r.quality=r.brand==='Apple'?'Genuine Apple':'Original Quality';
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

const phoneCatalog=(()=>{
 const models={"iPhone":["iPhone","iPhone 3G","iPhone 3GS","iPhone 4","iPhone 4s","iPhone 5","iPhone 5c","iPhone 5s","iPhone 6","iPhone 6 Plus","iPhone 6s","iPhone 6s Plus","iPhone 7","iPhone 7 Plus","iPhone 8","iPhone 8 Plus","iPhone 11","iPhone 11 Pro","iPhone 11 Pro Max","iPhone 12","iPhone 12 mini","iPhone 12 Pro","iPhone 12 Pro Max","iPhone 13","iPhone 13 mini","iPhone 13 Pro","iPhone 13 Pro Max","iPhone 14","iPhone 14 Plus","iPhone 14 Pro","iPhone 14 Pro Max","iPhone 15","iPhone 15 Plus","iPhone 15 Pro","iPhone 15 Pro Max","iPhone 16","iPhone 16 Plus","iPhone 16 Pro","iPhone 16 Pro Max","iPhone 16e","iPhone 17","iPhone 17 Pro","iPhone 17 Pro Max","iPhone 17e","iPhone 18","iPhone 18 Pro","iPhone 18 Pro Max","iPhone Air","iPhone Duo","iPhone SE (1st generation) 2016","iPhone SE (2nd generation) 2020","iPhone SE (3rd generation) 2022","iPhone X","iPhone XR","iPhone XS","iPhone XS Max"],"Samsung":["Captivate Glide","Conquer","Droid Charge","Exhibit","Galaxy A01","Galaxy A02s","Galaxy A03s","Galaxy A6","Galaxy A10e","Galaxy A11","Galaxy A12","Galaxy A13","Galaxy A13 5G","Galaxy A14","Galaxy A14 5G","Galaxy A15 5G","Galaxy A16 5G","Galaxy A17 5G","Galaxy A20","Galaxy A21","Galaxy A23 5G","Galaxy A23 5G UW","Galaxy A25 5G","Galaxy A26 5G","Galaxy A27 5G","Galaxy A32 5G","Galaxy A35 5G","Galaxy A36 5G","Galaxy A37 5G","Galaxy A42 5G","Galaxy A50","Galaxy A51","Galaxy A51 5G","Galaxy A52 5G","Galaxy A53 5G","Galaxy A53 5G UW","Galaxy A54 5G","Galaxy A56 5G","Galaxy A57 5G","Galaxy A70","Galaxy A71 5G","Galaxy Ace","Galaxy Ace Q","Galaxy Ace3","Galaxy Ace4 Lite","Galaxy Avant","Galaxy Core Lite","Galaxy Core Plus","Galaxy Core Prime","Galaxy Exhibit","Galaxy Exhibit2","Galaxy Fame","Galaxy Fold","Galaxy Grand","Galaxy Grand Neo+","Galaxy Grand Prime","Galaxy Grand2","Galaxy Infinite","Galaxy J1","Galaxy J2","Galaxy J2 Pure","Galaxy J3","Galaxy J3 Achieve","Galaxy J3 Aura","Galaxy J3 Eclipse","Galaxy J3 Emerge","Galaxy J3 Orbit","Galaxy J3 Pop","Galaxy J3 Prime","Galaxy J3 Star","Galaxy J3 V","Galaxy J3(2016)","Galaxy J7","Galaxy J7 Aura","Galaxy J7 Crown","Galaxy J7 Perx","Galaxy J7 Pop","Galaxy J7 Prime","Galaxy J7 Refine","Galaxy J7 Star","Galaxy J7 V","Galaxy J7(2015)","Galaxy J7(2016)","Galaxy Mega 6.3","Galaxy Mini","Galaxy Note","Galaxy Note Edge","Galaxy Note2","Galaxy Note3","Galaxy Note4","Galaxy Note5","Galaxy Note7","Galaxy Note8","Galaxy Note9","Galaxy Note10","Galaxy Note10+","Galaxy Note10+ 5G","Galaxy Note20 5G","Galaxy Note20 Ultra 5G","Galaxy On5","Galaxy Prevail","Galaxy Prevail2","Galaxy Q","Galaxy Reverb","Galaxy Rugby","Galaxy Rush","Galaxy S","Galaxy S Blaze","Galaxy S BlazeQ","Galaxy S Captivate","Galaxy S Continuum","Galaxy S Epic","Galaxy S Fascinate","Galaxy S Stratosphere","Galaxy S Vibrant","Galaxy S2","Galaxy S2 Epic","Galaxy S2 HD LTE","Galaxy S2 LTE","Galaxy S2 Skyrocket","Galaxy S2 X","Galaxy S3","Galaxy S3 Mini","Galaxy S4","Galaxy S4 Active","Galaxy S4 Mini","Galaxy S5","Galaxy S5 K Sport","Galaxy S5 Mini","Galaxy S6","Galaxy S6 Edge","Galaxy S6 Edge+","Galaxy S7","Galaxy S7 edge","Galaxy S8","Galaxy S8 Active","Galaxy S8+","Galaxy S9","Galaxy S9+","Galaxy S10","Galaxy S10 5G","Galaxy S10 Lite","Galaxy S10+","Galaxy S10e","Galaxy S20","Galaxy S20 5G","Galaxy S20 FE","Galaxy S20 FE 5G","Galaxy S20 Ultra","Galaxy S20 Ultra 5G","Galaxy S20+","Galaxy S20+ 5G","Galaxy S21","Galaxy S21 5G","Galaxy S21 FE","Galaxy S21 FE 5G","Galaxy S21 Ultra","Galaxy S21 Ultra 5G","Galaxy S21+","Galaxy S21+ 5G","Galaxy S22","Galaxy S22 Ultra","Galaxy S22+","Galaxy S23","Galaxy S23 FE","Galaxy S23 Ultra","Galaxy S23+","Galaxy S24","Galaxy S24 FE","Galaxy S24 Ultra","Galaxy S24+","Galaxy S25","Galaxy S25 Edge","Galaxy S25 FE","Galaxy S25 Ultra","Galaxy S25+","Galaxy S26","Galaxy S26 FE","Galaxy S26 Ultra","Galaxy S26+","Galaxy S27","Galaxy S27 Ultra","Galaxy S27+","Galaxy Stellar","Galaxy Stratosphere2","Galaxy Victory","Galaxy XCover FieldPro","Galaxy XCover6 Pro","Galaxy XCover7 Pro","Galaxy Z Flip","Galaxy Z Flip 5G","Galaxy Z Flip3 5G","Galaxy Z Flip4","Galaxy Z Flip5","Galaxy Z Flip6","Galaxy Z Flip7","Galaxy Z Flip7 FE","Galaxy Z Flip8","Galaxy Z Fold2 5G","Galaxy Z Fold3 5G","Galaxy Z Fold4","Galaxy Z Fold5","Galaxy Z Fold6","Galaxy Z Fold7","Galaxy Z Fold8","Galaxy Z Fold8 Ultra","Galaxy Z TriFold","Garda","Gem","Illusion","Moment","Replenish","Sidekick","Transform","Transform Ultra"],"Pixel":["Pixel","Pixel 2","Pixel 2 XL","Pixel 3","Pixel 3 XL","Pixel 3a","Pixel 3a XL","Pixel 4","Pixel 4 XL","Pixel 4a","Pixel 4a (5G)","Pixel 5","Pixel 5a 5G","Pixel 6","Pixel 6 Pro","Pixel 6a","Pixel 7","Pixel 7 Pro","Pixel 7a","Pixel 8","Pixel 8 Pro","Pixel 8a","Pixel 9","Pixel 9 Pro","Pixel 9 Pro Fold","Pixel 9 Pro XL","Pixel 9a","Pixel 10","Pixel 10 Pro","Pixel 10 Pro Fold","Pixel 10 Pro XL","Pixel 10a","Pixel 11","Pixel 11 Pro","Pixel 11 Pro Fold","Pixel 11 Pro XL","Pixel Fold","Pixel XL"],"Motorola":["Atrix","Atrix HD","Backflip","Charm","Citrus","CLIQ","Cliq-XT","Defy","Defy Mini","Defy Pro","Devour","Droid","Droid 3","Droid Bionic","Droid II","Droid MAXX","DROID MAXX 2","Droid Mini","Droid Pro","Droid RAZR","DROID RAZR HD","DROID RAZR i","Droid Razr M","Droid Turbo","DROID Turbo 2","Droid Ultra","Droid X","Droid X2","DROID4","edge","edge - 2026","edge (2021)","edge (2022)","edge 5G UW (2021)","edge plus","edge plus (2022)","edge plus 5G UW (2022)","edge+ 2023","Flipout","moto e","Moto E (1st Gen)","Moto E (2nd Gen)","Moto E (4) Plus","moto e (XT2052DL)","Moto E with 4G LTE (2nd Gen)","Moto E3","Moto E3 Power","Moto E4","moto e5","moto e5 go","moto e5 play","moto e5 plus","moto e6","moto e6 play","Moto G (1st Gen)","Moto G (2nd Gen)","Moto G (3rd Gen)","Moto G (5)","Moto G (5) Plus","Moto G (5S)","Moto G (5S) Plus","Moto G (5th Gen)","moto g 5G","moto g 5G - 2023","moto g 5G (2022)","Moto G 5G 2024","moto g 5G plus","Moto G 2025","Moto G 2026","moto g fast","Moto G Google Play edition","moto g max","moto g play - 2026","moto g play (2021)","Moto G Play 2024","Moto G Plus (5th Gen)","moto g power","moto g power (2021)","moto g power (2022)","moto g power (XT2041DL)","moto g power 5G - 2023","Moto G Power 5G 2024","Moto G Power 2025","Moto G Power 2026","moto g pro","moto g pure","moto g stylus","moto g stylus - 2026","moto g stylus (2021)","moto g stylus (2022)","moto g stylus (2023)","moto g stylus 5G","moto g stylus 5G - 2024","moto g stylus 5G - 2025","moto g stylus 5G (2022)","Moto G Stylus 5G 2023","Moto G Stylus 2025","Moto G Turbo Edition","Moto G with 4G LTE (1st Gen)","Moto G with 4G LTE (2nd Gen)","Moto G4 Play","moto g6 play","Moto MAXX","Moto X (1st Gen)","Moto X (2nd Gen)","Moto X Force","Moto X Play","Moto X Pro (China)","Moto X Pure Edition","Moto X Style","Moto X4","Moto Z","Moto Z (2) Force","Moto Z (2) Play","Moto Z Droid","Moto Z Play","Moto Z Play Droid","moto z3 play","moto z4","Nexus 6","one 5G","one 5G ace","one 5G UW","one 5G UW ace","one action","one hyper","Photon","Photon 4G","razr","razr (2020)","razr 5G","razr 2022","razr 2023","razr 2024","razr 2025","razr 2026","razr fold","razr fold 2026","razr plus 2023","razr plus 2024","razr plus 2025","razr plus 2026","razr ultra 2025","razr ultra 2026","ThinkPhone"],"iPad":["iPad (6th generation) Black","iPad (6th generation) White","iPad (7th generation) Black","iPad (7th generation) White","iPad (8th generation) Black","iPad (8th generation) White","iPad (9th generation) Black","iPad (9th generation) White","iPad (10th generation) Black","iPad (10th generation) White","iPad 11 (A16) Black","iPad 11 (A16) White","iPad 12","iPad 13 (Placeholder)","iPad 14 (Placeholder)"]}
 const headers=['Model','Genuine','Aftermarket LCD','Aftermarket Soft OLED','Premium','Battery AM','Battery OEM','Port AM','Port OEM','Back Glass','Apply zeros']
 function parts(sheet,model){
 if(sheet==='iPad'&&model.endsWith('(Placeholder)'))return []
 if(sheet==='iPad')return [['Screen','Aftermarket'],['Screen','Genuine Apple']]
 const apple=sheet==='iPhone',oem=apple?'Genuine Apple':'Original Quality'
 return [['Screen',apple?'Genuine Apple':'Genuine'],['Screen','Aftermarket LCD'],['Screen','Aftermarket Soft OLED'],['Screen','Premium'],['Battery','Aftermarket'],['Battery',oem],['Charging Port','Aftermarket'],['Charging Port',oem],['Back Glass',apple?StockData.grades('Apple',model,'Back Glass')[0]:sheet==='Samsung'?'Unspecified':'Other']]
 }
 function name(s){return s.toLowerCase().replace(/\b(?:ipad\s*)?a335[456]\b|\bipad\s*\(?a16\b\)?/g,'ipad 11').replace(/\bipad\s*\(?11(?:th)?(?: generation)?\)?(?:\s*\(a16\))?/g,'ipad 11').replace(/\u0307/g,'').replace(/ı/g,'i').replace(/\bc[\s-]*port\b/g,'charging port').replace(/\biphone\s*(?=\d|x|se)/g,'iphone ').replace(/^(?:iphone )?(?:10|x)\s*s?\s*max\b/,'iphone xs max').replace(/^(?:iphone )?(?:10|x)\s*([sr])\b/,'iphone x$1').replace(/^(?:iphone )?10\b/,'iphone x').replace(/^(?:iphone )?se\s*(?:gen\s*)?([123])\b/,'iphone se $1').replace(/\b([123])(?:st|nd|rd) generation/g,'$1').replace(/\s+/g,' ').trim()}
 function key(r){return [r.brand,name(r.model).replace(/^(?:iphone )?(\d+)\s*pm$/,'iphone $1 pro max').replace(/^(iphone se [123]) \d{4}$/,'$1'),r.part,r.quality].join('|')}
 const brand=s=>s==='Pixel'?'Google':s==='Motorola'||s==='Samsung'?s:'Apple'
 function missing(items){
 const known=new Set(items.map(key)),out=[]
 for(const [sheet,names] of Object.entries(models))for(const model of names)for(const [part,quality] of parts(sheet,model)){
 const r={brand:brand(sheet),model,part,quality,sku:'',offer:'Review',on_hand:0,reserved:0,low_alert:1,revision:0,virtual:true}
 if(!known.has(key(r)))out.push(r)
 }
 return out
 }
 return {headers,parts,name,key,brand,missing,models}
})()
