import {ChartError,positionPanels} from './chart.js';
import {drawing,measure} from './drawing.js';
import {clock} from './numbers.js';

const navy='.055 .14 .24',ink='.08 .18 .28',muted='.27 .36 .44',blue='.045 .32 .65';
const teal='0 .46 .43',amber='.72 .32 .035',white='1 1 1',pale='.94 .96 .98';
const major='.71 .78 .84',minor='.85 .89 .92',stripe='.976 .983 .992';
const pad=20,left=276,minute=7.2;
const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));

// Use each page's own clock calibration, including across midnight. Exclude
// printer gutters from strips and samples before projecting onto the new grid.
export function timeline(panels){
 const {placed}=positionPanels(panels);
 const pages=new Map();
 let start,first,last;
 for(const p of placed){
   if(!p.rebuildClock||!p.axis.lines.length)
     throw new ChartError('The reconstructed chart needs a readable clock on each chart page.');
   if(!p.rebuildBands)
     throw new ChartError('A chart section could not be identified. Check the compiled copy.');
   start=start==null?p.axis.start:start+(p.axis.start-start%1440+1440)%1440;
   const anchor=start;
   const at=x=>anchor+(x-p.axis.lines[0])*15/p.axis.spacing;
   const begin=at(p.plotStart),end=at(p.right);
   first??=begin;
   last=end;
   pages.set(p.page,{at,begin,end});
 }
 const low=5*Math.floor(first/5)-2.5,high=5*Math.ceil(last/5)+2.5;
 const x=t=>left+(t-low)*minute;
 return {pages,x,low,high,right:x(high)};
}

function rowMarks(row,grid){
 const {pages,x,right}=grid;
 const marks=[],bars=[];
 const dose=row.section==='Medications';
 const add=(at,value,color,bold=false,point=false)=>{
   const width=Math.min(160,measure(value,10,bold));
   const x0=point?(at+width+8<right?at+6:at-width-6):clamp(at-width/2,left+3,right-width-3);
   marks.push({at,x0,value,color,bold,point,l:Math.min(x0,at-3),r:Math.max(x0+width,at+3)});
 };
 for(const c of row.readings){
   const {at}=pages.get(c.page);
   const t=Math.round(at(c.x));
   const review=c.conflict||c.errors>2;
   const value=dose?[c.value,row.unit||'unit ?',clock(t)].join('  '):c.text;
   add(x(t),value+(review?' *':''),review?amber:dose?blue:ink,dose,dose);
 }
 for(const s of row.strips){
   const {at,begin,end}=pages.get(s.page);
   for(const segment of s.segments){
     const a=Math.max(begin,at(segment.x)),b=Math.min(end,at(segment.r));
     if(a<b)bars.push([x(a),x(b)]);
   }
   for(const label of s.barLabels||[]){
     const mid=at((label.box[0]+label.box[2])/2);
     if(mid<begin||mid>end)continue;
     const unit=label.unit||(dose?'unit ?':row.unit||'unit ?');
     add(x(mid),label.text+' '+unit+(label.errors>2?' *':''),amber,true);
   }
 }
 // Close marks stay at their recorded times. Stack labels vertically when
 // they would collide, letting just that row grow.
 const lanes=[];
 for(const m of marks.sort((a,b)=>a.l-b.l)){
   const lane=lanes.findIndex(end=>end+4<m.l);
   m.lane=lane<0?lanes.length:lane;
   lanes[m.lane]=m.r;
 }
 const height=18+(dose?2:0)+Math.max(0,lanes.length-1)*14+(bars.length&&marks.length?5:0);
 return {height,bars,marks};
}

const red='.81 .15 .23',pressure='.44 .22 .60',gold='.82 .42 .02';
const series=[
 ['redTrace','Red trace (HR, pulse or pressure)',red],
 ['oxygenSaturation','SpO2 (%)',teal],
 ['respiratoryRate','Respiratory rate (br/min)',blue],
 ['endTidalCO2','End-tidal CO2 (mmHg)',gold]
];
function observations(d,grid,plots,y){
 const {x,pages,right}=grid;
 const top=y+12,mid=top+156,bottom=mid+102;
 const scale=(v,lower)=>lower?bottom-v*.88:mid-v*.78;
 for(const lower of [false,true]){
   const max=lower?100:200;
   for(let v=0;v<=max;v+=20){
     const h=scale(v,lower);
     d.line(left,h,right,h,v===0||v===max?major:minor);
     d.text(v,left-8,h+3,8,muted,false,'right');
   }
 }
 d.rect(left,mid+.5,right-left,13,white);
 d.text('Legend',pad+10,top+9,11,navy,true);
 d.line(pad+14,top+22,pad+14,top+32,pressure,1.2);
 d.line(pad+10,top+22,pad+18,top+22,pressure,1.2);
 d.line(pad+10,top+32,pad+18,top+32,pressure,1.2);
 d.dot(pad+14,top+27,2,pressure);
 d.text('BP range and mean (mmHg)',pad+27,top+30,9,ink);
 for(const [i,[,title,color]] of series.entries()){
   const yy=top+47+i*17;
   d.dot(pad+14,yy-3,2.6,color);
   d.text(title+(i===3?'  /  lower scale':''),pad+27,yy,9,ink);
 }
 d.text('Plot values are estimates.',pad+10,top+121,9,muted,true);
 d.text('Gaps indicate missing or unreadable marks.',pad+10,top+135,9,muted);
 for(const p of plots){
   const {at,begin,end}=pages.get(p.page);
   for(const bp of p.pressure){
     const t=at(bp.x);
     if(t<begin||t>=end)continue;
     const cx=x(Math.round(t));
     const {systolic:s,diastolic:b,mean:m}=bp;
     if(s!=null&&b!=null)d.line(cx,scale(s),cx,scale(b),pressure,1.1);
     for(const v of [s,b])if(v!=null)d.line(cx-3,scale(v),cx+3,scale(v),pressure,1.4);
     if(m!=null)d.dot(cx,scale(m),2.2,pressure);
   }
 }
 for(const [key,,color] of series){
   let prev;
   for(const p of plots){
     const {at,begin,end}=pages.get(p.page);
     for(const sample of p.samples){
       const t=at(sample.x),value=sample[key];
       if(t<begin||t>=end||value==null)continue;
       const time=Math.round(t),cx=x(time),cy=scale(value,key==='endTidalCO2');
       // Mixed red samples can represent distinct signals, even a minute apart.
       if(key!=='redTrace'&&prev&&time===prev.time+1)d.line(prev.cx,prev.cy,cx,cy,color,1.1);
       d.dot(cx,cy,key==='respiratoryRate'?2.3:1.65,color);
       prev={time,cx,cy};
     }
   }
 }
 if(!plots.some(p=>p.samples.length||p.pressure.length))
   d.text('No plot values recognised',left+12,top+18,10,muted);
 return bottom+12;
}

