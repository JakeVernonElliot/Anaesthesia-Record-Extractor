import {getDocument} from 'pdfjs-dist/build/pdf.mjs';
import {WorkerMessageHandler} from 'pdfjs-dist/build/pdf.worker.mjs';
import {zipSync,strToU8} from 'fflate';
import {createIcons,Activity,Folder,ChartLine,Table2,FileText,Braces,NotepadText,LockKeyhole,ScanLine,CircleHelp,RotateCcw,TriangleAlert,Download,ZoomIn,X} from 'lucide';
import {caseWindow,researchCSV} from './csv.js';
import {renderPage} from './render.js';

globalThis.pdfjsWorker={WorkerMessageHandler};
createIcons({icons:{Activity,Folder,ChartLine,Table2,FileText,Braces,NotepadText,LockKeyhole,ScanLine,CircleHelp,RotateCcw,TriangleAlert,Download,ZoomIn,X}});
const $=id=>document.getElementById(id);
const checks=[...document.querySelectorAll('.list input')];
const names={pdf:'Compiled-record.pdf',chart:'Reconstructed-chart.pdf',json:'Research-data.json',csv:'Research-data.csv',md:'Revision-summary.md'};
const labels={pdf:'compiled PDF',chart:'reconstructed PDF',md:'MD',json:'JSON',csv:'CSV'};
const workerURL=URL.createObjectURL(new Blob([WORKER_CODE],{type:'text/javascript'}));
let active=null,outputs,chosen,images=[];
function reset(){
 const old=active;active=null;
 old?.worker?.terminate();old?.task?.destroy().catch(()=>{});
 images=[];outputs=null;
 $('csvStart').value=$('csvStop').value=$('csvStatus').textContent='';
 $('csvOptions').hidden=true;$('save').disabled=false;
 $('source').removeAttribute('src');$('source').classList.remove('big');
 $('notes').value='';$('file').value='';$('error').hidden=true;
 for(const el of [$('entries'),$('page'),$('category'),$('warnings').querySelector('ul'),$('individual')])el.replaceChildren();
 $('warnings').open=false;$('results').hidden=true;$('home').hidden=false;
 $('intro').hidden=false;$('working').hidden=true;
 document.body.classList.remove('ready');
 checks.forEach(c=>c.disabled=false);selection();window.scrollTo(0,0);
}
function fail(text){reset();$('error').textContent=text;$('error').hidden=false}
function selection(){
 chosen=checks.filter(c=>c.checked).map(c=>c.value);
 $('count').textContent=chosen.length+' selected';
 $('choose').disabled=!chosen.length;
 $('hint').textContent=chosen.length?'One record at a time  ·  Multiple pages supported':'Select at least one output file below';
}
// A file can be the very first interaction, before any checkbox changes.
selection();
checks.forEach(c=>c.onchange=selection);
$('help').onclick=()=>$('guide').showModal();
$('close').onclick=()=>$('guide').close();
$('reset').onclick=$('cancel').onclick=reset;
$('intro').onclick=e=>{
 if(e.target!==$('file')&&chosen.length)$('file').click();
};
$('file').onchange=e=>start(e.target.files);
for(const event of ['dragover','drop','dragleave'])window.addEventListener(event,e=>{
 e.preventDefault();
 $('drop').classList.toggle('over',event==='dragover'&&!active);
 if(event==='drop'&&!active&&!outputs){
   const files=e.dataTransfer?.files;
   if(!files?.length)return fail('Drop a PDF file from your computer or use Choose PDF.');
   start(files);
 }
});
function progress(title,detail,value){
 $('busyTitle').textContent=title;$('progressText').textContent=detail;
 document.querySelector('progress').value=value;
}
async function start(files){
 if(active||outputs||!files.length)return;
 if(!chosen.length)return fail('Select at least one output file.');
 if(files.length!==1||!files[0].name.toLowerCase().endsWith('.pdf'))return fail('Choose one PDF containing a single record.');
 const file=files[0];
 const job=active={};
 $('error').hidden=true;$('intro').hidden=true;$('working').hidden=false;
 checks.forEach(c=>c.disabled=true);
 progress('Reading PDF','Opening the record on this device',.01);
 try{
   const data=new Uint8Array(await file.arrayBuffer());
   if(active!==job)return;
   if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))return fail('This file does not appear to be a PDF.');
   const task=job.task=getDocument({data,isEvalSupported:false,disableFontFace:true,useSystemFonts:false,verbosity:0,enableXfa:false,useWorkerFetch:false});
   const doc=await task.promise;
   if(active!==job)return;
   const worker=job.worker=new Worker(workerURL);
   const formats={vector:chosen.includes('pdf'),rebuilt:chosen.includes('chart'),csv:chosen.includes('csv')};
   let n=0;
   const next=async()=>{
     if(active!==job)return;
     if(n===doc.numPages){
       progress('Preparing exports','Assembling the selected files',.99);
       worker.postMessage({end:true,...formats});return;
     }
     n++;
     const page=await doc.getPage(n);
     const img=await renderPage(page,(width,height)=>Object.assign(document.createElement('canvas'),{width,height}));
     page.cleanup();
     if(active!==job)return;
     if(!img)return fail('Page '+n+' appears blank. Check the printout and try again.');
     const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
     canvas.getContext('2d').putImageData(img,0,0);
     images.push(canvas.toDataURL('image/png'));
     progress('Recognising text','Page '+n+' of '+doc.numPages,(n-.85)/doc.numPages);
     worker.postMessage({img,n,...formats},[img.data.buffer]);
   };
   worker.onerror=()=>{if(active===job)fail('The local OCR engine could not run. Open the file in a current desktop Chrome or Edge browser.')};
   worker.onmessage=async({data:m})=>{
     if(active!==job)return;
     try{
       if(m.error)return fail(m.error);
       if(m.stage)return progress(m.stage,'Page '+n+' of '+doc.numPages,(n-.22)/doc.numPages);
       if(m.done)return await next();
       const unavailable=chosen.filter(k=>m.errors[k]);
       m.pdfError=unavailable.map(k=>'Could not create the '+labels[k]+'. '+m.errors[k]).join(' ');
       chosen=chosen.filter(k=>!m.errors[k]);
       if(!chosen.length)return fail(m.pdfError);
       worker.terminate();task.destroy();outputs=m;showResults();active=null;
     }catch{fail('Could not finish this record. Check the PDF and available memory.')}
   };
   await next();
 }catch(e){if(active===job)fail(e.name==='PasswordException'?'Choose an unlocked copy of the PDF.':'Could not open this PDF. Check the file and try again.')}
}
function bytes(key){
 if(key==='md')return strToU8($('notes').value);
 if(key==='json')return strToU8(JSON.stringify({...outputs.record,sourcePagesPNG:images},null,2));
 return outputs[key];
}
function updateCSV(){
 const start=$('csvStart').value,stop=$('csvStop').value;
 const csv=researchCSV(outputs.record,{start,stop},outputs.bounds);
 const values=n=>n+' value'+(n===1?'':'s');
 const message=[csv.overnight?'Overnight':'','Minutes 0–'+csv.duration,
   csv.untimed?values(csv.untimed)+' without a time omitted':'',
   csv.outside?values(csv.outside)+' outside the case omitted':'',
   csv.repeated?values(csv.repeated)+' on extra rows':''
 ].filter(Boolean).join('  ·  ');
 $('csvStatus').textContent=csv.error||message;
 $('csvStatus').classList.toggle('invalid',!!csv.error);
 outputs.csv=csv.error?null:strToU8(csv.text);
 $('save').disabled=!!csv.error;
 const individual=$('saveCSV');
 if(individual)individual.disabled=!!csv.error;
}
$('csvStart').oninput=$('csvStop').oninput=updateCSV;
function download(key){
 const archive=!key&&chosen.length>1;
 key=key||chosen[0];
 const data=archive?zipSync(Object.fromEntries(chosen.map(k=>[names[k],bytes(k)])),{level:1}):bytes(key);
 const url=URL.createObjectURL(new Blob([data],{type:archive?'application/zip':({pdf:'application/pdf',chart:'application/pdf',csv:'text/csv;charset=utf-8',md:'text/markdown',json:'application/json'})[key]}));
 const a=document.createElement('a');a.href=url;a.download=archive?'Traceform-record.zip':names[key];a.click();
 setTimeout(()=>URL.revokeObjectURL(url),15000);
}
$('save').onclick=()=>download();
function showResults(){
 const r=outputs.record;
 $('pdfError').hidden=!outputs.pdfError;
 $('pdfError').textContent=outputs.pdfError?outputs.pdfError+' You can still save the other selected files.':'';
 document.body.classList.add('ready');$('home').hidden=true;$('results').hidden=false;
 $('stats').textContent=[r.pages.length+(r.pages.length===1?' page':' pages'),r.medications.length+' medication rows',r.monitors.reduce((n,m)=>n+m.readings.length,0)+' monitor readings',r.actions.length+' actions'].join('  ·  ');
 $('save').lastChild.textContent=chosen.length>1?'Save all as ZIP':'Save '+labels[chosen[0]];
 if(chosen.length>1)for(const k of chosen){
   const b=document.createElement('button');if(k==='csv')b.id='saveCSV';b.textContent='Save '+labels[k];b.onclick=()=>download(k);$('individual').append(b)
 }
 if(chosen.includes('csv')){
   const {start,stop}=caseWindow(r);
   $('csvOptions').hidden=false;
   $('csvStart').value=start;$('csvStop').value=stop;
   updateCSV();
 }
 $('warnings').hidden=!r.warnings.length;$('warnings').querySelector('summary').textContent='Items to check ('+r.warnings.length+')';
 for(const w of r.warnings){
   const el=document.createElement('li');el.textContent=(w.page?'Page '+w.page+' · ':'')+w.message;$('warnings').querySelector('ul').append(el);
 }
 for(const p of r.pages)$('page').add(new Option('Page '+p.page+' · '+p.kind,p.page-1));
 $('notes').value=outputs.md;
 const options=['Case details','Medications','Monitors','Gases','Intake','Actions','Comments','Plot estimates','OCR text'];
 if(chosen.includes('md'))options.unshift('Revision summary');
 options.forEach(s=>$('category').add(new Option(s)));
 source();review();window.scrollTo(0,0);
}
function source(){
 $('source').src=images[+$('page').value];$('source').parentElement.scrollTo(0,0);
 if($('category').value==='OCR text')review();
}
$('page').onchange=source;
$('zoom').onclick=$('source').onclick=()=>$('source').classList.toggle('big');
$('category').onchange=review;
function review(){
 const r=outputs.record,k=$('category').value,el=$('entries'),edit=k==='Revision summary';
 $('notes').hidden=!edit;el.hidden=edit;$('editInfo').textContent=edit?'Editable':'';
 el.replaceChildren();el.scrollTop=0;if(edit)return;
 const entry=(title,text)=>{
   const block=document.createElement('div'),head=document.createElement('strong');
   block.className='entry';head.textContent=title;block.append(head,document.createTextNode(text));el.append(block);
 };
 if(k==='Case details'){
   entry('Procedure',r.procedure||'Unrecognised');
   r.header.forEach(h=>entry(h.field,h.value||'—'));
   [...r.caseTimes,...r.personnel].forEach(v=>entry(v.area,v.text))
 }else if(k==='OCR text'){
   for(const line of r.pages[+$('page').value].lines)entry(line.area+(line.confidence!=null?' · OCR score '+line.confidence:''),line.text);
 }else if(k==='Actions'){
   r.actions.forEach(a=>entry([a.time,a.action,'· p. '+a.page].join(' '),a.fields.map(f=>[f.field,f.value].filter(Boolean).join(' — ')).join('\n')));
 }else if(k==='Comments'){
   r.comments.forEach(c=>entry('Page '+c.page,c.text));
 }else if(k==='Plot estimates'){
   for(const p of r.plots){
     entry('Page '+p.page,p.method);
     for(const a of [...p.pressure,...p.samples].sort((a,b)=>a.x-b.x))entry(a.time||'x = '+a.x,Object.entries(a).filter(([k,v])=>!['time','x'].includes(k)&&v!=null).map(([k,v])=>k+' ~ '+v).join(' · '));
   }
 }else{
   for(const row of r[k.toLowerCase()]){
     entry((row.name||'Row '+(row.index+1))+(row.unit?' ('+row.unit+')':''),[
       row.total?'Total '+(row.amount??'unclear')+' '+(row.unit||'')+(row.requiresReview?' · verify':''):'',
       row.totalOCRConflict?'Conflicting OCR text · '+row.total:'',
       row.strips.flatMap(s=>(s.barLabels||[]).map(b=>'p. '+s.page+'   Bar label   '+b.text+' '+(b.unit||'unit unclear'))).join('\n'),
       row.readings.map(c=>'p. '+c.page+'   '+(c.time||'—')+'   '+c.text+(c.conflict?' · OCR disagrees, verify':'')).join('\n'),
       row.strips.some(s=>s.review)?'Check continuous marks in the original.':''
     ].filter(Boolean).join('\n')||'No readings recognised.');
   }
 }
 if(!el.childElementCount)entry('No entries recognised','Check the original record.');
}
