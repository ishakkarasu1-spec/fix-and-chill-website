'use strict';
// Read Inventory or recognized count sheets. No macros, formulas or remote relationships.
async function readInventoryWorkbook(file,items=[]){
 const invalid=()=>{throw Error('Cannot read this workbook. Save a new Excel Workbook (.xlsx) or export Inventory as CSV.')};
 if(file.size===0)return []
 const data=new Uint8Array(await file.arrayBuffer()), view=new DataView(data.buffer);
 const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
 const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
 let end=data.length-22;
 while(end>=0&&u32(end)!==0x06054b50)end--;
 if(end<0)throw Error('Not a readable XLSX file. Save as Excel Workbook (.xlsx) without a password.');
 if(u16(end+10)>150)throw Error('Too many workbook components. Copy the inventory into a new workbook.');
 let pos=u32(end+16),files=new Map();
 for(let i=0;i<u16(end+10);i++){
 if(u32(pos)!==0x02014b50)invalid();
 const len=u16(pos+28),path=decode(data.slice(pos+46,pos+46+len));
 if(files.has(path))invalid();
 files.set(path,pos);pos+=46+len+u16(pos+30)+u16(pos+32);
 }
 async function xml(path){
 const c=files.get(path);if(c===undefined||u32(c+24)>4000000)invalid();
 const local=u32(c+42),start=local+30+u16(local+26)+u16(local+28);
 let bytes=data.slice(start,start+u32(c+20));
 if(u16(c+10)===8){
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
 bytes=new Uint8Array(u32(c+24));let at=0;
 while(true){const {value,done}=await reader.read();if(done)break;
 if(at+value.length>bytes.length){await reader.cancel();invalid()}
 bytes.set(value,at);at+=value.length}
 if(at!==bytes.length)invalid()
 }else if(u16(c+10)!==0)invalid();
 let crc=-1;
 for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 if((~crc>>>0)!==u32(c+16))invalid();
 const src=decode(bytes);if(/<!DOCTYPE|<!ENTITY/i.test(src))invalid();
 const doc=new DOMParser().parseFromString(src,'application/xml');
 if(doc.querySelector('parsererror'))invalid();return doc;
 }
 const book=await xml('xl/workbook.xml'),tab=book.querySelector('sheet[name="Inventory"]');
 async function readTab(tab){
 const rels=await xml('xl/_rels/workbook.xml.rels');
 const name=tab.getAttribute('name'),id=tab.getAttribute('r:id')||''
 const links=Array.from(rels.querySelectorAll('Relationship')).filter(r=>r.getAttribute('Type')?.endsWith('/worksheet')&&!r.hasAttribute('TargetMode'))
 let link=links.find(r=>r.getAttribute('Id')===id)
 if(!link){
 // Recover only a unique truncated relationship whose worksheet number also agrees.
 const candidates=links.filter(r=>{
 const short=r.getAttribute('Id')||''
 return /^R[0-9a-f]{6,}$/i.test(short)&&id.startsWith(short)&&
 Array.from(book.querySelectorAll('sheet')).filter(t=>t.getAttribute('r:id')?.startsWith(short)).length===1&&
 r.getAttribute('Target')==='worksheets/sheet'+tab.getAttribute('sheetId')+'.xml'
 })
 if(candidates.length!==1)throw Error(name+': broken sheet link. Save a repaired copy in Excel.')
 link=candidates[0]
 }
 const path=link.getAttribute('Target')||''
 if(!/^((\/)?xl\/)?worksheets\/sheet\d+\.xml$/.test(path))invalid();
 const strings=files.has('xl/sharedStrings.xml')?Array.from((await xml('xl/sharedStrings.xml')).querySelectorAll('si'),s=>s.textContent):[];
 const doc=await xml('xl/'+path.replace(/^\/?xl\//,''));
 const formula=doc.querySelector('f')
 if(formula)throw Error(name+' '+formula.parentElement.getAttribute('r')+': paste values instead of formulas.')
 const rows=[];
 for(const row of doc.querySelectorAll('sheetData row')){
 const cells=Array(13).fill('');
 for(const cell of row.querySelectorAll('c')){
 const ref=cell.getAttribute('r'),type=cell.getAttribute('t')||'n';
 let v=cell.querySelector('v')?.textContent??cell.querySelector('is')?.textContent??'';
 if(!v)continue;
 if(!/^[A-M]\d+$/.test(ref)||!['inlineStr','s','n','str'].includes(type))invalid();
 if(type==='s')v=strings[Number(v)];
 if(v==null)invalid();
 cells[ref.charCodeAt(0)-65]=v;
 }
 if(cells.some(Boolean))rows.push(cells);
 }
 return rows;
 }
 if(book.querySelector('sheet[name="Guide"]')&&book.querySelector('sheet[name="Pixel"]')&&book.querySelector('sheet[name="Motorola"]')&&!tab){
 const out=[StockData.labels],known=new Map(items.map(r=>[phoneCatalog.key(r),r]))
 for(const sheet of Object.keys(phoneCatalog.models)){
 const tabNode=book.querySelector('sheet[name="'+sheet+'"]')
 if(!tabNode)invalid()
 const [head,...lines]=await readTab(tabNode)
 const labels=sheet==='iPad'?['Model','Aftermarket','Genuine','Apply zeros']:phoneCatalog.headers
 if(!head||labels.some((l,i)=>head[i]!==l))invalid()
 for(const line of lines){
 const model=line[0].trim(),brand=phoneCatalog.brand(sheet),zero=line[labels.length-1].trim().toLowerCase()
 if(!phoneCatalog.models[sheet].includes(model)||!['yes','no',''].includes(zero))throw Error('Check model and Apply zeros in '+sheet+' · '+model)
 if(sheet==='iPad'&&model.endsWith('(Placeholder)')&&line.slice(1,3).some(q=>Number(q)!==0))throw Error('Future iPad placeholder. Leave quantities at zero.')
 phoneCatalog.parts(sheet,model).forEach(([part,quality],j)=>{
 const qty=line[j+1].trim()
 if(!qty)return
 if(!/^\d+$/.test(qty))throw Error('Enter a whole count for '+model+' · '+labels[j+1])
 const old=known.get(phoneCatalog.key({brand,model,part,quality}))
 if(!Number(qty)&&(zero!=='yes'||!old)||Number(qty)===old?.on_hand)return
 if(old){
 const values=StockData.values(old);values[5]=qty;out.push(values)
 }else out.push(['',brand,model,part,quality,qty,'','',1,'','',0,'Review'])
 })
 }
 }
 return out
 }
 const main=tab?await readTab(tab):[]
 if(!main.length&&!book.querySelector('sheet[name="iPhone"],sheet[name="Samsung"],sheet[name="iPad"]')){
 for(const sheet of book.querySelectorAll('sheet')){const rows=await readTab(sheet);if(rows.length)return rows}
 return []
 }
 if(main.length>1)return main
 const out=[StockData.labels];out.unfilled=[]
 for(const name of ['iPhone','Samsung','iPad']){
 const sheet=book.querySelector('sheet[name="'+name+'"]')
 if(!sheet)continue
 const rows=await readTab(sheet)
 if(!rows.length)continue
 const head=rows.shift()
 if(head?.[0]!=='Model'||!['On hand','Fiziksel adet'].includes(head[4])||head[6]!=='SKU')invalid()
 for(const [model,part,grade,color,count,price,sku,supply] of rows){
 const blank=!count.trim()&&!price.trim()&&!sku.trim()
 if(blank)out.unfilled.push([model,part,grade,color].filter(Boolean).join(' · '))
 const brand=name==='Samsung'?'Samsung':'Apple'
 const grades=StockData.grades(brand,model,part)
 let quality=grade==='Genuine'?(brand==='Apple'?'Genuine Apple':'Original Quality'):grade
 if(!quality&&part==='Back Glass')quality=color==='Non-laser'&&grades.includes(color)?color:'Unspecified'
 if(!grades.includes(quality))throw Error(model+' '+part+' — check Quality: '+grades.join(' / '))
 const review=quality==='Unspecified'||(name==='iPad'&&['Genuine Apple','Aftermarket'].includes(quality))

 const order=/special order/i.test(supply)||(part==='Screen'&&(brand==='Samsung'||quality==='Genuine Apple'))
 const device=name==='iPad'&&color?model+' '+color:model
 const same=items.filter(i=>i.brand===brand&&i.model.trim().toLowerCase()===device.trim().toLowerCase()&&i.part===part&&i.quality===quality)
 if(blank){
 const canonical=s=>s.trim().toLowerCase().replace(/^iphone\s*(?=\d)/,'').replace(/\s*pm$/,' pro max')
 if(items.some(i=>i.brand===brand&&canonical(i.model)===canonical(device)&&i.part===part&&i.quality===quality))continue
 }
 const old=sku?items.find(i=>i.sku===sku.trim().toUpperCase()):same.length===1?same[0]:null
 if(old){
 const values=StockData.values(old)
 out.push([old.sku,brand,device,part,quality,count.trim()||values[5],price||values[6],...values.slice(7)])
 }else out.push([sku,brand,device,part,quality,count.trim()||'0',price,'',1,'','',0,!count.trim()||review||!Number(price)?'Review':order?'Order':'Stock'])
 }
 }

 return out
}
