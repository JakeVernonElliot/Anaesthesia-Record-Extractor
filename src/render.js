import {OPS,Util} from 'pdfjs-dist/build/pdf.mjs';

// Find the frame for the same scan printed with a different page size or
// white margin. Only use geometry here. Always rasterise the visible page.
async function printedFrame(page,view,measured){
 const {fnArray,argsArray}=await page.getOperatorList();
 let matrix=view.transform;
 const stack=[],boxes=[];
 for(let i=0;i<fnArray.length;i++){
   const op=fnArray[i],args=argsArray[i];
   if(op===OPS.save)stack.push(matrix);
   if(op===OPS.restore)matrix=stack.pop()||view.transform;
   if(op===OPS.transform)matrix=Util.transform(matrix,args);
   if(op===OPS.paintImageXObject&&args[1]===977&&[632,633,1265].includes(args[2])){
     const [a,b,c,d,x,y]=matrix;
     if(Math.abs(b)+Math.abs(c)>.01)continue;
     boxes.push([Math.min(x,x+a),Math.min(y,y+d),Math.max(x,x+a),Math.max(y,y+d)]);
   }
 }
 if(!boxes.length)return null;
 const frame=measured.map((_,i)=>(i<2?Math.min:Math.max)(...boxes.map(box=>box[i])));
 return frame.every((v,i)=>Math.abs(v-measured[i])<1.6)?frame:null;
}
// Detect the print frame from visible ink. Render again at the original
// sampling pitch so the tiny chart characters survive the conversion.
export async function renderPage(page, makeCanvas){
 const view=page.getViewport({scale:1});
 const sampleScale=1900/Math.max(view.width,view.height);
 const preview=page.getViewport({scale:sampleScale});
 const canvas=makeCanvas(Math.ceil(preview.width),Math.ceil(preview.height));
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 await page.render({canvasContext:ctx,viewport:preview}).promise;
 const {width:W,height:H}=canvas;
 const {data}=ctx.getImageData(0,0,W,H);
 let x0=W,y0=H,x1=0,y1=0;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const i=(y*W+x)*4;
   if(Math.min(data[i],data[i+1],data[i+2])<190){
     x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);
   }
 }
 if(x1<=x0||y1<=y0)return null;
 const rect=[x0,y0,x1+1,y1+1].map(v=>v/sampleScale);
 // On the SH print template the outer black rules are one pixel wide.
 // Snap close measurements to the printer's exact letter-size margins.
 let frame=[48.24,13.68,573.12,745.92];
 const known=rect.every((v,i)=>Math.abs(v-frame[i])<1.6);
 if(!known)frame=await printedFrame(page,view,rect);
 if(!frame){
   const start=Math.max(0,x0-3),top=Math.max(0,y0-3);
   return ctx.getImageData(start,top,Math.min(W,x1+4)-start,Math.min(H,y1+4)-top);
 }
 const out=makeCanvas(977,1265),c=out.getContext('2d',{willReadFrequently:true});
 const sx=977/(frame[2]-frame[0]),sy=1265/(frame[3]-frame[1]);
 await page.render({canvasContext:c,viewport:view,transform:[sx,0,0,sy,-sx*frame[0],-sy*frame[1]+0.08]}).promise;
 return c.getImageData(0,0,977,1265);
}
