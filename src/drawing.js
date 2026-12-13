// Coordinates are in points from the upper left. Only visible text and
// geometric primitives are emitted. Helvetica is a standard PDF font.
import {pdfSheet,stream} from './pdf.js';

// Standard Helvetica and Helvetica-Bold advances, ASCII 32 through 126.
const widths=[
 [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
 [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
];
const clean=value=>String(value).replace(/[‘’]/g,"'").replace(/[“”]/g,'"')
 .replace(/[–—−]/g,'-').replace(/μ/g,'µ').replace(/\s+/g,' ').replace(/[^ -~\xa0-\xff]/gu,'?');
const escape=s=>s.replace(/[\\()]/g,'\\$&').replace(/[\xa0-\xff]/g,c=>'\\'+c.charCodeAt(0).toString(8));
const fmt=n=>+n.toFixed(3);
export function measure(value,size,bold=false){
 return [...clean(value)].reduce((sum,c)=>sum+(widths[+bold][c.charCodeAt(0)-32]??750),0)*size/1000;
}

export function drawing(){
 const ops=[];
 function text(value,x,y,size,color,bold=false,align='left',limit=Infinity){
   const s=clean(value);
   if(!s)return;
   const length=measure(s,size,bold);
   const scale=Math.min(1,limit/length);
   x-=length*scale*(align==='right'?1:align==='center'?.5:0);
   ops.push(color+' rg BT /'+(bold?'B':'F')+' '+size+' Tf '+fmt(scale)+' 0 0 -1 '+fmt(x)+' '+fmt(y)+' Tm ('+escape(s)+') Tj ET');
 }
 function rect(x,y,w,h,color){
   ops.push(color+' rg '+[x,y,w,h].map(fmt).join(' ')+' re f');
 }
 function line(x,y,r,b,color,weight=.5){
   ops.push(color+' RG '+weight+' w '+fmt(x)+' '+fmt(y)+' m '+fmt(r)+' '+fmt(b)+' l S');
 }
 function dot(x,y,r,color){
   const k=.552285*r;
   const arc=(...points)=>points.map(fmt).join(' ')+' c ';
   ops.push(color+' rg '+fmt(x+r)+' '+fmt(y)+' m '+
     arc(x+r,y+k,x+k,y+r,x,y+r)+arc(x-k,y+r,x-r,y+k,x-r,y)+
     arc(x-r,y-k,x-k,y-r,x,y-r)+arc(x+k,y-r,x+r,y-k,x+r,y)+'f');
 }
 function finish(width,height){
   const scale=Math.min(1,14380/width,14380/height);
   const w=fmt(width*scale),h=fmt(height*scale);
   const content='q '+scale+' 0 0 -'+scale+' 0 '+h+' cm\n'+ops.join('\n')+'\nQ\n';
   return pdfSheet(w,h,[stream(content)],{F:'Helvetica',B:'Helvetica-Bold'});
 }
 return {text,rect,line,dot,finish};
}