// Input contains only the structured extraction and numeric layout information.
// No source images, OCR page text, traced paths or narrative fields are drawn.
export function reconstruct(record,panels){
 const grid=timeline(panels);
 const {x,low,high,right}=grid;
 const d=drawing(),width=right+pad;
 let y=54;
 d.rect(pad,15,4,25,blue);
 d.text('Anaesthetic chart',pad+12,34,19,navy,true);
 d.text('RECONSTRUCTED',pad+191,33,9,blue,true);
 d.text('Unverified extraction   /   Check values, units and times against the original',right,33,10,muted,false,'right',right-left-16);

 function ticks(draw){
   for(let t=Math.ceil(low/5)*5;t<=high;t+=5)draw(x(t),t,t%15===0);
 }
 function band(name,extra=''){
   d.rect(pad,y,right-pad,22,navy);
   d.text(name,pad+10,y+15,11,white,true);
   d.text(extra,left-10,y+14,8.5,'.77 .85 .93',true,'right');
   ticks((cx,t,big)=>{
     if(big)d.text(clock(t),cx,y+14.5,10,white,true,'center');
     else d.line(cx,y+16,cx,y+22,'.42 .53 .64',.6);
   });
   y+=22;
 }
 function gridLines(from,to){
   ticks((cx,t,big)=>d.line(cx,from,cx,to,big?major:minor,big?.65:.4));
   for(const cx of [left,right])d.line(cx,from,cx,to,major);
 }
 for(const [key,title] of [['medications','Medications'],['gases','Gases'],['intake','Intake'],['monitors','Monitors']]){
   const rows=record[key];
   if(!rows.length)continue;
   const totals=key==='medications'||key==='intake';
   band(title,totals?'TOTAL':'UNIT');
   for(const [i,row] of rows.entries()){
     const {height,bars,marks}=rowMarks(row,grid);
     const cy=y+height/2;
     const bg=i%2?stripe:white;
     d.rect(pad,y,right-pad,height,bg);
     gridLines(y,y+height);
     d.line(pad,y+height,right,y+height,minor,.4);
     d.text(row.name||'Unrecognised row '+(i+1),pad+10,cy+3.5,10,ink,true,'left',totals?113:155);
     if(totals){
       d.text(row.route||'',pad+128,cy+3,8.5,muted,false,'left',51);
       const conflict=row.totalConflict||row.totalOCRConflict||row.amount==null;
       const check=conflict||row.requiresReview||!row.unit;
       const total=conflict?'Check *':row.amount+' '+(row.unit||'unit ?')+(check?' *':'');
       d.text(total,left-9,cy+3.5,9.5,check?amber:ink,true,'right',64);
     }else d.text(row.unit||'',left-9,cy+3,9,muted,false,'right',74);
     for(const [a,b] of bars)d.rect(a,marks.length?y+height-5:cy-1.5,b-a,3,'.92 .57 .18');
     for(const m of marks){
       const h=y+(key==='medications'?10:9)+m.lane*14;
       if(m.point)d.dot(m.at,h,2.7,m.color);
       d.rect(m.x0-1.5,h-6,Math.min(160,measure(m.value,10,m.bold))+3,12,bg);
       d.text(m.value,m.x0,h+3.5,10,m.color,m.bold,'left',160);
     }
     if(!marks.length&&!bars.length)d.text('No reading recognised',left+9,cy+3,8.5,muted);
     y+=height;
   }
 }
 band('Observations','ESTIMATES');
 gridLines(y+12,y+270);
 const end=observations(d,grid,record.plots,y);
 const caseY=y+168;
 d.text('Case times',pad+10,caseY,11,navy,true);
 const times=record.caseTimes.map(c=>c.text).filter(Boolean);
 if(!times.length)times.push('No times recognised');
 times.forEach((s,i)=>{
   const malformed=s.replace(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g,'').includes(':');
   d.text(s+(malformed?' *':''),pad+10,caseY+16+14*i,10,malformed?amber:ink,false,'left',196);
 });
 y=Math.max(end,caseY+22+14*times.length);
 d.rect(pad,y,right-pad,42,pale);
 d.text('*  Check flagged or conflicting readings against the printout. Blank cells do not mean zero.',pad+10,y+16,9,ink,true,'left',right-pad-20);
 d.rect(pad+10,y+28,14,3,'.92 .57 .18');
 d.text('Orange bars show detected strips. Labels may repeat across pages. Bar gaps do not establish a start or stop.',pad+31,y+32,9,ink,false,'left',right-pad-41);
 return d.finish(width,y+42+pad);
}
