// Identify a solid perimeter colour before any resizing or quantisation.
function outsideColor({w,h,p},whiteOnly){
 const sides=[[],[],[],[]],corners=[],bins=new Map()
 function add(i,side,corner){
  const k=i*4
  if(p[k+3]<224)return
  const key=(p[k]>>4)*256+(p[k+1]>>4)*16+(p[k+2]>>4)
  const bin=bins.get(key)||{n:0,r:0,g:0,b:0}
  bin.n++;bin.r+=p[k];bin.g+=p[k+1];bin.b+=p[k+2];bins.set(key,bin)
  sides[side].push(k)
  if(corner)corners.push(k)
 }
 for(let x=0;x<w;x++){
  const corner=x<w*.08||x>=w*.92
  add(x,0,corner);add((h-1)*w+x,1,corner)
 }
 for(let y=0;y<h;y++){
  const corner=y<h*.08||y>=h*.92
  add(y*w,2,corner);add(y*w+w-1,3,corner)
 }
 const perimeter=2*(w+h),candidates=[[255,255,255]]
 if(!whiteOnly)for(const v of [...bins.values()].sort((a,b)=>b.n-a.n).slice(0,10)){
  candidates.push([v.r,v.g,v.b].map(n=>Math.round(n/v.n)))
 }
 let best=null,score=0
 for(const rgb of candidates){
  const diff=k=>Math.max(Math.abs(p[k]-rgb[0]),Math.abs(p[k+1]-rgb[1]),Math.abs(p[k+2]-rgb[2]))
  const support=sides.map(side=>side.reduce((n,k)=>n+(diff(k)<=12),0))
  const count=support.reduce((a,b)=>a+b,0),near=corners.filter(k=>diff(k)<=12).length
  const runs=support.filter((n,i)=>n>=(i<2?w:h)*.1).length
  if(!count||(!whiteOnly&&(runs<2||count<perimeter*.18||near<perimeter*.025)))continue
  const weight=count+near*3+(Math.min(...rgb)>=247?perimeter*.08:0)
  if(weight<=score)continue
  const errors=sides.flat().map(diff).filter(d=>d<=12).sort((a,b)=>a-b)
  const noise=errors[Math.floor(errors.length*.9)]
  score=weight
  best={rgb,tol:Math.min(26,12+noise*2),jump:Math.min(15,5+noise*2)}
 }
 return best
}
export function autoMask(src,whiteOnly=false){
 const {w,h,p}=src,n=w*h,bits=new Uint8Array(n),bg=outsideColor(src,whiteOnly)
 if(!bg)return {w,h,bits}
 const {rgb,tol,jump}=bg,eligible=new Uint8Array(n),queue=new Int32Array(n)
 let end=0
 for(let i=0;i<n;i++){
  const k=4*i
  if(p[k+3]<16){eligible[i]=2;continue}
  const diff=Math.max(Math.abs(p[k]-rgb[0]),Math.abs(p[k+1]-rgb[1]),Math.abs(p[k+2]-rgb[2]))
  if(diff<=tol)eligible[i]=diff<=jump?2:1
 }
 // Close isolated one-pixel breaks and prevent diagonal leakage.
 const barrier=new Uint8Array(n)
 if(Math.min(w,h)>=12)for(let i=w+1;i<n-w-1;i++){
  if(i%w===0||i%w===w-1||!eligible[i])continue
  if((!eligible[i-1]&&!eligible[i+1])||(!eligible[i-w]&&!eligible[i+w])||
    (!eligible[i-w-1]&&!eligible[i+w+1])||(!eligible[i-w+1]&&!eligible[i+w-1]))barrier[i]=1
 }
 function visit(i,prev){
  if(bits[i]||!eligible[i]||barrier[i])return
  if(eligible[i]===1){
   const a=i*4,b=prev*4
   if(prev<0||Math.max(Math.abs(p[a]-p[b]),Math.abs(p[a+1]-p[b+1]),Math.abs(p[a+2]-p[b+2]))>jump)return
  }
  bits[i]=1;queue[end++]=i
 }
 for(let x=0;x<w;x++){visit(x,-1);visit(n-w+x,-1)}
 for(let y=0;y<h;y++){visit(y*w,-1);visit(y*w+w-1,-1)}
 for(let head=0;head<end;head++){
  const i=queue[head]
  if(i%w)visit(i-1,i)
  if(i%w<w-1)visit(i+1,i)
  if(i>=w)visit(i-w,i)
  if(i<n-w)visit(i+w,i)
 }
 for(let i=0;i<n;i++){
  if(barrier[i]&&eligible[i]===2&&(bits[i-1]||bits[i+1]||bits[i-w]||bits[i+w]))bits[i]=1
  if(p[4*i+3]<16)bits[i]=0
 }
 return {w,h,bits,rgb}
}

// Integrate subject coverage independently from colour so the backdrop never
// lightens the outer row of beads. The mask stays in source coordinates.
export function projectCutout({p,w:W,h:H},mask,w,h){
 const sums=new Float64Array(w*h*4),out=new Uint8ClampedArray(4*w*h),bits=new Uint8Array(w*h)
 const sx=w/W,sy=h/H,coverage=new Float32Array(w*h)
 for(let y=0;y<H;y++){
  const y0=y*sy,y1=(y+1)*sy
  for(let x=0;x<W;x++){
   const i=y*W+x,k=i*4
   if(mask?.bits[i]||!p[k+3])continue
   const x0=x*sx,x1=(x+1)*sx
   for(let b=Math.floor(y0);b<Math.min(y1,h);b++){
    const dy=Math.min(b+1,y1)-Math.max(b,y0)
    for(let a=Math.floor(x0);a<Math.min(x1,w);a++){
     const weight=(Math.min(a+1,x1)-Math.max(a,x0))*dy*p[k+3],j=(b*w+a)*4
     sums[j]+=weight*p[k];sums[j+1]+=weight*p[k+1];sums[j+2]+=weight*p[k+2];sums[j+3]+=weight
    }
   }
  }
 }
 for(let i=0;i<w*h;i++){
  const j=i*4,alpha=sums[j+3]
  coverage[i]=Math.min(1,alpha/255)
  if(alpha<102-1e-6)bits[i]=1
  if(alpha<1e-6)continue
  for(let c=0;c<3;c++)out[j+c]=sums[j+c]/alpha
  out[j+3]=255
 }
 return {w,h,bits,p:out,coverage}
}
