import test from 'node:test';
import assert from 'node:assert/strict';
import {caseWindow,researchCSV} from '../src/csv.js';

function record(){
 return {
   caseTimes:[{text:'Surg. Start 12:02 Stop 12:04'},{text:'Anes. Start 12:00 Stop 12:06'}],
   actions:[],pages:[],medications:[],intake:[],gases:[],monitors:[],plots:[]
 };
}
const row=(name,unit,readings=[])=>({name,unit,readings,strips:[]});
const sample=(time,value)=>({time,value});

test('minute zero, five and the inclusive stop have distinct columns, including real zeroes',()=>{
 const r=record();
 r.medications=[{...row('metaraminol','mg',[sample('12:05',0.5)]),amount:12}];
 r.monitors=[row('ST-II','mm',[sample('11:59',45),sample('12:00',0),sample('12:06',-0.15),sample('12:07',65)])];
 r.gases=[row('Fi O2','%',[sample('12:03',40)])];
 r.intake=[row('Crystalloid','mL',[sample('12:02',200)])];
 const {text,outside}=researchCSV(r,caseWindow(r));
 assert.equal(outside,2);
 assert.equal(text,[
   'variable,units,0,1,2,3,4,5,6',
   'metaraminol,mg,,,,,,0.5,',
   'Fi O2,%,,,,40,,,',
   'Crystalloid,mL,,,200,,,,',
   'ST-II,mm,0,,,,,,-0.15',''
 ].join('\r\n'));
});

test('anaesthesia clock detection, conflicts and midnight',()=>{
 const r=record();
 r.caseTimes=[{text:'Surg. Start 12:02 Stop 12:04'}];
 r.actions=[{time:'23:58',action:'Anaesthesia Start'},{time:'00:01',action:'Anaesthesia Stop'},
   {time:'00:00',action:'Induction'},{time:'00:01',action:'Inherited',inheritedTime:true}];
 const window=caseWindow(r);
 assert.deepEqual(window,{start:'23:58',stop:'00:01'});
 const {text,overnight}=researchCSV(r,window);
 assert.ok(overnight);
 assert.match(text,/event,1,,,\r\nEvent - Anaesthesia Stop,event,,,,1\r\nEvent - Induction,event,,,1,/);
 assert.doesNotMatch(text,/Inherited/);
 r.caseTimes.push({text:'Anaesthesia Start 23:57 Stop 00:01'});
 assert.equal(caseWindow(r).start,'');
 assert.ok(researchCSV(r,caseWindow(r)).error);
 assert.ok(researchCSV(r,{start:'14:00',stop:'14:00'}).error);
 assert.ok(researchCSV(r,{start:'27:12',stop:'14:00'}).error);
});

test('same-minute doses remain numeric, labels are quoted and untimed doses are skipped',()=>{
 const r=record();
 r.medications=[row('Drug','mg',[sample('12:03',1),sample('12:03',1),sample(null,3)])];
 r.intake=[row('A, "B"','mL',[sample('12:02',100)])];
 r.monitors=[row('  =2+2','@risk',[sample('12:02',-1)])];
 const {text,repeated,untimed}=researchCSV(r,caseWindow(r));
 assert.equal(repeated,1);
 assert.equal(untimed,1);
 assert.match(text,/Drug,mg,,,,1,,,\r\nDrug \[2\],mg,,,,1,,,/);
 assert.ok(text.includes('"A, ""B""",mL,,,100,'));
 assert.ok(text.includes("'=2+2,'@risk,,,-1,"));
});

test('rate and intake labels stay distinct from doses, totals and observations',()=>{
 const r=record();
 r.pages=[{page:1,axis:{start:720,spacing:150,lines:[100,250]}}];
 const label=(value,unit)=>({value,unit,box:[146,0,154,10]});
 r.medications=[{...row('metaraminol','mg',[sample('12:00',0.5)]),amount:9,
   strips:[{page:1,barLabels:[label(0.3,'mg/hr')]}]}];
 r.intake=[{...row('Fluid','mL'),amount:500,strips:[{page:1,barLabels:[label(250,null)]}]}];
 r.plots=[{page:1,pressure:[{x:120,time:'12:02',systolic:110,diastolic:65,mean:null}],
   samples:[{x:45,time:'12:00',oxygenSaturation:1},{x:120,time:'12:02',oxygenSaturation:98,endTidalCO2:0}]}];
 const {text}=researchCSV(r,caseWindow(r),[{page:1,plotStart:80,right:250}]);
 assert.ok(text.includes('metaraminol,mg,0.5,,,,,,'));
 assert.ok(text.includes('metaraminol [rate label],mg/hr,,,,,,0.3,'));
 assert.ok(text.includes('Fluid [bar label],mL,,,,,,250,'));
 assert.ok(text.includes('Systolic BP [estimate],mmHg,,,110,'));
 assert.ok(text.includes('Mean BP [estimate],mmHg,,,,,,,'));
 assert.ok(text.includes('SpO2 [estimate],%,,,98,'));
 assert.ok(text.includes('End-tidal CO2 [estimate],mmHg,,,0,'));
 assert.doesNotMatch(text,/,500,|,9,/);
});
