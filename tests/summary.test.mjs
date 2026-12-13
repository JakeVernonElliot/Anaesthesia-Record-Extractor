import test from 'node:test';
import assert from 'node:assert/strict';
import {assemble,summary} from '../src/record.js';

function makeRecord(){
 const r=assemble([]);
 r.caseTimes=[{text:'Anes. Start 12:00 Stop 14:00'}];
 return r;
}
const entry=(field,value)=>({field,value});
const drug=(name,amount,...marks)=>({name,amount,unit:'mg',strips:[],
 readings:marks.map(([time,value])=>({time,value}))});

test('operation details and preop findings are separate, with one bullet per assessment item',()=>{
 const r=makeRecord();
 r.procedure='Example procedure';
 r.header=[entry('Pre-op diagnosis','Elective'),entry('Reason for admission','Example reason'),
   entry('Age','40 years'),entry('Height','167 cm'),entry('Weight','60 kg'),entry('ASA class','2'),
   entry('Allergies','Example allergy'),entry('Surgeon','Omitted staff')];
 r.actions=[{action:'Pre-Induction Evaluation',time:'12:01',fields:[
   entry('Functional status','Independent'),entry('Fasting Status','Fasted'),
   entry('Cardiovascular Assessment','Finding one'),entry('Airway Assessment','Dentition - Normal'),
   entry('Respiratory Assessment','Finding two'),entry('Airway Assessment','Mallampati Score - 2'),
   entry('Neurological Assessment','Finding three'),
   ...['Pre-anaes Powernote reviewed','Surgical Sign In','Minor risks discussed','Major risks discussed',
       'Additional discussions','Anaesthetic Plans discussed'].map(field=>entry(field,'Omitted detail'))
 ]}];
 const original=structuredClone(r);
 const md=summary(r);
 const [operation,pre]=md.split('## Preop Assessment');
 assert.match(operation,/## Operation Details\n\n- Operation: Example procedure\n- Elective status: Elective\n- Reason for admission: Example reason/);
 assert.doesNotMatch(operation,/ASA|Allergies|Age:/);
 assert.match(pre,/- ASA: 2\n- Height: 167 cm\n- Weight: 60 kg\n- Allergies: Example allergy\n- Functional status: Independent\n- Fasting status: Fasted/);
 assert.ok(pre.includes('### Airway Assessment\n\n- Dentition: Normal\n- Mallampati Score: 2'));
 for(const [system,finding] of [['Cardiovascular','one'],['Respiratory','two'],['Neurological','three']])
   assert.ok(pre.includes('### '+system+'\n\n- Finding '+finding));
 assert.doesNotMatch(md,/Omitted|risks discussed|Powernote|Surgical Sign|Additional discussions|Plans discussed/);
 assert.deepEqual(r,original);
});

test('medications use compact single and multiple doses sorted by time with separate gas bullets',()=>{
 const r=makeRecord();
 r.medications=[drug('Later',2,['12:30',2]),drug('metaraminol',1,['12:06',0.5],['12:05',0.5])];
 r.gases=[{name:'Fi O2',unit:'%',readings:[]},{name:'MAC',unit:'',readings:[{time:'12:12',value:0}]}];
 const original=structuredClone(r);
 const md=summary(r);
 assert.ok(md.includes('### Gas and infusion rows\n\n- Fi O2\n- MAC: 0 [12:12]'));
 assert.ok(md.includes('### Medications\n\n- metaraminol: 1mg (0.5mg [12:05], 0.5mg [12:06])\n- Later: 2mg [12:30]'));
 assert.deepEqual(r,original);
 r.medications=[drug('metaraminol',0.5,['12:05',0.5])];
 assert.ok(summary(r).includes('- metaraminol: 0.5mg [12:05]\n'));
});

test('midnight ordering keeps pre-start doses, separates rates and places untimed entries last',()=>{
 const r=makeRecord();
 r.caseTimes=[{text:'Anes. Start 23:50 Stop 01:30'}];
 r.medications=[drug('Untimed',5),drug('Late',3,['00:04',3]),
   {...drug('Infusion',1),strips:[{segments:[{from:'23:55'}],barLabels:[{text:'0.5',unit:'mg/hr'}]}]},
   drug('Early',2,['00:03',1],['23:48',1])];
 assert.ok(summary(r).includes('- Early: 2mg (1mg [23:48], 1mg [00:03])\n- Infusion: 1mg (rate labels: 0.5mg/hr)\n- Late: 3mg [00:04]\n- Untimed: 5mg'));
});

test('clinical comments survive while app commentary, page references and intraoperative events are absent',()=>{
 const r=makeRecord();
 r.actions=[{time:'12:10',action:'Induction',fields:[entry('Route','IV')],page:3},
   {time:'12:14',action:'Airway Management',fields:[entry('ETT','7.0')],page:4},
   {time:'12:19',action:'Knife to Skin',fields:[],page:4}];
 r.medications=[drug('Example',2,['12:11',2])];
 r.comments=[{text:'Recorded finding — example'}];
 const md=summary(r);
 assert.ok(md.includes('Recorded finding: example'));
 assert.ok(md.includes('### Medications around induction\n\n- Example: 2mg [12:11]'));
 assert.ok(md.includes('  - ETT: 7.0'));
 assert.doesNotMatch(md,/—|·|verify|\(p\. |chart marks from|timing alone|check source|intraoperative events|knife to skin|draft from local/i);
});
