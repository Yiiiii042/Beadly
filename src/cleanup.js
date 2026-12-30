// SD-πXL §4.2 and Eq. 5, adapted to deterministic, palette-constrained
// editing. Derive edges before dye snapping. Only test local label changes,
// never optimise away a detail just because it has high spatial frequency.
const around=[0,1,2,5,8,7,6,3]
const dx=[-1,0,1,-1,0,1,-1,0,1],dy=[-1,-1,-1,0,0,0,1,1,1]

// Canny-style thinning and hysteresis on continuous OKLab and coverage.
// Use the strongest channel's direction so equal-lightness details count too.
function edgeMap(points,coverage,w,h){
 const n=w*h,mag=new Float32Array(n),step=new Int32Array(n)
 const edges=new Uint8Array(n),queue=[]
 for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
  let best=0
  for(let c=0;c<4;c++){
   let gx=0,gy=0
   for(const k of around){
    const j=i+dx[k]+dy[k]*w
    const v=c===3?coverage[j]*.21:(points[j]?.[c]??points[i]?.[c]??0)
    gx+=dx[k]*(dy[k]?1:2)*v
    gy+=dy[k]*(dx[k]?1:2)*v
   }
   const m=gx*gx+gy*gy
   if(m<=best)continue
   best=m
   step[i]=Math.abs(gx)>2.414*Math.abs(gy)?1:Math.abs(gy)>2.414*Math.abs(gx)?w:gx*gy>0?w+1:w-1
  }
  mag[i]=Math.sqrt(best)/4
 }
 for(let i=0;i<n;i++){
  const d=step[i],v=mag[i]
  if(v<.045||v<mag[i-d]||v<mag[i+d])continue
  edges[i]=v>=.10?2:1
  if(edges[i]===2)queue.push(i)
 }
 for(const i of queue)for(const k of around){
  const j=i+dx[k]+dy[k]*w
  if(edges[j]===1){edges[j]=2;queue.push(j)}
 }
 return edges
}

// The seven high-frequency bins of a real 4×4 DFT (|u| or |v| = 2).
// Conjugate pairs share an amplitude. Lookup makes each local edit O(1).
const spectrum=new Float32Array(65536).fill(-1)
function energy(bits){
 if(spectrum[bits]>=0)return spectrum[bits]
 let a=0,b=0,c=0,d=0,e=0,f=0,g=0
 for(let i=0;i<16;i++)if(bits&(1<<i)){
  const x=i%4,y=i>>2,u=x%2?-1:1,v=y%2?-1:1
  a+=u;b+=v;c+=u*v
  if(y%2)e+=y===1?u:-u
  else d+=y===0?u:-u
  if(x%2)g+=x===1?v:-v
  else f+=x===0?v:-v
 }
 return spectrum[bits]=(Math.abs(a)+Math.abs(b)+Math.abs(c)+2*Math.hypot(d,e)+2*Math.hypot(f,g))/7
}
function gain(src,w,h,i,shape,own){
 const x=i%w,y=(i-x)/w
 let sum=0,count=0
 // Average translated windows. No wrap-around or padding at frame edges.
 for(let v=Math.max(0,y-3);v<=Math.min(y,h-4);v++)
 for(let u=Math.max(0,x-3);u<=Math.min(x,w-4);u++){
  let bits=0
  for(let b=0;b<4;b++)for(let a=0;a<4;a++){
   const k=src[(v+b)*w+u+a]
   if(shape?k:k===own)bits|=1<<(b*4+a)
  }
  sum+=energy(bits)-energy(bits^(1<<((y-v)*4+x-u)))
  count++
 }
 return count?sum/count:0
}

// Only change simple boundary points. On the 8-cell ring, both regions
// must be contiguous and have a face neighbour. This protects diagonal
// chains, junctions, narrow open channels and the last cell of a hole.
function simple(ring){
 let transitions=0
 for(let k=0;k<8;k++)if(ring[k]!==ring[(k+1)%8])transitions++
 return transitions===2
}
function exterior(src,w,h){
 const outside=new Uint8Array(src.length),queue=[]
 function add(i){if(!src[i]&&!outside[i]){outside[i]=1;queue.push(i)}}
 for(let x=0;x<w;x++){add(x);add(src.length-w+x)}
 for(let y=0;y<h;y++){add(y*w);add(y*w+w-1)}
 for(const i of queue){
  if(i%w)add(i-1)
  if(i%w<w-1)add(i+1)
  if(i>=w)add(i-w)
  if(i<src.length-w)add(i+w)
 }
 return outside
}
export function cleanup(src,w,h,level,locked,fixed,{coverage,points,labs,metric}){
 if(!level||w<4||h<4)return src
 const outside=exterior(src,w,h),edges=edgeMap(points,coverage,w,h)
 const offsets=around.map(k=>dx[k]+w*dy[k]),proposals=[]
 const strength=[0,.32,.57,.85][level]
 for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
  const k=src[i],alpha=coverage[i]
  if(locked[i]||fixed[i]||(!k&&!outside[i]))continue
  const ring=offsets.map(d=>src[i+d])
  const shape=!k||ring.includes('')
  // Full source cells and empty source cells are not ambiguous cut edges.
  if(shape&&(alpha<.20||alpha>.66))continue
  const matches=ring.map(v=>shape?!!v===!!k:v===k)
  if(!simple(matches))continue
  let sides=0,support=0
  const votes=new Map()
  for(let j=0;j<8;j++){
   if(matches[j]){if(j%2)sides++;support++;continue}
   votes.set(ring[j],1+(votes.get(ring[j])||0))
  }
  // No isolated accents, corners or runs of narrow strokes.
  if(sides!==1||support<(shape?3:2)||support>3)continue
  if(shape&&k&&offsets.some(d=>!src[i+d]&&!outside[i+d]))continue
  const [next,n]=[...votes].sort((a,b)=>b[1]-a[1])[0]
  if(n<4)continue
  let loss
  if(shape){
   // Keep a genuine fine extension even at low opacity. A fringe has
   // no continuing ridge along either tangent.
   if(k&&offsets.some((d,j)=>matches[j]&&coverage[i+d]<.65&&coverage[i+d]>.08))continue
   loss=Math.max(0,k?alpha-.4:.4-alpha)*3.5
  }else{
   if(!points[i]||votes.size!==1)continue
   const p=points[i],a=labs[k],b=labs[next]
   const sep=metric(a,b)
   // Compare the two actual dye candidates to the reference sample.
   // Reject even a majority vote if the current dye is a clear match.
   loss=(metric(p,b)-metric(p,a))/Math.max(sep,1e-8)
   if(loss<0||loss>.55)continue
  }
  const weight=edges[i]===2 ? .58 : 1
  const score=strength*weight*gain(src,w,h,i,shape,k)-loss
  if(score>.035)proposals.push({i,next,score})
 }
 // One pass, highest-confidence edits first. Never let adjacent edits
 // invalidate a connectivity test or erode a stroke from its end.
 const out=src.slice(),blocked=new Uint8Array(src.length)
 for(const {i,next} of proposals.sort((a,b)=>b.score-a.score)){
  if(blocked[i])continue
  out[i]=next
  for(const d of offsets)blocked[i+d]=1
 }
 return out
}
