import test from 'node:test';
import assert from 'node:assert/strict';
import {readNumbers,timeAt,clock} from '../src/numbers.js';
import {assemble,summary} from '../src/record.js';
import {chartStream,onePage} from '../src/pdf.js';
import {chartPanel,positionPanels,ChartError} from '../src/chart.js';
import {pageReader} from '../src/ocr.js';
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
// A synthetic print with a gutter, two clock rules and a Personnel column.
// Neither OCR nor PDF clipping should be needed to hide the excluded content.
function syntheticPanel({labelled=true,gutter=37,right=600,start=1410,spacing=100}={}){
 const width=977,height=1265;
 const data=new Uint8ClampedArray(4*width*height).fill(255);
 const draw=(x,y,v)=>data.fill(v,4*(y*width+x),4*(y*width+x)+3);
 for(let y=170;y<190;y++){
   for(let x=labelled?330:gutter;x<right;x++)draw(x,y,190);
   for(let x=right;x<width;x++)draw(x,y,0);
 }
 draw(100,100,0);draw(right+20,280,0);
 draw(gutter-5,300,0);
 const x=labelled?right-2*spacing:gutter;
 const lines=[
   {area:'Header',box:[52,100,86,115],text:'SecretHeader'},
   {area:'Personnel',box:[right+8,280,right+90,292],text:'SecretStaff'},
   {area:'Actions',box:[75,275,165,289],text:'SecretAction'},
   {area:'Comments',box:[15,310,125,323],text:'SecretComment'},
   {area:'Medications',box:[55,245,140,258],text:'TestDose'},
   {area:'Monitors',box:[right+8,260,right+28,272],text:'OutsideChart'}
 ];
 return chartPanel({width,height,kind:'Chart',labelled,left:labelled?329:2,right:width-1,
   graphTop:830,sections:[{section:'Medications',box:[0,190,right,330]}],
   lines,axis:{start,spacing,lines:[x,x+spacing]}},pageReader({width,height,data}));
}

test('only chart ink and chart OCR survive, including glyphs extending into the gutter',()=>{
 const p=syntheticPanel({labelled:false,gutter:37});
 assert.equal(p.start,37);
 assert.equal(p.image.width,600);
 assert.equal(p.image.height,1095);
 assert.equal(p.image.data[4*(130*600+32)],0);
 assert.deepEqual(p.lines.map(l=>l.text),['TestDose']);
 assert.equal(chartPanel({kind:'Actions'},null),null);
 assert.equal(chartPanel({kind:'Comments'},null),null);
 assert.equal(chartPanel({kind:'Other'},null),null);
 assert.throws(()=>onePage([]),ChartError);
});
test('multiple joins remove only printer margins and maintain one time scale over midnight',()=>{
 const panels=[syntheticPanel(),
   syntheticPanel({labelled:false,gutter:49,right:409,start:0,spacing:90}),
   syntheticPanel({labelled:false,gutter:24,right:424,start:60,spacing:80})];
 const {placed,width}=positionPanels(panels);
 assert.equal(width,1500);
 for(const [i,p] of placed.entries()){
   const map=x=>p.origin+x*p.scale;
   assert.equal(map(p.start),[0,600,1000][i]);
   assert.equal(p.scale*p.axis.spacing,100);
 }
 assert.throws(()=>positionPanels([panels[0],panels[2]]),ChartError);
 assert.throws(()=>positionPanels([panels[0],{...panels[1],graphTop:550}]),ChartError);
});
test('the PDF reopens with one chart page, searchable clocks and no excluded text',async()=>{
 const panels=[syntheticPanel(),syntheticPanel({labelled:false,start:0})];
 const doc=await getDocument({data:onePage(panels.map(chartStream)),verbosity:0}).promise;
 assert.equal(doc.numPages,1);
 const page=await doc.getPage(1);
 assert.ok(page.view[2]>page.view[3]);
 const text=(await page.getTextContent()).items.map(i=>i.str).join(' ');
 assert.equal(text.match(/TestDose/g).length,2);
 assert.match(text,/23:45\s+00:00/);
 assert.doesNotMatch(text,/Secret|OutsideChart|ANAESTHETIC RECORD/);
 assert.equal(text.match(/Medications/g).length,1);
 await doc.destroy();
});
