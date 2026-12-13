import {createOCR,pageReader} from './ocr.js';
import {analyse} from './analyse.js';
import {pageStream,trace,onePage} from './pdf.js';
import {assemble,summary} from './record.js';
import {unzlibSync} from 'fflate';

const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const engine=createOCR(options=>TesseractCore({...options,wasmBinary:bytes(WASM)}),unzlibSync(bytes(MODEL)));
const pages=[],streams=[];
self.onmessage=async ({data:msg})=>{
 try {
   if(msg.end){
     const record=assemble(pages);
     const pdf=streams.length?onePage(pages,streams):null;
     postMessage({record,pdf,md:summary(record)},pdf?[pdf.buffer]:[]);
     return;
   }
   const {img,n,vector}=msg;
   const p=analyse(pageReader(img,await engine),n);
   pages.push(p);
   if(vector){
     postMessage({stage:'Tracing the printed page'});
     streams.push(pageStream(p,trace(img)));
   }
   postMessage({done:true});
 }catch{postMessage({error:'Processing failed on this page. Check the PDF and try again.'})}
};
