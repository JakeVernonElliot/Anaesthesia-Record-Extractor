// Six by nine glyph masks for the small chart font. Match the ink directly,
// since running paragraph OCR across dozens of adjacent columns loses cells.
const digits=[
 [30,33,33,33,33,33,33,33,30],[4,28,4,4,4,4,4,4,31],
 [30,33,1,1,2,12,16,32,63],[30,33,1,1,14,1,1,33,30],
 [2,6,10,18,34,63,2,2,2],[63,32,32,62,1,1,1,33,30],
 [14,16,32,62,33,33,33,33,30],[63,1,2,2,4,4,8,8,16],
 [30,33,33,33,30,33,33,33,30],[30,33,33,33,33,31,1,2,28]
];
const bits=Array.from({length:256},(_,i)=>i.toString(2).replaceAll('0','').length);
export function readNumbers({w,gray},start,end,y,strip=false){
 const matches=[];
 for(let x=start;x<=end-6;x++){
   let rows=[];
   for(let j=y;j<y+9;j++){
     let row=0;
     for(let i=0;i<6;i++)row=2*row+Number(gray[j*w+x+i]<96);
     rows.push(row);
   }
   if(!rows[0]||!rows[8])continue;
   let score=6,digit;
   for(let d=0;d<10;d++){
     let errors=0;
     for(let j=0;j<9&&errors<score;j++)if(!strip||(j!==1&&j!==7))errors+=bits[rows[j]^digits[d][j]];
     if(errors<score){score=errors;digit=d}
   }
   if(score<(strip?4:5)){matches.push({x,digit,score});x+=5}
 }
 const numbers=[];
 for(const m of matches){
   const last=numbers.at(-1),gap=m.x-(last?.xEnd??-50);
   if(gap===7||gap===11){
     last.text+=(gap===11?'.':'')+m.digit;
     last.xEnd=m.x;last.errors+=m.score;
   }else{
     let minus=!strip;
     for(let k=2;k<=5;k++)if(gray[(y+4)*w+m.x-k]>105)minus=false;
     numbers.push({x:m.x-(minus?5:0),xEnd:m.x,text:(minus?'-':'')+m.digit,errors:m.score});
   }
 }
 return numbers.map(n=>({box:[n.x,y,n.xEnd+6,y+9],value:Number(n.text),text:n.text,errors:n.errors}));
}
// Low-contrast clock faces have a vertical rule in the colon position.
// Read the four digits independently and require quarter-hour consistency.
const faces=[
 [28,34,34,65,65,65,65,65,65,34,34,28],[4,28,4,4,4,4,4,4,4,4,4,4],
 [28,34,65,1,1,2,4,8,16,32,64,127],[28,34,65,1,2,12,2,1,1,65,34,28],
 [2,6,10,10,18,34,34,66,127,2,2,2],[127,64,64,64,124,66,1,1,1,65,34,28],
 [28,34,65,64,92,98,65,65,65,65,34,28],[127,1,2,2,4,4,8,8,16,16,32,32],
 [28,34,65,65,34,28,34,65,65,65,34,28],[28,34,65,65,65,65,35,29,1,65,34,28]
];
export const clock=t=>t==null?null:[Math.floor(((Math.round(t)%1440+1440)%1440)/60),((Math.round(t)%60)+60)%60].map(i=>String(i).padStart(2,'0')).join(':');
export function axis(p,lines,top){
 const {gray,w}=p;
 const votes=new Map(),ticks=[];
 for(const [i,x] of lines.entries()){
   if(x<23||x>w-23)continue;
   const scores=[-19,-10,3,12].map(dx=>faces.map(face=>{
     let best=100;
     for(let k=-1;k<=1;k++){
       let score=0;
       for(let j=0;j<12;j++){
         let row=0;
         for(let u=0;u<7;u++)row=row*2+Number(gray[(top+4+j)*w+x+dx+k+u]<165);
         score+=bits[row^face[j]];
       }
       best=Math.min(score,best)
     }return best;
   }));
   let best=Infinity,at;
   for(let t=0;t<1440;t+=15){
     const s=clock(t).replace(':',''),score=s.split('').reduce((sum,d,j)=>sum+scores[j][d],0);
     if(score<best){best=score;at=t}
   }
   if(best<=42){
     const start=(at-i*15+1440)%1440;
     votes.set(start,(votes.get(start)||0)+1);
     ticks.push({x,label:clock(at),errors:best});
   }
 }
 const sorted=[...votes].sort((a,b)=>b[1]-a[1]);
 const start=sorted[0]?.[1]>=2&&sorted[0][1]>(sorted[1]?.[1]||0)?sorted[0][0]:null;
 return {lines,ticks,start,spacing:(lines.at(-1)-lines[0])/(lines.length-1)||null};
}
export function timeAt(axis,x){
 return axis.start==null||!axis.spacing?null:clock(axis.start+(x-axis.lines[0])*15/axis.spacing)
}

// The blue Total column uses the larger clock font at a nine-pixel pitch.
export function printedTotal({w,dark},left,right,y){
 const shapes=faces.slice();
 shapes[1]=[8,56,8,8,8,8,8,8,8,8,8,8];
 shapes[4]=[2,6,6,10,18,18,34,66,127,2,2,2];
 shapes[5]=[127,64,64,64,92,98,1,1,1,65,34,28];
 let x=left+7,s='',error=0;
 while(x<right-7){
   const tryAt=pos=>{
     let best=6,digit;
     const rows=Array.from({length:12},(_,j)=>{
       let row=0;
       for(let k=0;k<7;k++)row=2*row+Number(dark[(y+j)*w+pos+k]<128);
       return row;
     });
     for(const [d,shape] of shapes.entries()){
       const score=shape.reduce((n,v,i)=>n+bits[rows[i]^v],0);
       if(score<best){best=score;digit=d}
     }
     return {digit,best};
   };
   let match=tryAt(x);
   if(!s&&match.best>2){
     for(const dx of [-1,1]){
       const alt=tryAt(x+dx);
       if(alt.best<match.best){match=alt;x+=dx;break}
     }
   }
   if(match.digit==null){
     if(s&&!s.includes('.')&&dark[(y+11)*w+x]<140&&tryAt(x+4).digit!=null){s+='.';x+=4;continue}
     break;
   }
   s+=match.digit;error+=match.best;x+=9;
 }
 return s?{value:Number(s),text:s,errors:error}:null;
}

// The infusion bar obscures two scan lines. Compare only exposed strokes
// of the printed mg/hr(s) suffix, leaving unfamiliar units unresolved.
export function rateUnit({w,gray},x,y){
 const pattern=[
  '#.##..##...#####....#.#.###..#.##...#...###....#.',
  '##..##..#.#....#....#.##...#.##....#...#...#....#',
  '#...#...#.#....#...#..#....#.#.....#...#........#',
  '#...#...#.#....#...#..#....#.#.....#....###.....#',
  '#...#...#.#....#..#...#....#.#.....#.......#....#',
 ];
 let errors=0;
 for(const [j,row] of pattern.entries())for(let i=0;i<row.length;i++){
   if((gray[(y+j)*w+x+i]<85)!==(row[i]==='#'))errors++;
 }
 return errors<18?'mg/hr':null;
}
