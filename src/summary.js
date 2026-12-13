import {caseWindow} from './csv.js';

// Keep OCR content literal. Add Markdown headings, lists and time brackets
// only after escaping the individual source fields.
const clean=s=>String(s??'').replace(/\s+/g,' ').trim().replace(/\s*[—·]\s*/g,': ');
const text=s=>clean(s).replace(/[<\[\]!*_`~\\]/g,'\\$&');
const pair=(key,value)=>[key,value].filter(Boolean).join(': ');
const minutes=s=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
const timed=(value,time)=>value+(minutes(time)==null?'':' ['+time+']');
const amount=(v,unit)=>text(v)+(unit?text(unit):' (unit unclear)');
const excluded=/^(?:pre[- ]?ana?es\w*\s+power\s*note\s+reviewed|surgical\s+sign[- ]?in|(?:minor|major)(?:\s*[/&]\s*major)?\s+risks?|additional\s+discussions?|ana?esthetic\s+plans?\s+discussed)\b/i;
const preop=/pre[- ]?(?:induction|op|ana?esth)|assessment|consent/i;
const status=/^(?:elective|emergency|urgent|semi[- ]?urgent|non[- ]?elective|unplanned|planned)$/i;

function systemHeading(key){
 const name=key.replace(/\s+assessment$/i,'');
 if(/^airway$/i.test(name))return 'Airway Assessment';
 if(/^cardiovascular$/i.test(name))return 'Cardiovascular';
 if(/^respiratory$/i.test(name))return 'Respiratory';
 if(/^other systems?$/i.test(name))return 'Other Systems';
 return name!==key?name:null;
}

function assessment(record){
 const operation=new Map(),general=new Map(),systems=new Map();
 function store(map,key,value){
   if(!value)return;
   if(!map.has(key))map.set(key,[]);
   const list=map.get(key);
   if(!list.includes(value))list.push(value);
 }
 function classify(key,value,fromHeader=false){
   if(!value||excluded.test(key||value))return;
   if(/^(?:operation|procedure|operation name)$/i.test(key))store(operation,'Operation',value);
   else if(/^(?:elective status|urgency|case priority|emergency status)$/i.test(key))store(operation,'Elective status',value);
   else if(/^pre[- ]?op(?:erative)? diagnosis$/i.test(key))store(operation,status.test(value)?'Elective status':'Pre-op diagnosis',value);
   else if(/^reason for admission$/i.test(key))store(operation,'Reason for admission',value);
   else if(/^ana?esthesia type$/i.test(key))store(operation,'Anaesthesia type',value);
   else if(/^asa(?: class| grade| status)?$/i.test(key))store(general,'ASA',value);
   else if(/^(?:height|weight)$/i.test(key))store(general,key,/^(?:0+(?:\.0+)?(?:\s*\w+)?)$|\?/.test(value)?'Unclear':value);
   else if(/^allergies$/i.test(key))store(general,'Allergies',value.replace(/^No Known Allerqies$/i,'No Known Allergies'));
   else if(/^(?:fasting status|npo)$/i.test(key))store(general,'Fasting status',value);
   else if(/^functional status$/i.test(key))store(general,'Functional status',value);
   else if(/^(?:age|gender|sex)$/i.test(key))store(general,key,value);
   else if(systemHeading(key))store(systems,systemHeading(key),value.replace(/\s+-\s+/,': '));
   else if(!fromHeader)store(general,key||'Notes',value);
 }
 store(operation,'Operation',clean(record.procedure));
 for(const h of record.header)classify(clean(h.field),clean(h.value),true);
 for(const a of record.actions){
   if(!preop.test(a.action)||excluded.test(clean(a.action)))continue;
   const group=systemHeading(clean(a.action));
   for(const f of a.fields){
     const key=clean(f.field),value=clean(f.value);
     if(excluded.test(key||value))continue;
     if(group&&!/^pre[- ]?/i.test(group)){
       store(systems,group,pair(key,value));
     }else classify(key,value);
   }
 }
 function ordered(map,priority){
   const keys=new Set([...priority,...map.keys()]);
   return [...keys].filter(k=>map.has(k)).map(k=>pair(text(k),map.get(k).map(text).join(', ')));
 }
 return {
   operation:ordered(operation,['Operation','Elective status','Reason for admission','Pre-op diagnosis','Anaesthesia type']),
   general:ordered(general,['Age','Gender','Sex','ASA','Height','Weight','Allergies','Functional status','Fasting status']),
   systems:[...new Set(['Airway Assessment','Cardiovascular','Respiratory',...systems.keys()])]
     .filter(k=>systems.has(k)).map(k=>[text(k),systems.get(k).map(text)])
 };
}

// Centre the clock rollover outside the case. This also places a pre-start
// dose before induction when the case spans midnight.
function chronology(record){
 const {start,stop}=caseWindow(record);
 const origin=minutes(start)??record.pages.find(p=>p.axis?.start!=null)?.axis.start;
 const end=minutes(stop);
 const span=end==null||origin==null?0:(end-origin+1440)%1440;
 return time=>{
   const t=minutes(time);
   if(t==null)return Infinity;
   if(origin==null)return t;
   const d=(t-origin+1440)%1440;
   return d>(1440+span)/2?d-1440:d;
 };
}

function medications(rows,order){
 return rows.map(row=>{
   const doses=row.readings.filter(c=>Number.isFinite(c.value)).sort((a,b)=>order(a.time)-order(b.time));
   const marks=doses.map(c=>timed(amount(c.value,row.unit),c.time));
   const total=row.amount==null?'total unclear':amount(row.amount,row.unit);
   const strips=row.strips||[];
   const rates=strips.flatMap(s=>s.barLabels||[]).filter(b=>b.unit).map(b=>amount(b.text,b.unit));
   let value=total;
   if(marks.length===1&&!row.totalConflict)value=marks[0];
   else if(marks.length)value+=' ('+marks.join(', ')+')';
   if(rates.length)value+=' (rate labels: '+[...new Set(rates)].join(', ')+')';
   // An infusion may have a strip but no point doses. Use its first mark
   // for sorting only. A strip edge is not an administration timestamp.
   const first=minutes(doses[0]?.time)!=null?order(doses[0].time):
     strips.reduce((t,s)=>(s.segments||[]).reduce((n,b)=>Math.min(n,order(b.from)),t),Infinity);
   return {first,line:pair(text(row.name||row.label||'Unrecognised row'),value)};
 }).sort((a,b)=>a.first-b.first).map(r=>r.line);
}

export function summary(record){
 const {actions,comments,monitors,gases,intake}=record;
 const out=['# Anaesthetic record: revision notes'];
 function section(title,level=2){out.push('','#'.repeat(level)+' '+title)}
 function list(lines){
   if(lines.length)out.push('',...lines.map(s=>'- '+s));
 }
 function subsection(title,lines){
   if(lines.length){section(title,3);list(lines)}
 }
 function events(re){
   const lines=[];
   for(const a of actions){
     if(!re.test(a.action)||preop.test(a.action)||excluded.test(a.action))continue;
     const fields=new Map();
     for(const f of a.fields){
       const key=clean(f.field)||'Notes';
       if(excluded.test(clean(f.field)||clean(f.value))||!f.value)continue;
       if(!fields.has(key))fields.set(key,[]);
       fields.get(key).push(text(f.value));
     }
     const details=[...fields].map(([key,values])=>'  - '+pair(text(key),values.join(', ')));
     lines.push([pair(text(a.action),text(a.time)),...details].join('\n'));
   }
   list(lines);
 }
 const {operation,general,systems}=assessment(record);
 section('Operation Details');
 list(operation);
 section('Preop Assessment');
 list(general);
 for(const [name,items] of systems)subsection(name,items);

 section('Induction');
 events(/^induction|preoxygenation/i);
 const order=chronology(record);
 const induction=minutes(actions.find(a=>/^induction/i.test(a.action))?.time);
 if(induction!=null){
   const near=[];
   for(const m of record.medications)for(const c of m.readings){
     const t=minutes(c.time);
     if(t==null||!Number.isFinite(c.value))continue;
     const delta=(t-induction+2160)%1440-720;
     if(delta>=-10&&delta<=5)near.push({delta,line:pair(text(m.name),timed(amount(c.value,m.unit),c.time))});
   }
   subsection('Medications around induction',near.sort((a,b)=>a.delta-b.delta).map(d=>d.line));
 }

 section('Airway and Ventilation');
 events(/airway|intubat|ventilation|laryngo/i);
 const ventilation=[];
 for(const r of monitors.filter(a=>/peep|pip|pmean|rr mech|tvexp|mvexp|ratio|mvspont|fi sev/i.test(a.name))){
   const nums=r.readings.map(v=>v.value).filter(Number.isFinite);
   if(!nums.length)continue;
   const low=Math.min(...nums),high=Math.max(...nums);
   ventilation.push(pair(text(r.name),[low===high?low:low+' to '+high,text(r.unit)].filter(v=>v!=='').join(' ')));
 }
 subsection('Ventilation readings',ventilation);

 section('Maintenance');
 subsection('Gas and infusion rows',gases.map(g=>{
   const readings=[...g.readings].sort((a,b)=>order(a.time)-order(b.time))
     .map(c=>timed(text(c.text??c.value)+text(g.unit),c.time));
   return pair(text(g.name||g.label||'Unrecognised row'),readings.join(', '));
 }));
 subsection('Medications',medications(record.medications,order));
 subsection('Fluids',medications(intake,order));

 section('Emergence and Recovery');
 events(/emergence|extubat|stop.*anaest|anaest.*stop|recovery|post.?op|handover/i);
 const notes=comments.map(c=>clean(c.text)).filter(s=>s&&!excluded.test(s)&&!/^(?:action|medication) comments\s*\|?$/i.test(s));
 if(notes.length){section('Recorded Comments');list(notes.map(text))}
 return out.join('\n')+'\n';
}
