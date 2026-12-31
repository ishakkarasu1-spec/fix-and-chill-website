'use strict';
// Read Inventory or recognized count sheets. No macros, formulas or remote relationships.
async function readInventoryWorkbook(file){
 const invalid=()=>{throw Error('Use the original Inventory sheet, plain values only, up to 500 items.')};
 const data=new Uint8Array(await file.arrayBuffer()), view=new DataView(data.buffer);
 const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
 const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
 let end=data.length-22;
 while(end>=0&&u32(end)!==0x06054b50)end--;
 if(end<0||u16(end+10)>150)invalid();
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
 const path=Array.from(rels.querySelectorAll('Relationship')).find(r=>r.getAttribute('Id')===tab.getAttribute('r:id'))?.getAttribute('Target');
 if(!/^((\/)?xl\/)?worksheets\/sheet\d+\.xml$/.test(path))invalid();
 const strings=files.has('xl/sharedStrings.xml')?Array.from((await xml('xl/sharedStrings.xml')).querySelectorAll('si'),s=>s.textContent):[];
 const doc=await xml('xl/'+path.replace(/^\/?xl\//,''));
 if(doc.querySelector('f'))invalid();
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
 const main=tab?await readTab(tab):[]
 if(main.length>1)return main
 const out=[StockData.labels]
 for(const name of ['iPhone','Samsung','iPad']){
 const sheet=book.querySelector('sheet[name="'+name+'"]')
 if(!sheet)continue
 const rows=await readTab(sheet)
 const head=rows.shift()
 if(head?.[0]!=='Model'||!['On hand','Fiziksel adet'].includes(head[4])||head[6]!=='SKU')invalid()
 for(const [model,part,grade,color,count,price,sku,supply] of rows){
 if(!count&&!price&&!sku)continue
 const brand=name==='Samsung'?'Samsung':'Apple'
 const grades=StockData.grades(brand,model,part)
 let quality=grade==='Genuine'?(brand==='Apple'?'Genuine Apple':'Original Quality'):grade
 if(!grades.includes(quality)){
 if(!grades.length)throw Error(model+' '+part+': check repair type on the Inventory sheet.')
 quality=prompt([model,part,grade,name==='iPad'?color:''].join(' ')+' — Enter the exact quality: '+grades.join(' / '))
 if(!grades.includes(quality))throw Error('Quality not confirmed for '+model+'. Nothing saved.')
 }
 if(count==='')throw Error(model+' '+part+': enter On hand, including 0 for special orders.')
 const order=/special order/i.test(supply)||(part==='Screen'&&(brand==='Samsung'||quality==='Genuine Apple'))
 out.push([sku,brand,name==='iPad'&&color?model+' '+color:model,part,quality,count,price,'',1,'','',0,!Number(price)?'Review':order?'Order':'Stock'])
 }
 }
 if(!tab&&out.length===1)invalid()
 return out
}