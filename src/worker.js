import {createOCR,pageReader} from './ocr.js';
import {analyse} from './analyse.js';
import {chartStream,onePage} from './pdf.js';
import {chartPanel,ChartError} from './chart.js';
import {assemble,summary} from './record.js';
import {unzlibSync} from 'fflate';

const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const engine=createOCR(options=>TesseractCore({...options,wasmBinary:bytes(WASM)}),unzlibSync(bytes(MODEL)));
const pages=[],panels=[];
let pdfError=null;
function pdfStep(fn){
 try{return fn()}
 catch(error){
   if(!(error instanceof ChartError))throw error;
   pdfError=error.message;
   return null;
 }
}
self.onmessage=async ({data:msg})=>{
 try {
   if(msg.end){
     const record=assemble(pages);
     const pdf=msg.vector&&!pdfError?pdfStep(()=>onePage(panels)):null;
     postMessage({record,pdf,pdfError,md:summary(record)},pdf?[pdf.buffer]:[]);
     return;
   }
   const {img,n,vector}=msg;
   const reader=pageReader(img,await engine);
   const p=analyse(reader,n);
   pages.push(p);
   if(vector&&!pdfError){
     const panel=pdfStep(()=>chartPanel(p,reader));
     if(panel){
       postMessage({stage:'Tracing the chart'});
       panels.push(chartStream(panel));
     }
   }
   postMessage({done:true});
 }catch{postMessage({error:'Processing failed on this page. Check the PDF and try again.'})}
};
