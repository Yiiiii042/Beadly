import {CLEAR} from './palette.js'
// Only '' is empty. Transparent beads count as physical connections.
function visit(i,w,h,diagonal,fn){
 const x=i%w,l=x>0,r=x<w-1
 if(l)fn(i-1)
 if(r)fn(i+1)
 for(const j of [i-w,i+w])if(j>=0&&j<w*h){
  fn(j)
  if(diagonal&&l)fn(j-1)
  if(diagonal&&r)fn(j+1)
 }
}
function parts(data,w,h,diagonal){
 const ids=new Int32Array(data.length).fill(-1),groups=[]
 for(let i=0;i<data.length;i++){
  if(!data[i]||ids[i]>=0)continue
  const cells=[i],id=groups.length
  ids[i]=id;groups.push(cells)
  for(let k=0;k<cells.length;k++)visit(cells[k],w,h,diagonal,j=>{
   if(data[j]&&ids[j]<0){ids[j]=id;cells.push(j)}
  })
 }
 return {ids,groups}
}
// Keep thin diagonal strokes intact during speck removal. Mechanical
// connectivity is stricter and uses shared sides only.
export function prune(data,w,h,locked){
 const {groups}=parts(data,w,h,true)
 const main=groups.reduce((a,b)=>b.length>a.length?b:a,[])
 let removed=0
 for(const group of groups){
  if(group===main||group.length>2||group.some(i=>locked[i]===2))continue
  for(const i of group){data[i]='';removed++}
 }
 return removed
}
function outline({w,h,data},color){
 // Flood only exterior space. Add room where a bead touches the canvas.
 let left=0,top=0,right=0,bottom=0
 data.forEach((v,i)=>{
  if(!v)return
  if(i%w===0)left=1
  if(i%w===w-1)right=1
  if(i<w)top=1
  if(i>=w*(h-1))bottom=1
 })
 const W=w+left+right,H=h+top+bottom,out=Array(W*H).fill('')
 data.forEach((v,i)=>out[(Math.floor(i/w)+top)*W+i%w+left]=v)
 const seen=new Uint8Array(out.length),queue=[]
 function add(i){if(!seen[i]&&!out[i]){seen[i]=1;queue.push(i)}}
 for(let x=0;x<W;x++){add(x);add(out.length-W+x)}
 for(let y=0;y<H;y++){add(y*W);add(y*W+W-1)}
 for(let k=0;k<queue.length;k++)visit(queue[k],W,H,false,add)
 let rim=0
 data.forEach((v,i)=>{
  if(!v)return
  visit((Math.floor(i/w)+top)*W+i%w+left,W,H,true,j=>{
   if(seen[j]&&!out[j]){out[j]=color;rim++}
  })
 })
 return {data:out,w:W,h:H,rim}
}
// A simultaneous wave from every occupied cell records the shortest
// candidate paths between components. Join only disjoint trees.
function bridge({data,w,h}){
 const {groups,ids}=parts(data,w,h,false)
 if(groups.length<2)return 0
 const prev=new Int32Array(data.length).fill(-1),dist=new Int32Array(data.length)
 const queue=[],edges=[],roots=groups.map((_,i)=>i)
 const centers=groups.map(group=>{
  let x=0,y=0
  for(const i of group){x+=i%w;y+=Math.floor(i/w)}
  return [x/group.length,y/group.length]
 })
 // Among equal-length paths favour the middle of the facing edges.
 function offset(i,j){
  const horizontal=Math.abs(i-j)===1&&w>1,axis=horizontal?1:0
  const pos=horizontal?Math.floor(i/w):i%w
  return (pos-centers[ids[i]][axis])**2+(pos-centers[ids[j]][axis])**2
 }
 data.forEach((k,i)=>{if(k)queue.push(i)})
 for(let k=0;k<queue.length;k++){
  const i=queue[k]
  visit(i,w,h,false,j=>{
   if(ids[j]<0){
    ids[j]=ids[i];prev[j]=i;dist[j]=dist[i]+1;queue.push(j)
   }else if(ids[j]!==ids[i]&&i<j)edges.push([dist[i]+dist[j],i,j,offset(i,j)])
  })
 }
 function root(a){
  while(a!==roots[a]){roots[a]=roots[roots[a]];a=roots[a]}
  return a
 }
 let added=0,remaining=groups.length-1
 for(const [,i,j] of edges.sort((a,b)=>a[0]-b[0]||a[3]-b[3])){
  const a=root(ids[i]),b=root(ids[j])
  if(a===b)continue
  roots[a]=b
  for(let p of [i,j])while(p>=0&&!data[p]){data[p]=CLEAR;added++;p=prev[p]}
  if(!--remaining)break
 }
 return added
}
export function assemble(data,w,h,locked,border='none',removed=0){
 removed+=prune(data,w,h,locked)
 const base={w,h,data,rim:0}
 const grid=border==='H7'||border===CLEAR?outline(base,border):base
 return {...grid,removed,links:bridge(grid)}
}
