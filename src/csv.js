import {clock,timeAt} from './numbers.js';

function minutes(value){
 if(!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(value))return null;
 const [h,m]=value.split(':').map(Number);
 return h*60+m;
}

// Anaesthesia times define the full case. Surgery, induction and the first
// plotted value are different events and cannot supply a missing boundary.
export function caseWindow(record){
 const candidates={start:new Set(),stop:new Set()};
 function add(key,time){
   const value=minutes(time);
   if(value!=null)candidates[key].add(clock(value));
 }
 for(const {text} of record.caseTimes){
   if(!/^\s*(?:anes\b|anaes\b|ana?esthesia\b)/i.test(text))continue;
   for(const match of text.matchAll(/\b(start|stop)\b\s*[:.-]?\s*(\d{1,2}:\d\d)\b/gi))
     add(match[1].toLowerCase(),match[2]);
 }
 for(const a of record.actions){
   const match=a.action.match(/^ana?esthesia\s+(start|stop)$/i);
   if(match&&!a.inheritedTime)add(match[1].toLowerCase(),a.time);
 }
 const unique=set=>set.size===1?[...set][0]:'';
 return {start:unique(candidates.start),stop:unique(candidates.stop)};
}

// Quote CSV delimiters and guard spreadsheet formulas in source-derived
// labels. Only finite numbers ever enter the time columns.
function field(s){
 let value=String(s??'').replace(/[\x00-\x1f]/g,' ').trim();
 if(/^[=+@-]/.test(value))value="'"+value;
 return /[",]/.test(value)?'"'+value.replaceAll('"','""')+'"':value;
}
const observations=[
 ['systolic','Systolic BP','mmHg'],['diastolic','Diastolic BP','mmHg'],['mean','Mean BP','mmHg'],
 ['respiratoryRate','Respiratory rate','br/min'],['oxygenSaturation','SpO2','%'],
 ['endTidalCO2','End-tidal CO2','mmHg'],['redTrace','Red trace (mixed HR, pulse or pressure)','']
];

export function researchCSV(record,{start,stop},bounds=[]){
 const from=minutes(start),to=minutes(stop);
 if(from==null||to==null)return {error:'Enter the anaesthesia start and stop times. A time is missing or conflicting.'};
 const duration=(to-from+1440)%1440;
 if(!duration)return {error:'Check the case times. Start and stop are identical.'};
 const axes=new Map(record.pages.filter(p=>p.axis).map(p=>[p.page,p.axis]));
 const frames=new Map(bounds.map(p=>[p.page,p]));
 const groups=new Map();
 let count=0,untimed=0,outside=0,repeated=0;
 function variable(name,units){
   const key=JSON.stringify([name,units||'']);
   if(!groups.has(key))groups.set(key,{name,units,rows:[[]]});
   const {rows}=groups.get(key);
   return (time,value)=>{
     if(!Number.isFinite(value))return;
     const t=minutes(time);
     if(t==null){untimed++;return}
     const k=(t-from+1440)%1440;
     if(k>duration){outside++;return}
     // Keep each reading, even equal doses in one minute. Do not sum,
     // average, overwrite or carry values forward.
     let i=0;
     while(rows[i]?.[k]!=null)i++;
     if(i)repeated++;
     rows[i]??=[];
     rows[i][k]=value;
     count++;
   };
 }
 for(const group of ['medications','gases','intake','monitors','other']){
   for(const row of record[group]||[]){
     const name=row.name||row.label||row.section+' row '+(row.index+1);
     const hasLabels=row.strips.some(s=>s.barLabels?.length);
     if(row.readings.length||!hasLabels){
       const enter=variable(name,row.unit);
       for(const c of row.readings)enter(c.time,c.value);
     }
     for(const strip of row.strips){
       const axis=axes.get(strip.page);
       for(const label of strip.barLabels||[]){
         // The text is printed within a strip. Its position does not
         // establish when a rate changed or a volume was administered.
         const x=(label.box[0]+label.box[2])/2;
         const unit=label.unit||(group==='intake'?row.unit:null);
         const kind=label.unit?.includes('/')?'rate label':'bar label';
         const time=axis?.lines?.length?timeAt(axis,x):null;
         variable(name+' ['+kind+']',unit)(time,label.value);
       }
     }
   }
 }
 if(record.plots.length){
   const plotRows=observations.map(([key,name,unit])=>[key,variable(name+' [estimate]',unit)]);
   for(const p of record.plots){
     const frame=frames.get(p.page);
     for(const sample of [...p.pressure,...p.samples]){
       // Continuation gutters can repeat the previous page's last samples.
       if(frame&&(sample.x<frame.plotStart||sample.x>=frame.right))continue;
       for(const [key,enter] of plotRows)enter(sample.time,sample[key]);
     }
   }
 }
 for(const a of record.actions){
   if(!a.action||!a.time||a.inheritedTime)continue;
   const t=minutes(a.time);
   if(t!=null&&(t-from+1440)%1440<=duration)variable('Event - '+a.action,'event')(a.time,1);
 }
 if(!count)return {error:'No timed values recognised in this range. Check the case times and source.'};
 const columns=Array.from({length:duration+1},(_,i)=>i);
 const lines=[['variable','units',...columns].join(',')];
 for(const {name,units,rows} of groups.values()){
   rows.forEach((values,i)=>{
     const label=i?name+' ['+(i+1)+']':name;
     lines.push([field(label),field(units),...columns.map(k=>values[k]??'')].join(','));
   });
 }
 return {text:lines.join('\r\n')+'\r\n',duration,overnight:to<from,count,untimed,outside,repeated};
}
