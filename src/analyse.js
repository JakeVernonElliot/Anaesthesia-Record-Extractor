import {graph} from './graph.js';
import {readNumbers,axis,timeAt,printedTotal,rateUnit} from './numbers.js';

const tidy=s=>s.replace(/\s+/g,' ').trim();
const labelText=rows=>tidy(rows.map(r=>r.text).join(' '));
function near(rows,y){return rows.filter(a=>Math.abs((a.box[1]+a.box[3])/2-y)<9)}
function canonical(raw){
 const s=raw.toLowerCase().replace(/[^a-z0-9]/g,'');
 const terms=[[/^tof/,'TOFR','%'],[/^bis/,'BIS',''],[/^temp/,'Temperature','°C'],[/^inspir/,'Inspired CO2','mmHg'],[/^i?e?ratio/,'I:E ratio',''],[/^m.*spo/,'MVSpont','L/min'],[/^m.*exp/,'MVexp','L/min'],[/^peepe/,'PEEPe','cmH2O'],[/^peep/,'PEEP','cmH2O'],[/^pip/,'PIP','cmH2O'],[/^p.*ean/,'Pmean','cmH2O'],[/^rrm/,'RR Mechanical','br/min'],[/^t.*exp/,'TVexp','mL'],[/^st/,'ST-II','mm'],[/^fi.*sev/,'Fi SEV','%'],[/^et.*sev/,'et SEV','%'],[/^fi.*n2/,'Fi N2O','%'],[/^et.*n2/,'et N2O','%'],[/^fii?[oq0]2/,'Fi O2','%'],[/^et[oq0]2/,'et O2','%'],[/^mac/,'MAC',''],[/^propof.*marsh/,'Propofol Marsh TCI','MICROg/mL'],[/^propof.*ele.*tc/,'Propofol 1% Eleveld TCI','MICROg/mL'],[/^remi.*tc/,'Remifentanil TCI','nanogram/mL']];
 return terms.find(([re])=>re.test(s))?.slice(1)??[raw,null];
}
function medication(label,total){
 const parts=label.match(/^(.*?)\s*[-—_ ]*\s*([il1|][v¥y'’]?\s*(?:Injection|Infusion)|No Site Specified)\s*$/i);
 const m=total.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
 const u=(m?.[2]??total.match(/(m[qg]+|micro[qg]|ml)$/i)?.[1])?.replace(/m[qg]+$/i,'mg').replace(/^micro[qg]$/i,'MICROg');
 return {name:(parts?.[1]?.trim()||label).replace(/’'/g,"'"),route:parts?.[2]?.replace(/^[il1|][v¥y]\s*/i,"IV ")||null,total,amount:m?Number(m[1].replace(',','.')):null,unit:u||null};
}
export function analyse(p,page){
 const {w,h,gray,dark,data,count,runs,region}=p;
 const lines=[],warnings=[],sections=[],header=[],rows=[],notes=[],caseTimes=[],staff=[];
 const result={page,width:w,height:h,kind:'Other',lines,warnings,sections,header,rows,notes,caseTimes,staff};
 function read(area,x,y,r,b,opts){
   if(r<=x||b<=y)return [];
   const out=region(x,y,r,b,opts).map(({words,...line})=>({...line,area}));
   lines.push(...out);return out;
 }
 const bands=runs(0,h,y=>count(0,w,x=>gray[y*w+x]<55)>w*.42,10);
 const chart=bands.find(([y])=>Math.abs(y-190)<=3);
 const narrative=bands.find(([y])=>Math.abs(y-74)<=3);
 if(w!==977||h!==1265||(!chart&&!narrative)){
   warnings.push('Unrecognised layout. Check the full page and unclassified text.');
   read('Unclassified',0,0,w,h,{mode:3,scale:Math.min(2,3200/Math.max(w,h))});return result;
 }
 read('Heading',2,2,323,73);read('Heading',328,2,649,73);
 result.procedure=labelText(read('Heading',652,2,w-2,73,{high:210}));
 if(narrative){
   const start=narrative[1],title=labelText(read('Section',2,narrative[0]+1,w-2,start-1,{invert:true,mode:7}));
   result.kind=/comment/i.test(title)?'Comments':/action/i.test(title)?'Actions':title||'Notes';
   const rules=runs(40,w-40,x=>count(start,h-3,y=>gray[y*w+x]<252)>(h-start)*.85);
   const edges=[1,...rules.map(a=>a[0]),w-1];
   for(let i=0;i<edges.length-1;i++){
     const left=edges[i],right=edges[i+1];
     const entries=read(result.kind,left+1,start+1,right-1,h-1);
     notes.push(...entries.map(l=>({...l,column:i+1,indent:l.box[0]-left})));
   }
   if(!notes.length)warnings.push('No narrative lines recognised. Check the source.');
   return result;
 }
 result.kind='Chart';
 const top=chart[0],base=top-20;
 const boundaries=runs(170,w-20,x=>count(top,top+600,y=>gray[y*w+x]<70)>570);
 const boundary=boundaries.at(-1)?.[0];
 const labelled=boundary<500;
 const left=labelled?boundary:2,right=labelled||!boundary?w-1:boundary;
 const totalX=runs(150,left-5,x=>count(top+21,top+115,y=>gray[y*w+x]<85)>86).at(-1)?.[0]??Math.round(left*.7);
 Object.assign(result,{left,right,labelled});
 for(const [x,r,keys] of [[3,343,['OR','Surgery date','Surgeon','Anaesthesiologist','Anaesthesia type','ASA class']],[346,690,['DOB','Age','Gender','Pre-op diagnosis','Reason for admission','NPO']],[692,975,['','','','Height','Weight','Allergies']]]){
   const split=x===3?120:x===346?466:758;
   read('Header',x,76,split-1,base-1);
   const values=read('Header',split-1,76,r,base-1);
   keys.forEach((key,i)=>{if(key)header.push({field:key,value:labelText(near(values,82+i*16))||null,box:[x,75+i*16,r,91+i*16]})});
 }
 if(right<w-5)staff.push(...read('Personnel',right+2,top+2,w-2,h-2));
 const bars=bands.filter(([a])=>a>=top);
 const graphStart=runs(bars.at(-1)[1]+5,h-2,y=>count(left+2,right-2,x=>gray[y*w+x]<60)>(right-left)*.92)[0]?.[0];
 const last=graphStart||Math.min(h-1,bars.at(-1)[1]+280);
 result.graphTop=graphStart||null;
 if(!graphStart)warnings.push('Could not find graph boundary.');
 const majors=runs(left+5,right-3,x=>count(top+21,last,y=>gray[y*w+x]>103&&gray[y*w+x]<157)>(last-top-21)*.43,2).map(([a,b])=>Math.floor((a+b)/2));
 result.axis=axis(p,majors,base);
 if(result.axis.start==null)warnings.push('Chart clock could not be verified. Times may be missing.');
 for(const tick of result.axis.ticks)lines.push({area:'Clock',box:[tick.x-19,base+3,tick.x+19,base+17],text:tick.label,confidence:null});
 read('Date',labelled?left+2:right-49,base+2,labelled?left+48:right-1,base+16,{low:95,high:181,mode:7});
 if(labelled&&graphStart){
   const legendWidth=left-28;
   read('Legend',2,last+21,legendWidth-2,1186);
   caseTimes.push(...read('Case times',2,1209,legendWidth-1,h-1));
 }
 for(const [i,[a,b]] of bars.entries()){
   const end=bars[i+1]?.[0]??last;
   const raw=labelText(read('Section',2,a+1,right-2,b-1,{invert:true,mode:7}));
   const section=/medicat/i.test(raw)?'Medications':/gase/i.test(raw)?'Gases':/intake/i.test(raw)?'Intake':/monit/i.test(raw)?'Monitors':raw||'Unknown';
   sections.push({section,raw,box:[0,a,right,end]});
   const hasTotal=['Medications','Intake'].includes(section);
   const labels=labelled?read(section,3,b+1,(hasTotal?totalX:left)-2,end-1,{high:193,stretch:hasTotal?1:1.2}):[];
   const totals=labelled&&hasTotal?read(section,totalX+2,b+1,left-2,end-1,{high:195}):[];
   for(let y=a+20,index=0;y<end-10;y+=20,index++){
     const label=labelText(near(labels,y+10)),total=labelText(near(totals,y+10));
     const [name,unit]=canonical(label);
     const row={section,index,label,box:[left,y,right,y+20],...(hasTotal?medication(label,total):{name,unit}),cells:[],segments:[]};
     if(labelled&&hasTotal){
       const measured=printedTotal(p,totalX,left,y+4);
       if(measured){
         row.totalDigits=measured;
         row.totalOCRConflict=row.amount!==measured.value;
         if(!measured.errors)row.amount=measured.value;
         const raw=near(totals,y+10);
         if(!measured.errors&&raw.length===1&&row.unit)raw[0].text=measured.text+' '+row.unit;
       }
     }
     const amber=x=>{const k=(w*(y+10)+x)*4;return data[k]>165&&data[k]-data[k+2]>90&&data[k+1]>70};
     for(const [x,r] of runs(left+1,right,amber,2,1)){
       if(r-x>8)row.segments.push({x,r,from:timeAt(result.axis,x),to:timeAt(result.axis,r-1)});
       else if(hasTotal&&section==='Medications'&&count(x,r,u=>{const k=((y+9)*w+u)*4;return data[k]-data[k+2]>85})>=2){
         const pos=Math.round((x+r-1)/2);
         const low=Math.max(left+2,pos-89,row.cells.at(-1)?.x+4||0);
         const doses=read('Dose',low,y+2,pos-4,y+18,{mode:7,high:172,low:55,clean:(x,j,v)=>v>100?255:v});
         const numbers=readNumbers(p,low,pos-4,y+6);
         const value=numbers.at(-1);
         if(!value)continue;
         const ocrText=labelText(doses);
         const text=value.text+' '+ocrText.replace(/^[0-9., ]+/,'').trim().replace(/^m[qg]+$/i,'mg');
         row.cells.push({x:pos,time:timeAt(result.axis,pos),value:value.value,text:text.trim(),ocrText,conflict:parseFloat(ocrText)!==value.value,box:[low,y,pos,y+20]});
         if(doses.length===1)doses[0].text=text.trim();
       }
     }
     if(hasTotal&&row.segments.length){
       row.barLabels=readNumbers(p,left+1,right-1,y+6,true).map(c=>{
         const unit=rateUnit(p,c.box[2]+6,y+8);
         const text=c.text+(unit?' '+unit:'');
         lines.push({area:section,text,box:[...c.box.slice(0,2),c.box[2]+(unit?55:0),y+17],confidence:null});
         return {...c,unit};
       });
     }
     if(!hasTotal){
       const dense=count(left+1,right,x=>count(y+3,y+14,j=>gray[j*w+x]<85)>1)>(right-left)*.42;
       const cells=dense?[]:readNumbers(p,left+1,right-1,y+4);
       if(dense)row.review='Overlapping labels. Review source strip.';

       for(const c of cells){
         if(section==='Gases'){
           if(c.value<0){c.text=c.text.slice(1);c.value=Math.abs(c.value)}
           if(c.errors>2)continue;
         }
         const x=c.box[2]+3;
         row.cells.push({...c,x,time:timeAt(result.axis,x)});
         lines.push({area:section,box:c.box,text:c.text,confidence:null});
       }
     }
     if(row.segments.length||section==='Gases'||/temp/i.test(name)){
       row.review='Continuous marks or overlapping labels. Verify the source strip.';
       const ink=count(left+2,right-1,x=>count(y+3,y+17,j=>gray[j*w+x]<80)>0);
       if(ink>3&&ink<(right-left)*.38){
         row.stripText=labelText(read('Strip',left+2,y+2,right-1,y+18,{mode:7,high:171,clean:(x,j,v)=>v>105?255:v}));
       }
     }
     rows.push(row);
   }
 }
 result.graph=graph(p,result);
 return result;
}
