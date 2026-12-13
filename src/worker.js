import {createOCR,pageReader} from './ocr.js';
import {analyse} from './analyse.js';
import {chartStream,onePage} from './pdf.js';
import {chartGeometry,chartPanel,ChartError} from './chart.js';
import {reconstruct} from './reconstruct.js';
import {assemble,summary} from './record.js';
import {unzlibSync} from 'fflate';

const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const engine=createOCR(options=>TesseractCore({...options,wasmBinary:bytes(WASM)}),unzlibSync(bytes(MODEL)));
const pages=[],panels=[],geometry=[];
const errors={};
function pdfStep(key,fn){
 if(errors[key])return null;
 try{return fn()}
 catch(error){
   errors[key]=error instanceof ChartError?error.message:'Could not draw this chart. Check the source layout and available memory.';
   return null;
 }
}
self.onmessage=async ({data:msg})=>{
 try {
   const {vector,rebuilt,csv}=msg;
   if(msg.end){
     const record=assemble(pages);
     const pdf=vector?pdfStep('pdf',()=>onePage(panels)):null;
     const chart=rebuilt?pdfStep('chart',()=>reconstruct(record,geometry)):null;
     const bounds=csv?geometry.map(({page,plotStart,right})=>({page,plotStart,right})):[];
     postMessage({record,pdf,chart,errors,bounds,md:summary(record)},[pdf,chart].filter(Boolean).map(data=>data.buffer));
     return;
   }
   const {img,n}=msg;
   const reader=pageReader(img,await engine);
   const p=analyse(reader,n);
   pages.push(p);
   if((vector||rebuilt||csv)&&p.kind==='Chart'){
     const frame=pdfStep('frame',()=>chartGeometry(p,reader));
     if(!frame){
       const reason=errors.frame||'A chart page has no time axis.';
       if(vector)errors.pdf=reason;
       if(rebuilt)errors.chart=reason;
     }else{
       if(rebuilt||csv)geometry.push(frame);
       if(vector&&!errors.pdf){
         postMessage({stage:'Tracing the chart'});
         pdfStep('pdf',()=>panels.push(chartStream(chartPanel(p,reader,frame))));
       }
     }
   }
   postMessage({done:true});
 }catch{postMessage({error:'Processing failed on this page. Check the PDF and try again.'})}
};
