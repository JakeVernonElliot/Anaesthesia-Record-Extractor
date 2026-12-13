import test from 'node:test';
import assert from 'node:assert/strict';
import {readNumbers,timeAt,clock} from '../src/numbers.js';
import {assemble,summary} from '../src/record.js';
import {trace,pageStream,onePage} from '../src/pdf.js';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

test('clock estimates cross midnight',()=>{
 assert.equal(timeAt({lines:[100],spacing:150,start:1425},260),'00:01');
 assert.equal(timeAt({start:null},35),null);
 assert.equal(clock(-1),'23:59');
});
test('the chart glyphs preserve negative signs and decimals',()=>{
 const gray=new Uint8Array(40*9).fill(255);
 for(let x=2;x<6;x++)gray[4*40+x]=0;
 const glyph=(x,shape)=>shape.forEach((row,y)=>{for(let i=0;i<6;i++)if(row&(32>>i))gray[y*40+x+i]=0});
 glyph(7,[30,33,33,33,33,33,33,33,30]);
 glyph(18,[4,28,4,4,4,4,4,4,31]);gray[8*40+15]=0;
 assert.equal(readNumbers({gray,w:40},0,40,0)[0].value,-0.1);
});
test('continuation pages join on section and row, conflicts kept unresolved',()=>{
 const pages=Array.from({length:5},(_,i)=>({
   page:i+1,kind:'Chart',labelled:i===0,warnings:[],caseTimes:[],staff:[],rows:[
    {section:'Medications',index:0,name:i?'':'Demo',amount:14,unit:'mg',cells:[{value:3,time:'00:00'}]},
   ]
 }));
 const r=assemble(pages);
 assert.equal(r.medications.length,1);
 assert.equal(r.medications[0].readings.length,5);
 assert.equal(r.medications[0].amount,null);
 assert.ok(r.medications[0].requiresReview);
 assert.match(summary(r),/total unclear/);
});
test('staged notes preserve repeated fields and wrapped lines',()=>{
 const p={kind:'Actions',page:1,staff:[],caseTimes:[],warnings:[],rows:[],notes:[
   {indent:4,text:'10:45Induction'},{indent:43,text:'Route: IV'},
   {indent:40,text:'Airway Management'},{indent:44,text:'Attempt: first'},
   {indent:44,text:'Attempt: second'},{indent:113,text:'continued'}
 ]};
 const r=assemble([p]);
 assert.equal(r.actions[1].time,'10:45');
 assert.equal(r.actions[1].fields[1].value,'second continued');
 assert.match(summary(r),/first, second continued/);
});
test('output reopens as one wide page with a searchable text layer',async()=>{
 const p={width:977,height:1265,lines:[{box:[15,52,155,68],text:'Test induction'}]};
 const ink=trace({data:new Uint8Array([0,0,0,255]),width:1,height:1});
 assert.match(ink,/f\*/);
 const s=pageStream(p,ink);
 const doc=await getDocument({data:onePage([p,p,p],[s,s,s]),verbosity:0}).promise;
 assert.equal(doc.numPages,1);
 const page=await doc.getPage(1);
 assert.ok(page.view[2]>page.view[3]);
 assert.equal((await page.getTextContent()).items.filter(i=>i.str==='Test induction').length,3);
 await doc.destroy();
});
