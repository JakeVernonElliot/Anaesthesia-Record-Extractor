import {strToU8, zlibSync} from 'fflate';
import {positionPanels} from './chart.js';

// Follow the boundaries of connected ink regions. Adjacent collinear
// edges collapse into one line. Even-odd filling preserves holes in letters.
function paths(ink,w,h){
 const stride=w+1,edges=new Uint8Array(stride*(h+1));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x;
   if(!ink[i])continue;
   const j=y*stride+x;
   if(!y||!ink[i-w])edges[j]|=1;
   if(x===w-1||!ink[i+1])edges[j+1]|=2;
   if(y===h-1||!ink[i+w])edges[j+stride+1]|=4;
   if(!x||!ink[i-1])edges[j+stride]|=8;
 }
 const delta=[1,stride,-1,-stride];
 let out='';
 for(let start=0;start<edges.length;start++){
   while(edges[start]){
     let j=start,dir=31-Math.clz32(edges[j]);
     out+=j%stride+' '+Math.floor(j/stride)+' m ';
     do{
       edges[j]^=1<<dir;
       j+=delta[dir];
       if(!(edges[j]&(1<<dir))&&j!==start){
         dir=edges[j]&(1<<((dir+1)%4))?(dir+1)%4:(dir+3)%4;
         out+=j%stride+' '+Math.floor(j/stride)+' l ';
       }
     }while(j!==start);
     out+='h\n';
   }
 }
 return out?'\n'+out+'f*\n':'';
}
export function trace({data,width:w,height:h}){
 const palette=['1 1 1','.88 .89 .9','.67 .69 .71','.45 .47 .50','.02 .03 .04','0 .35 .52','.06 .55 .31','.95 .05 .08','.02 .1 .78','.05 .78 .77','.95 .82 .06','1 .51 .05'];
 const types=new Uint8Array(w*h);
 for(let i=0;i<types.length;i++){
   const k=i*4,r=data[k],g=data[k+1],b=data[k+2],v=(r+g*2+b)/4;
   types[i]=r-g>68&&r-b>65&&g<110?7:r-b>85&&g>95&&r>165?11:
     g-b>35&&r-b>35&&g>175?10:b-r>66&&g<80?8:
     g-r>50&&b-r>35&&g>146?9:g-r>32&&g-b>10&&v<205?6:
     b-r>28&&v<200?5:v<98?4:v<158?3:v<206?2:v<238?1:0;
 }
 let stream='';
 for(let i=1;i<palette.length;i++){
   const layer=types.map(t=>i<=3?t>=i&&t<=4:t===i);
   const path=paths(layer,w,h);
   if(path)stream+=palette[i]+' rg\n'+path;
 }
 return stream;
}
const esc=s=>s.replace(/[‘’]/g,"'").replace(/[–—]/g,'-').replace(/[^ -~]/g,'?').replace(/[\\()]/g,'\\$&');
const fmt=x=>Number(x.toFixed(4));
function textLayer(lines){
 let out='BT /F 1 Tf 3 Tr\n';
 for(const {box:[x,y,r,b],text} of lines){
   if(!text)continue;
   const length=Array.from(text).reduce((s,c)=>s+(/[ilI.,' :]/.test(c)?.26:/[MWmw]/.test(c)?.84:.56),0);
   out+=fmt((r-x)/length)+' 0 0 '+fmt(-(b-y)*1.16)+' '+x+' '+b+' Tm ('+esc(text)+') Tj\n';
 }
 return out+'ET\n';
}
export function stream(content){
 const deflated=zlibSync(strToU8(content),{level:6});
 return ['<< /Length '+deflated.length+' /Filter /FlateDecode >>\nstream\n',deflated,'\nendstream'];
}
export function chartStream({image,lines,...panel}){
 return {...panel,stream:stream('q\n'+trace(image)+textLayer(lines)+'Q\n')};
}

// Draw clocks as searchable vector text. This also restores split clock
// labels when a major time rule falls on the former page boundary.
function furniture(placed,width,height){
 let out='0.08 0.11 0.15 rg\n';
 const first=placed[0];
 for(const panel of placed){
   if(!panel.rebuildClock)continue;
   const {origin,scale,plotStart,right}=panel;
   const left=origin+plotStart*scale;
   out+='.87 .89 .91 rg '+fmt(left)+' 0 '+fmt((right-plotStart)*scale)+' 20 re f\n';
 }
 for(const panel of placed){
   const {origin,scale,ticks}=panel;
   for(const tick of ticks){
     const x=origin+scale*(tick.x+.5);
     if(x<first.plotStart||x>width)continue;
     const pos=Math.max(first.plotStart+2,Math.min(width-39,x-18.77));
     out+='0.08 0.11 0.15 rg BT /F 15 Tf 1 0 0 -1 '+fmt(pos)+' 15 Tm ('+esc(tick.text)+') Tj ET\n';
   }
 }
 // One continuous band per section, without repeated page headings.
 const textWidths={Medications:5.335,Gases:2.834,Intake:2.724,Monitors:3.834};
 function heading(b,left,right){
   const x=(left+right-textWidths[b.name]*16)/2;
   out+='0 g '+fmt(left)+' '+b.y+' '+fmt(right-left)+' 21 re f\n';
   out+='1 g BT /F 16 Tf 1 0 0 -1 '+fmt(x)+' '+(b.y+16)+' Tm ('+b.name+') Tj ET\n';
 }
 if(placed.every(panel=>panel.rebuildBands)){
   for(const b of first.bands)heading(b,0,width);
 }else{
   for(const p of placed)if(p.rebuildBands)
     for(const b of p.bands)heading(b,p.origin+p.start*p.scale,p.origin+p.right*p.scale);
 }
 out+='0 0 0 RG 1 w 0 0 '+fmt(width)+' '+height+' re S\n';
 return out;
}
export function onePage(panels){
 const {placed,width,height}=positionPanels(panels);
 const scale=Math.min(.64,14380/width);
 const W=fmt(width*scale),H=fmt(height*scale);
 const contents=[];
 for(const panel of placed){
   contents.push(stream('q '+fmt(scale*panel.scale)+' 0 0 -'+fmt(scale)+' '+fmt(panel.origin*scale)+' '+H+' cm\n'));
   contents.push(panel.stream,stream('Q\n'));
 }
 contents.push(stream('q '+fmt(scale)+' 0 0 -'+fmt(scale)+' 0 '+H+' cm\n'+furniture(placed,width,height)+'Q\n'));
 return pdfSheet(W,H,contents);
}

// Both renderers share the PDF container, but supply independent drawing commands.
export function pdfSheet(W,H,contents,fonts={F:'Helvetica'}){
 const resources=Object.entries(fonts);
 const refs=resources.map(([key],i)=>'/'+key+' '+(4+i)+' 0 R').join(' ');
 const objects=[
 ['<< /Type /Catalog /Pages 2 0 R >>'],
 ['<< /Type /Pages /Count 1 /Kids [3 0 R] >>'],
 ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << '+refs+' >> >> /Contents ['+contents.map((_,i)=>(i+4+resources.length)+' 0 R').join(' ')+'] >>'],
 ...resources.map(([,font])=>['<< /Type /Font /Subtype /Type1 /BaseFont /'+font+' /Encoding /WinAnsiEncoding >>']),
 ...contents
 ];
 const chunks=[],offsets=[];let size=0;
 const add=c=>{const b=typeof c==='string'?strToU8(c):c;chunks.push(b);size+=b.length};
 add('%PDF-1.7\n%âãÏÓ\n');
 objects.forEach((parts,i)=>{offsets.push(size);add((i+1)+' 0 obj\n');parts.forEach(add);add('\nendobj\n')});
 const xref=size;
 add('xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n');
 for(const o of offsets)add(String(o).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 const bytes=new Uint8Array(size);let j=0;for(const c of chunks){bytes.set(c,j);j+=c.length}
 return bytes;
}
