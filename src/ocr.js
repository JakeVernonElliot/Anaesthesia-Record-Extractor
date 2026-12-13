// The OCR engine lives in a disposable worker, with a memory-only filesystem.
export async function createOCR(factory, model) {
  const m = await factory({printErr(){}});
  m.FS.writeFile('/eng.traineddata', model);
  const api = new m.TessBaseAPI();
  if(api.Init('/', 'eng', 1)) throw Error('Could not initialise local OCR.');
  api.SetVariable('user_defined_dpi','300');
  return (pixels,w,h,mode=6)=>{
    const ptr=m._malloc(pixels.length);
    try {
      m.HEAPU8.set(pixels,ptr);
      api.SetPageSegMode(mode);
      api.SetImage(ptr,w,h,1,w);
      api.SetSourceResolution(300);
      api.Recognize(null);
      return api.GetTSVText(0).trim().split('\n').map(s=>s.split('\t')).filter(r=>r[0]==='5'&&r[11]?.trim())
        .map(r=>({x:+r[6],y:+r[7],w:+r[8],h:+r[9],confidence:Math.round(+r[10]),text:r[11].trim(),line:r.slice(2,5).join('.')}));
    }finally{api.Clear();m._free(ptr)}
  };
}

export function pageReader({data,width:w,height:h},ocr) {
  const gray=new Uint8Array(w*h), dark=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++){
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2];
    gray[i]=(r+2*g+b)/4;
    dark[i]=Math.min(r,g,b);
  }
  const count=(a,b,test)=>{let n=0;for(let i=a;i<b;i++)if(test(i))n++;return n};
  const runs=(a,b,test,min=1,gap=0)=>{
    const out=[];let start=-1,end;
    for(let i=a;i<=b;i++){
      if(i<b&&test(i)){if(start<0)start=i;end=i+1}
      else if(start>=0&&(i-end>=gap||i===b)){
        if(end-start>=min)out.push([start,end]);start=-1;
      }
    }
    return out;
  };
  // Enlarge thin text, suppress paper and grey grid backgrounds. OCR the
  // rendered page only, so content covered by redactions stays covered.
  function region(x,y,r,b,{scale=3,invert=false,mode=6,high=215,low=55,source=dark,clean,stretch=1}={}){
    const pad=18,sx=scale,sy=scale*stretch;
    const W=Math.ceil((r-x)*sx)+pad*2,H=Math.ceil((b-y)*sy)+pad*2;
    const zoom=new Uint8Array(W*H).fill(255);
    const L=r-x,T=b-y,src=new Uint8Array(L*T);
    for(let j=0;j<T;j++)for(let i=0;i<L;i++){
      let v=source[(y+j)*w+x+i];
      if(invert)v=255-v;
      if(clean)v=clean(x+i,y+j,v);
      src[j*L+i]=Math.min(255,Math.max(0,(v-low)*255/(high-low)));
    }
    for(let j=0;j<H-2*pad;j++){
      const fy=j/sy,iy=Math.floor(fy),dy=fy-iy;
      for(let i=0;i<W-pad*2;i++){
        const fx=i/sx,ix=Math.floor(fx),dx=fx-ix;
        const k=iy*L+ix,l=Math.min(T-1,iy+1)*L+ix;
        zoom[(j+pad)*W+i+pad]=(1-dy)*((1-dx)*src[k]+dx*(src[k+1]??255))+dy*((1-dx)*src[l]+dx*(src[l+1]??255));
      }
    }
    const groups=new Map();
    for(const word of ocr(zoom,W,H,mode)){
      const group=groups.get(word.line)||[];
      group.push({...word,x:Math.round(x+(word.x-pad)/sx),y:Math.round(y+(word.y-pad)/sy),w:Math.ceil(word.w/sx),h:Math.ceil(word.h/sy)});
      groups.set(word.line,group);
    }
    return [...groups.values()].map(words=>{
      const x=Math.min(...words.map(a=>a.x)),y=Math.min(...words.map(a=>a.y));
      const r=Math.max(...words.map(a=>a.x+a.w)),b=Math.max(...words.map(a=>a.y+a.h));
      return {box:[x,y,r,b],text:words.map(a=>a.text).join(' '),confidence:Math.round(words.reduce((s,a)=>s+a.confidence,0)/words.length),words};
    })
  }
  return {w,h,data,gray,dark,runs,count,region};
}
