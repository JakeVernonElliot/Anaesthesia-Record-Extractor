import {strToU8, zlibSync} from 'fflate';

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
function stream(content){
 const deflated=zlibSync(strToU8(content),{level:6});
 return ['<< /Length '+deflated.length+' /Filter /FlateDecode >>\nstream\n',deflated,'\nendstream'];
}
export function pageStream(p,vector){
 return stream('q\n'+vector+textLayer(p.lines)+'Q\n');
}
export function onePage(pages,streams){
 const width=pages.reduce((n,p)=>n+p.width*1265/p.height,0);
 const scale=Math.min(.64,14380/(width+52));
 const W=fmt((width+52)*scale),H=fmt(1348*scale);
 const objects=[
 ['<< /Type /Catalog /Pages 2 0 R >>'],
 ['<< /Type /Pages /Count 1 /Kids [3 0 R] >>'],
 ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F 4 0 R >> >> /Contents [5 0 R '+pages.map((_,i)=>(i*2+6)+' 0 R '+(i*2+7)+' 0 R').join(' ')+'] >>'],
 ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'],
 stream('q '+scale+' 0 0 '+scale+' 0 0 cm 0.06 0.16 0.27 rg BT /F 15 Tf 26 1316 Td (ANAESTHETIC RECORD     /     '+pages.length+' source pages     /     Traced copy with unverified OCR - check original before use) Tj ET Q\n')
 ];
 let offset=26;
 for(const [i,p] of pages.entries()){
   const a=scale*1265/p.height;
   // A separate graphics state is restored before each new coordinate system.
   objects.push(stream((i?'Q\n':'')+'q '+fmt(a)+' 0 0 -'+fmt(a)+' '+fmt(offset*scale)+' '+fmt(1291*scale)+' cm\n'));
   objects.push(streams[i]);
   offset+=p.width*1265/p.height;
 }
 objects.push(stream('Q\n'));
 objects[2][0]=objects[2][0].replace(' R] >>',' R '+objects.length+' 0 R] >>');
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
