// Build the chart from visible print geometry. No full-page vector or text
// stream is passed to the PDF writer, even when a layout is unrecognised.
import {clock} from './numbers.js';

const chartAreas=new Set(['Dose','Strip','Legend','Case times']);
const labelAreas=new Set(['Medications','Gases','Intake','Monitors']);
export class ChartError extends Error {}

function frame(p,reader){
 const {w,h,gray,runs,count}=reader;
 const top=p.sections[0]?.box[1]-20;
 if(!(top>=167&&top<=173&&p.graphTop>top&&p.graphTop<h&&p.sections.length)){
   throw new ChartError('The chart boundaries could not be verified.');
 }
 // The Personnel band turns black one row earlier than the chart bands.
 // Locate it independently of the OCR reading of the staff names.
 const vertical=(x,limit)=>count(top+2,top+18,y=>gray[y*w+x]<limit);
 const staff=runs(2,w,x=>vertical(x,70)>=14,12)[0]?.[0];
 const right=Math.min(staff??w,p.right<w-1?p.right:w);
 // Continuations have a crosshatched printer gutter, followed by a solid
 // grey clock strip. Measure that edge instead of removing a fixed time span.
 const start=p.labelled?0:runs(2,right,x=>vertical(x,218)>=12,10)[0]?.[0];
 if(!(right>start+50&&right<=w&&start<w/4&&(!p.labelled||p.left<right))){
   throw new ChartError('Could not separate the chart from the page margins.');
 }
 return {top,start,right};
}

export function chartGeometry(p,reader){
 if(p.kind!=='Chart'||!p.axis)return null;
 const {h}=reader;
 const {top,start,right}=frame(p,reader);
 const height=h-top;
 const bands=p.sections.map(s=>({name:s.section,y:s.box[1]-top}));
 const rebuildBands=bands.every(b=>labelAreas.has(b.name));
 const rebuildClock=p.axis.start!=null&&p.axis.spacing>0;
 const plotStart=p.labelled?p.left+1:start;
 return {page:p.page,top,bands,start,right,height,plotStart,axis:p.axis,
   rebuildBands,rebuildClock,graphTop:p.graphTop-top,labelled:p.labelled};
}

export function chartPanel(p,reader,geometry=chartGeometry(p,reader)){
 if(!geometry)return null;
 const {w,h,data,gray}=reader;
 const {top,start,right,height,plotStart,bands,rebuildBands,rebuildClock}=geometry;
 const width=right,pixels=new Uint8ClampedArray(width*height*4);
 for(let y=top;y<h;y++){
   const source=y*w;
   const row=(y-top)*width;
   pixels.set(data.subarray(source*4,(source+right)*4),row*4);
   if(right===w){
     // The two grey edge pixels are printer rules, not time grid lines.
     pixels.copyWithin((row+w-2)*4,(row+w-3)*4,(row+w-2)*4);
     pixels.copyWithin((row+w-1)*4,(row+w-3)*4,(row+w-2)*4);
   }
   if(rebuildClock&&y<top+20)pixels.fill(255,(row+plotStart)*4,(row+right)*4);
   if(rebuildBands&&bands.some(b=>y-top>=b.y&&y-top<=b.y+20)){
     pixels.fill(255,row*4,(row+width)*4);
     continue;
   }
   if(!start)continue;
   // A number or dose can extend left of its marker, into the gutter.
   // Retain only those ink strokes on a transparent (untraced white)
   // background so they overprint the preceding panel at the correct x.
   const body=y>=top+40&&y<p.graphTop&&!bands.some(b=>y-top>=b.y&&y-top<=b.y+20);
   const rule=body&&reader.count(3,start,x=>gray[source+x]<100)>(start-3)*.8;
   for(let x=0;x<start;x++){
     const i=(row+x)*4;
     // The first graph symbol may straddle the time boundary too.
     if(y>=p.graphTop&&x>=start-12){
       const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
       if(Math.max(r,g,b)-Math.min(r,g,b)>60)continue;
     }
     if(!body||rule||x<2||gray[source+x]>=106)pixels.fill(255,i,i+4);
   }
 }
 const labels=new Set([...labelAreas,...bands.map(b=>b.name)]);
 if(!rebuildBands)labels.add('Section');
 const lines=p.lines.filter(({area,box:[x,y,r,b]})=>
   x>=0&&r<=right&&y>=top&&b<=h&&(
     chartAreas.has(area)||labels.has(area)||(!rebuildClock&&['Date','Clock'].includes(area))
   )&& !['Header','Heading','Personnel','Actions','Comments','Unclassified'].includes(area)
 ).map(l=>({...l,box:[l.box[0],l.box[1]-top,l.box[2],l.box[3]-top]}));
 if(p.labelled){
   lines.push({text:'Name',box:[96,3,140,17]},{text:'Legend',box:[123,p.graphTop-top+3,179,p.graphTop-top+17]},
     {text:'Case Times',box:[107,1191-top,195,1205-top]});
   const split=reader.runs(120,p.left-10,x=>reader.count(top+1,top+19,y=>gray[y*w+x]<90)>15)[0]?.[0];
   if(split)lines.push({text:'Total',box:[split+23,3,split+62,17]});
 }
 const ticks=rebuildClock?p.axis.lines.map((x,i)=>({x,text:clock(p.axis.start+15*i)})):[];
 return {...geometry,image:{width,height,data:pixels},lines,ticks};
}

export function positionPanels(panels){
 if(!panels.length||!panels[0].labelled)throw new ChartError('No labelled chart was found. Include the first chart page.');
 const first=panels[0],spacing=first.axis.spacing;
 let width=0;
 const placed=panels.map((panel,i)=>{
   const previous=panels[i-1];
   const {axis,start,right}=panel;
   if(i&&(panel.labelled||panel.height!==first.height||panel.graphTop!==first.graphTop||
     panel.bands.length!==first.bands.length||panel.bands.some((b,j)=>b.y!==first.bands[j].y||(panel.rebuildBands&&first.rebuildBands&&b.name!==first.bands[j].name)))){
     throw new ChartError('The chart rows do not align. Check that these pages belong to one record.');
   }
   // Preserve every time column. A 15-minute interval can have a different
   // physical width on each page, especially next to a personnel panel.
   const scale=spacing&&axis.spacing?spacing/axis.spacing:1;
   const origin=width-start*scale;
   if(previous&&previous.rebuildClock&&panel.rebuildClock){
     const a=previous.axis;
     const delta=(axis.start-a.start+1440)%1440;
     const measured=(previous.right-a.lines[0])/a.spacing+(axis.lines[0]-start)/axis.spacing;
     if(Math.abs(measured-delta/15)>.15){
       throw new ChartError('The chart clocks do not line up. Check the page order and look for missing pages.');
     }
   }
   width=origin+scale*right;
   return {...panel,origin,scale};
 });
 return {placed,width,height:first.height};
}
