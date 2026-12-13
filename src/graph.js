import {timeAt} from './numbers.js';
// Digitise the two graph scales separately. Retain the colour runs too,
// including ambiguous overlaps that cannot be assigned to a single series.
export function graph(p,chart){
 const {graphTop:top,axis,left,right,labelled}=chart;
 if(!top||top>p.h-30||!axis.spacing)return null;
 const {runs,count,w,h,data,gray}=p;
 const l=left+2,r=right-(labelled?0:29);
 const mid=Math.round((top+h)/2);
 const candidates=runs(mid-10,mid+11,y=>count(l,r,x=>gray[y*w+x]<170)>(r-l)*.82,2);
 if(!candidates.length)return null;
 const split=Math.round((candidates[0][0]+candidates[0][1]-1)/2);
 const scaled=(y,lower=false)=>Math.round((lower?(h-y)*100/(h-split):(split-y)*200/(split-top))*10)/10;
 const marks=[],samples=[],pressure=[],mask=new Uint8Array(w*h);
 for(let x=l;x<r;x++){
   let last=0;
   for(let y=top;y<h;y++){
     const k=y*w+x,i=k*4,R=data[i],G=data[i+1],B=data[i+2];
     const c=R-G>85&&R-B>75?1:B-R>65&&G<145?2:G-R>78&&B-R>55?3:R-B>53&&G-B>53&&G>170?4:0;
     mask[k]=c;
     if(c===last&&c)marks.at(-1)[2]=y;
     else if(c)marks.push([x,y,y,c]);
     last=c;
   }
 }
 const red=(x,y)=>mask[w*y+x]===1;
 const stems=runs(l,r,x=>count(top,split,y=>red(x,y))>22);
 const at=x=>({x,time:timeAt(axis,x)});
 for(const [a,b] of stems){
   if(b-a>7)continue;
   const x=Math.floor((a+b)/2);
   const line=runs(top,split,y=>count(a,b,t=>red(t,y))>0,21,6).sort(([a,b],[c,d])=>d-c-b+a)[0];
   if(!line)continue;
   const [s,e]=line;
   const wings=(y,r)=>count(3,r,d=>red(x-d,y)&&red(x+d,y));
   const peaks=runs(s-6,e+6,y=>wings(y,8)>=2,1,2);
   const cross=peaks.find(([a,b])=>a>s+5&&b<e-5&&b-a>=7);
   const bp={...at(x),systolic:peaks.some(([i])=>Math.abs(i-s)<7)?scaled(s+1):null,
     diastolic:peaks.some(([,i])=>Math.abs(i-e)<7)?scaled(e-2):null,
     mean:cross?scaled((cross[0]+cross[1])/2):null};
   pressure.push(bp);
 }
 // Sample at one-minute intervals, excluding pressure stems where possible.
 for(let t=Math.floor((l-axis.lines[0])*15/axis.spacing);;t++){
   const x=Math.round(axis.lines[0]+t*axis.spacing/15);
   if(x>=r)break;
   if(x<l)continue;
   const obs=at(x);
   for(const [c,key,from,to] of [[1,'redTrace',top,split],[2,'respiratoryRate',top,split],[3,'oxygenSaturation',top,split],[4,'endTidalCO2',split,h]]){
     const spans=runs(from,to,y=>count(Math.max(l,x-2),Math.min(r,x+3),u=>mask[y*w+u]===c)>0,1,1);
     const good=spans.filter(([a,b])=>b-a<=(c===1?16:12)&&(c!==2||b-a>=4)&&(c!==1||b-a>=5));
     if(good.length===1)obs[key]=scaled((good[0][0]+good[0][1]-1)/2,c===4);
   }
   if(Object.keys(obs).length>2)samples.push(obs);
 }
 return {box:[l,top,r,h],split,method:'Approximate plot coordinates. Upper scale 0–200, lower 0–100. Red can mix HR, pulse and pressure. Crossings and symbols can distort values. Verify against the original.',samples,pressure,markKey:'[x, first y, last y, colour] 1 red, 2 blue, 3 cyan, 4 yellow',marks};
}
