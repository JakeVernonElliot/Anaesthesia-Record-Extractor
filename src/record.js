const textOnly=s=>String(s??'').replace(/[<>[\]!*_~`\\]/g,'\\$&').replace(/[\r\n]/g,' ');
const mins=s=>s&&/^\d\d:\d\d$/.test(s)?+s.slice(0,2)*60+(+s.slice(-2)):null;
// Constrain common OCR substitutions to known form labels and fixed options.
// Keep the original line in pages[].lines, and flag each changed field.
function normalise(action,field,value){
 const original=[field,value];
 if(/Airway Management/i.test(action)&&field){
   field=field.replace(/^BMY$/,'BMV').replace(/provider atte[mr]pt\(s[)}]+$/i,'provider attempt(s)');
 }
 if(/^Minor risks discussed$/i.test(field))value=value.replace(/^PONY$/,'PONV').replace(/^Dental darnage$/,'Dental damage');
 if(/^Preoxygenation$/i.test(field))value=value.replace(/^[‘’'](Yes|No)$/,'$1');
 return field===original[0]&&value===original[1]?{field,value}:{field,value,original};
}
function parseEvents(pages){
 const actions=[];let date=null,time=null,current;
 for(const p of pages){
   if(p.kind!=='Actions')continue;
   for(const line of p.notes){
     const {text,box,indent}=line,source={page:p.page,box};
     if(/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(text)){date=text;continue}
     const stamp=text.match(/^(\d{1,2}[:.]\d\d)\s*/);
     if(stamp)time=stamp[1].replace('.',':').padStart(5,'0');
     if(stamp||indent<=40||!current){
       const action=text.slice(stamp?.[0].length||0).trim().replace(/^[A4]+irway/i,'Airway').replace(/^4naesth/,'Anaesth').replace(/^5urgery/,'Surgery').replace(/^kKnife/,'Knife').replace(/^4nti/,'Anti').replace(/^[\\VY]+[Ww]arming/,'Warming').replace(/\s*\*$/,'').replace(/Peripheral I'v$/i,'Peripheral IV');
       current={date,time,inheritedTime:!stamp,action,fields:[],...source};actions.push(current);
     }else{
       const match=text.match(/^([^:;]{1,70})[:;]\s*(.*)$/);
       const last=current.fields.at(-1);
       if(last&&indent>68){last.value+=' '+text;last.continuations??=[];last.continuations.push(source)}
       else current.fields.push({...normalise(current.action,match?match[1]:null,match?match[2]:text),...source});
     }
   }
 }
 return actions;
}
export function assemble(pages){
 const chart=pages.find(p=>p.labelled),warnings=pages.flatMap(p=>p.warnings.map(message=>({page:p.page,message})));
 const groups={medications:[],monitors:[],gases:[],intake:[],other:[]};
 let catalogue=new Map();
 for(const p of pages){
   if(p.labelled)catalogue=new Map();
   for(const r of p.rows){
     const key=r.section+'-'+r.index;
     let entry=catalogue.get(key);
     if(!entry){
       const {box,cells,segments,barLabels,stripText,review,...meta}=r;
       entry={...meta,sourcePage:p.page,readings:[],strips:[]};
       (groups[r.section.toLowerCase()]||groups.other).push(entry);catalogue.set(key,entry);
     }
     entry.strips.push({page:p.page,box:r.box,segments:r.segments,barLabels:r.barLabels,stripText:r.stripText,review:r.review});
     for(const v of r.cells)entry.readings.push({...v,page:p.page});
   }
 }
 for(const m of groups.medications){
   const sum=m.readings.reduce((n,c)=>n+c.value,0);
   const discrepancy=m.readings.length>0&&(m.amount==null||Math.abs(sum-m.amount)>.00001);
   m.requiresReview=m.totalOCRConflict||discrepancy||m.readings.some(c=>c.conflict)||!m.readings.length||!m.unit;
   if(discrepancy){m.totalConflict=true;m.amount=null}
   if(m.requiresReview)warnings.push({page:m.sourcePage,message:(m.name||'Medication')+' — check total, units and administration marks.'});
 }
 const actions=parseEvents(pages);
 const comments=pages.filter(p=>p.kind==='Comments').flatMap(p=>p.notes.map(n=>({...n,page:p.page})));
 if(pages.some(p=>p.kind==='Chart'))warnings.push({message:'Check the continuous traces, infusion rates and overlapping labels. Chart times are estimated from the grid.'});
 return {schema:'Traceform 1.0',status:'Unverified transcription. Compare all values and units with the source. May contain identifiers.',
   coordinates:'Boxes are [left, top, right, bottom] in cropped page pixels. Origin at top left. Times are local printed clock times. Null means unavailable or unresolved.',
   procedure:chart?.procedure??null,header:chart?.header||[],caseTimes:pages.flatMap(p=>p.caseTimes),personnel:pages.flatMap(p=>p.staff),
   actions,comments,...groups,plots:pages.filter(p=>p.graph).map(p=>({page:p.page,...p.graph})),warnings,
   pages:pages.map(({graph,rows,notes,...source})=>source)};
}

export function summary(record){
 const {header,actions,comments,medications,monitors,gases,intake,procedure}=record;
 const out=['# Anaesthetic record · revision notes','','Draft from local OCR. Check against the original, especially doses, units and times. This describes recorded events and does not recommend care.'];
 const add=s=>out.push('- '+textOnly(s));
 const section=s=>out.push('','## '+s,'');
 const field=name=>header.find(a=>a.field===name)?.value;
 function events(re){
   const chosen=actions.filter(a=>re.test(a.action));
   for(const e of chosen){
     add([e.time,e.action].filter(Boolean).join('  ')+ ' (p. '+e.page+')');
     const grouped=new Map();
     for(const f of e.fields){
       const key=f.field||'Notes';
       if(!grouped.has(key))grouped.set(key,[]);
       grouped.get(key).push(f.value);
     }
     for(const [key,values] of grouped)out.push('  - '+textOnly(key+' — '+values.join(', ')));
   }
   if(!chosen.length)add('No matching entry recognised. Check source.');
 }
 section('Pre-operative assessment and plan');
 if(procedure)add(procedure);
 for(const key of ['Anaesthesia type','ASA class','Pre-op diagnosis','Reason for admission','Allergies'])if(field(key))add(key+' — '+field(key).replace(/^No Known Allerqies$/,'No Known Allergies'));
 events(/pre.?induction|assessment|pre.?op|consent/i);
 section('Induction');
 events(/^induction|preoxygenation/i);
 const induction=mins(actions.find(a=>/^induction/i.test(a.action))?.time);
 const near=[];
 for(const m of medications)for(const dose of m.readings){
   const t=mins(dose.time);
   if(induction==null||t==null)continue;
   const delta=(t-induction+2160)%1440-720;
   if(delta>=-10&&delta<=5)near.push([dose.time,m.name,dose.value,m.unit||'unit unclear','(p. '+dose.page+', verify)'].join(' '));
 }
 if(near.length){out.push('','Chart marks from 10 minutes before to 5 minutes after recorded induction. Timing alone does not establish the indication.','');near.forEach(add)}
 section('Airway and ventilation');
 events(/airway|intubat|ventilation|laryngo/i);
 for(const r of monitors.filter(a=>/peep|pip|pmean|rr mech|tvexp|mvexp|ratio|mvspont|fi sev/i.test(a.name))){
   const nums=r.readings.map(v=>v.value).filter(Number.isFinite);
   if(nums.length)add(r.name+' — '+(Math.min(...nums)===Math.max(...nums)?Math.min(...nums):Math.min(...nums)+' to '+Math.max(...nums))+' '+(r.unit||'')+' ('+nums.length+' chart readings)');
 }
 section('Maintenance, medication and fluids');
 if(gases.length)add('Gas and infusion rows — '+gases.map(a=>a.name).filter(Boolean).join(', ')+'. Check continuous traces on the chart.');
 for(const gas of gases.filter(g=>/TCI/i.test(g.name)&&g.readings.length)){
   add(gas.name+' · printed labels '+gas.readings.map(c=>c.text).join(', ')+' '+(gas.unit||'')+' · verify on chart');
 }
 for(const m of [...medications,...intake]){
   const qty=m.amount==null?'total unclear':m.amount+' '+(m.unit||'unit unclear');
   const rates=m.strips.flatMap(s=>s.barLabels||[]).filter(b=>b.unit).map(b=>b.text+' '+b.unit);
   const marks=m.readings.map(v=>(v.time||'time unclear')+' ~ '+v.value+' '+(m.unit||'')).join(', ');
   add([m.name||'Unrecognised row',qty,marks,rates.length?'Rate labels '+[...new Set(rates)].join(', '):'',m.requiresReview?'verify against chart':''].filter(Boolean).join(' · '));
 }
 if(!medications.length&&!intake.length)add('No medication or fluid rows recognised.');
 section('Intraoperative events');
 events(/surgery|knife|position|peripheral|warming|eyes|prophylaxis|tube|block|line|access/i);
 section('Emergence and recovery');
 events(/emergence|extubat|stop.*anaest|anaest.*stop|recovery|post.?op|handover/i);
 if(comments.length){section('Recorded comments');comments.forEach(c=>add(c.text))}
 if(record.pages.some(p=>p.kind==='Other')){section('Unclassified pages');add('Check the unclassified source pages and raw OCR in the research file.')}
 return out.join('\n')+'\n';
}
