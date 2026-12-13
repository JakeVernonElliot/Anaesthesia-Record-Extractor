import test from 'node:test';
import assert from 'node:assert/strict';
import {getDocument,OPS} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {timeline,reconstruct} from '../src/reconstruct.js';

const common={height:1095,graphTop:650,bands:[{name:'Medications',y:20}],rebuildBands:true,rebuildClock:true};
const panels=[
 {...common,page:1,labelled:true,plotStart:300,start:0,right:900,axis:{start:1380,lines:[300,450,600,750],spacing:150}},
 {...common,page:2,labelled:false,plotStart:50,start:50,right:590,axis:{start:0,lines:[50,185,320,455],spacing:135}}
];
test('reconstructed time axis uses the printed clocks and skips a continuation gutter',()=>{
 const {pages,x}=timeline(panels);
 const p=pages.get(1),q=pages.get(2);
 assert.equal(q.begin,1440);
 assert.equal(p.end,q.begin);
 assert.equal(x(p.at(750))-x(p.at(600)),x(q.at(185))-x(q.at(50)));
 assert.throws(()=>timeline([{...panels[0],rebuildClock:false}]),/readable clock/);
 assert.throws(()=>timeline([{...panels[0],rebuildBands:false}]),/section/);
});

test('reconstructed chart has visible selectable values, vector paths and no image or hidden text layer',async()=>{
 const record={
   medications:[{section:'Medications',name:'Test (IV)',route:'IV',unit:'mg',totalOCRConflict:true,amount:999,
     readings:[{page:1,x:890,value:4},{page:2,x:50,value:2.5,conflict:true}],
     strips:[{page:1,segments:[{x:500,r:800}],barLabels:[{text:'0.3',unit:'mg/hr',box:[600,0,620,10]}]}]}],
   gases:[],intake:[],monitors:[{section:'Monitors',name:'Temperature',unit:'°C',readings:[{page:2,x:185,text:'36.5'}],strips:[]}],
   caseTimes:[{text:'Start 23:18 Stop 00:21'}],
   plots:[{page:2,samples:[{x:50,oxygenSaturation:97}],pressure:[{x:50,systolic:120,diastolic:75,mean:90}]}],
   header:[{value:'Private'}],personnel:[{text:'Private'}],actions:[{action:'Private'}],
   comments:[{text:'Private'}],pages:[{lines:[{text:'Private'}]}],sourcePagesPNG:['Private']
 };
 const pdf=reconstruct(record,panels);
 const doc=await getDocument({data:pdf,verbosity:0}).promise;
 try{
   assert.equal(doc.numPages,1);
   const page=await doc.getPage(1);
   const {items}=await page.getTextContent();
   const text=items.map(i=>i.str).join(' ').replace(/\s+/g,' ');
   for(const part of ['RECONSTRUCTED','Test (IV)','Check *','4 mg 23:59','2.5 mg 00:00 *','0.3 mg/hr','36.5','°C','Start 23:18 Stop 00:21'])
     assert.ok(text.includes(part),part);
   assert.doesNotMatch(text,/Private|999/);
   const doses=items.filter(i=>/mg (23:59|00:00)/.test(i.str));
   assert.equal(doses.length,2);
   assert.notEqual(doses[0].transform[5],doses[1].transform[5]);
   const ops=(await page.getOperatorList()).fnArray;
   assert.ok(ops.includes(OPS.constructPath));
   for(const op of [OPS.paintImageXObject,OPS.paintInlineImageXObject,OPS.paintImageMaskXObject,OPS.setTextRenderingMode])
     assert.ok(!ops.includes(op));
 }finally{await doc.destroy()}
});
