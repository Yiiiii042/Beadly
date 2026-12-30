// Work in OKLab, before mapping to dyes. Sample both sides of a stroke
// separately so antialiasing is not mistaken for a new pigment.
const axes=[[1,0],[0,1],[1,1],[1,-1]]
function around(i,w,h,fn){
 const x=i%w,y=(i-x)/w
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  if((dx||dy)&&x+dx>=0&&x+dx<w&&y+dy>=0&&y+dy<h)fn(i+dy*w+dx,dx*dy!==0)
 }
}
function across(i,w,h,fn){
 const x=i%w,y=(i-x)/w
 for(const [dx,dy] of axes){
  if(x<Math.abs(dx)||x>=w-Math.abs(dx)||y<Math.abs(dy)||y>=h-Math.abs(dy))continue
  const d=dy*w+dx
  fn(i-d,i+d)
 }
}
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
// A bead straddling two solid fills should not synthesize a third shade.
// Only snap when both pigments are present in the original tile and most
// samples sit very close to one of them. Gradients keep their mean.
function edgePigments(samples){
 const n=samples.length
 if(n<4)return null
 const lo=samples[0],hi=samples[n-1],d=gap(lo,hi)
 if(d<.010)return null
 const tol=Math.min(.0012,d*.045)
 let l=0,h=0
 for(const p of samples){
  if(gap(p,lo)<tol)l++
  else if(gap(p,hi)<tol)h++
 }
 if(!l||!h||l+h<n*.78)return null
 return {lo,hi,dark:l/(l+h)}
}
// Integrate every source pixel at large reductions. A uniform lattice can
// miss an entire one-pixel stroke when the grid and artwork are in phase.
// Split off a distinct minority pigment only if it is spatially coherent.
function denseCell({p,w},x,y,sx,sy,mask,fallback,lab){
 const x0=x*sx,x1=(x+1)*sx,y0=y*sy,y1=(y+1)*sy
 const l=Math.floor(x0),r=Math.ceil(x1-1e-8),t=Math.floor(y0),b=Math.ceil(y1-1e-8)
 let R=0,G=0,B=0,n=0,peak=0,seed=0
 for(let v=t;v<b;v++){
  const dy=Math.min(v+1,y1)-Math.max(v,y0)
  for(let u=l;u<r;u++){
   const i=v*w+u,j=i*4
   if(mask?.bits[i]||p[j+3]<8)continue
   const weight=dy*(Math.min(u+1,x1)-Math.max(u,x0))*p[j+3]/255
   n+=weight;R+=p[j]*weight;G+=p[j+1]*weight;B+=p[j+2]*weight
  }
 }
 if(!n)return {mean:fallback,low:fallback,high:fallback}
 R/=n;G/=n;B/=n
 const mean=lab([Math.round(R),Math.round(G),Math.round(B)])
 const flat={mean,low:mean,high:mean}
 for(let v=t;v<b;v++)for(let u=l;u<r;u++){
  const i=v*w+u,j=i*4
  if(p[j+3]<96||mask?.bits[i])continue
  const d=(p[j]-R)**2+(p[j+1]-G)**2+(p[j+2]-B)**2
  if(d>peak){peak=d;seed=j}
 }
 if(peak<42**2)return flat
 const dr=p[seed]-R,dg=p[seed+1]-G,db=p[seed+2]-B
 let mass=0,a=0,c=0,d=0,loX=r,hiX=l,loY=b,hiY=t,ambiguous=0
 for(let v=t;v<b;v++){
  const dy=Math.min(v+1,y1)-Math.max(v,y0)
  for(let u=l;u<r;u++){
   const i=v*w+u,j=i*4
   if(p[j+3]<8||mask?.bits[i])continue
   const weight=dy*(Math.min(u+1,x1)-Math.max(u,x0))*p[j+3]/255
   const projection=((p[j]-R)*dr+(p[j+1]-G)*dg+(p[j+2]-B)*db)/peak
   if(projection>.15&&projection<.65)ambiguous+=weight
   if(projection<.41)continue
   mass+=weight;a+=p[j]*weight;c+=p[j+1]*weight;d+=p[j+2]*weight
   loX=Math.min(loX,u);hiX=Math.max(hiX,u);loY=Math.min(loY,v);hiY=Math.max(hiY,v)
  }
 }
 const fraction=mass/n
 if(mass<1.8||fraction>.5||ambiguous>n*.19)return flat
 const accent=lab([Math.round(a/mass),Math.round(c/mass),Math.round(d/mass)])
 const bg=lab([R*n-a,G*n-c,B*n-d].map(z=>Math.round(z/(n-mass))))
 const contrast=gap(bg,accent)
 if(contrast<.016)return flat
 const dx=hiX-loX+1,dy=hiY-loY+1,extent=Math.max(dx/sx,dy/sy)
 // A compact glint surrounded by background inside a tile. Do not
 // promote random sensor noise or an ordinary corner from an adjacent fill.
 const spot=fraction>=.045&&extent<.83&&mass>=dx*dy*.54&&contrast>.052&&
   loX>l&&hiX<r-1&&loY>t&&hiY<b-1
 let line=extent>=.65&&fraction<.47&&mass>=.5*Math.max(dx,dy)&&contrast>.034
 // Reject a cloud of unrelated pixels that merely spans a whole tile.
 if(line){
  let runs=0
  const on=(u,v)=>{
   const j=4*(v*w+u)
   return p[j+3]>=8&&!mask?.bits[v*w+u]&&
    (p[j]-R)*dr+(p[j+1]-G)*dg+(p[j+2]-B)*db>=peak*.41
  }
  for(let v=loY;v<=hiY;v++)for(let u=loX;u<=hiX;u++)if(on(u,v)){
   if(u===loX||!on(u-1,v))runs++
   if(v===loY||!on(u,v-1))runs++
  }
  line=runs<=(dx+dy)*1.45
 }
 return {mean,low:mean,high:mean,bg,accent,line,spot,fraction}
}

function denseDetail(tiles,i,w,h){
 const tile=tiles[i]
 if(!tile.accent)return tile.mean
 if(tile.spot)return tile.accent
 if(tile.line){
  let continued=false,solid=false
  around(i,w,h,(j,diag)=>{
   const other=tiles[j]
   if(!other)return
   if(other.line&&gap(other.accent,tile.accent)<.008)continued=true
   if(!diag&&gap(other.mean,tile.accent)<.006)solid=true
  })
  if(continued&&!solid)return tile.accent
 }
 // Prefer the majority on a clean two-colour edge, without synthesising
 // extra intermediate shades along the entire boundary.
 return tile.fraction>.485?tile.mean:tile.bg
}

function cell(source,x,y,sx,sy,mask,mean,lab){
 if(Math.min(sx,sy)>=6)return denseCell(source,x,y,sx,sy,mask,mean,lab)
 const samples=[],n=Math.min(8,Math.round(Math.min(sx,sy)))
 if(n>=2)for(let v=0;v<n;v++)for(let u=0;u<n;u++){
  const pos=Math.floor((y+(v+.5)/n)*sy)*source.w+Math.floor((x+(u+.5)/n)*sx)
  if(source.p[4*pos+3]<96||mask?.bits[pos])continue
  samples.push(lab(source.p.subarray(4*pos,4*pos+3)))
 }
 if(samples.length<2)return {mean,low:mean,high:mean}
 samples.sort((a,b)=>a[0]-b[0])
 const len=samples.length,count=Math.max(1,Math.round(len*.19))
 // A lone extreme subpixel is a weak basis for a whole bead. Real
 // strokes crossing a tile typically have multiple supporting samples.
 if(len>=9){
  if(samples[1][0]-samples[0][0]>.23)samples[0]=samples[1]
  if(samples[len-1][0]-samples[len-2][0]>.23)samples[len-1]=samples[len-2]
 }
 let low=samples[0],high=samples[len-1]
 for(let j=1;j<count;j++){
  low=mix(low,samples[j],1/(j+1))
  high=mix(high,samples[len-j-1],1/(j+1))
 }
 // Use a robust centre for the peak test, even on partly masked tiles.
 return {pair:edgePigments(samples),low,high,mean:mix(mean,samples.reduce((a,b,j)=>mix(a,b,1/(j+1))),.6)}
}
export function trace(source,w,h,p,hidden,mask,locked,lab){
 const sx=source.w/w,sy=source.h/h,tiles=Array(w*h).fill(null),ink=new Uint8Array(w*h)
 const points=tiles.slice()
 for(let i=0;i<tiles.length;i++){
  if(hidden[i]||p[i*4+3]<110)continue
  const avg=lab(p.subarray(i*4,i*4+3))
  tiles[i]=cell(source,i%w,Math.floor(i/w),sx,sy,locked[i]===2?null:mask?.edge,avg,lab)
 }
 for(let i=0;i<tiles.length;i++){
  if(!tiles[i])continue
  if(tiles[i].accent){
   points[i]=denseDetail(tiles,i,w,h)
   if(points[i]===tiles[i].accent)ink[i]=points[i][0]<tiles[i].bg[0]?1:2
   continue
  }
  const {mean,low,high}=tiles[i],span=high[0]-low[0]
  let ridge=0,glint=0
  across(i,w,h,(a,b)=>{
   const left=tiles[a]?.mean[0]??1,right=tiles[b]?.mean[0]??1
   if(!tiles[a]&&!tiles[b])return
   // A contour is a valley, not simply a boundary between two fills.
   const depth=Math.min(left,right)-mean[0]
   glint=Math.max(glint,mean[0]-Math.max(left,right))
   if(depth>.018)ridge=Math.max(ridge,depth+.36*(mean[0]-low[0]))
  })
  // Use actual source colours. A stroke or catchlight must be a local
  // extremum; never subtract lightness or expand it into adjacent fills.
  if(ridge>.103&&low[0]<.77){
   ink[i]=1
   points[i]=span>.5&&mean[0]-low[0]>.48?low:mix(mean,low,.62)
  }else if(glint>.155&&high[0]>.85){
   ink[i]=2
   points[i]=mix(mean,high,.62)
  }else if(span>.16){
   // At a two-colour boundary, select the majority pigment symmetrically.
   const pos=(mean[0]-low[0])/span
   points[i]=mix(mean,pos<.5?low:high,Math.min(1,Math.abs(pos-.5)*4))
  }else points[i]=mean
  const pair=tiles[i].pair
  if(pair){
   // A one-pixel line can cover a small part of a cell. Its cross-section
   // has a local extremum, unlike the fringe on one side of a thick line.
   const {lo,hi,dark}=pair
   let useDark=dark>=.5
   if(ink[i]){
    const darkLine=ink[i]===1,coverage=darkLine?dark:1-dark
    let run=false,solid=false
    const like=t=>t?.pair&&gap(darkLine?t.pair.lo:t.pair.hi,darkLine?lo:hi)<.003
    across(i,w,h,(a,b)=>{if(like(tiles[a])&&like(tiles[b]))run=true})
    around(i,w,h,(j,diag)=>{
     if(!diag&&tiles[j]&&gap(tiles[j].mean,darkLine?lo:hi)<.006)solid=true
    })
    // Very narrow strokes still have support along their length. Avoid
    // leaving a half-tone speck beside an already solid outline.
    if(coverage>=.20||run&&!solid||darkLine&&mean[0]-low[0]>.48)useDark=darkLine
   }
   points[i]=useDark?lo:hi
  }
 }
 return {points,ink}
}

// Measure the original samples, not the contrast introduced by palette snapping.
function gap(p,q){
 return (p[0]-q[0])**2+1.45*((p[1]-q[1])**2+(p[2]-q[2])**2)
}
export function features(raw,w,h,points,ink){
 const fixed=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++){
  const p=points[i]
  if(!p)continue
  let near=Infinity,n=0,contrast=0,similar=0
  around(i,w,h,j=>{
   const q=points[j]
   if(!q)return
   const d=gap(p,q)
   near=Math.min(near,d);n++
   if(d>.0081)contrast++
   if(d<.0016)similar++
  })
  // Strong single-cell accents (including coloured highlights and pupils).
  if(n&&near>.015&&contrast===n){fixed[i]=1;continue}
  if(!n||similar>=6)continue
  const x=i%w,y=(i-x)/w
  const at=(dx,dy)=>x+dx>=0&&x+dx<w&&y+dy>=0&&y+dy<h?points[i+dx+dy*w]:null
  for(const [dx,dy] of axes){
   const l=at(-dy,dx),r=at(dy,-dx)
   if(!l&&!r)continue
   const flank=Math.min(l?gap(l,p):1,r?gap(r,p):1)
   if(flank<.0025)continue
   // Random neighbours often share a rough tone. A stroke has a much
   // tighter longitudinal match, with both sides on the same side of it.
   if(l&&r&&gap(l,r)>1.55*flank&&flank<.018)continue
   const close=q=>q&&gap(q,p)<Math.min(flank*.085,.0016)
   const a=close(at(-dx,-dy)),b=close(at(dx,dy))
   // A continuous line, its endpoints, or a short mark against two flanks.
   if((a&&b)||(a&&close(at(-2*dx,-2*dy)))||(b&&close(at(2*dx,2*dy)))||
     ((a||b)&&(flank>.018||ink[i]&&flank>.010))){
    fixed[i]=1;break
   }
  }
 }
 return fixed
}

// In a mottled fill, estimate a common colour from a wider neighbourhood.
// Exclude distant pigments and high-contrast structures from the consensus.
function flatEstimate(i,w,h,points,fixed,radius,band){
 const x=i%w,y=(i-x)/w,p=points[i],mean=[0,0,0]
 let n=0,all=0
 for(let b=Math.max(0,y-radius);b<=Math.min(h-1,y+radius);b++)
 for(let a=Math.max(0,x-radius);a<=Math.min(w-1,x+radius);a++){
  const j=b*w+a,q=points[j]
  if(!q)continue
  all++
  if(fixed[j]||gap(p,q)>band)continue
  n++;mean[0]+=q[0];mean[1]+=q[1];mean[2]+=q[2]
 }
 return n>=all*.65&&n>=4?mean.map(v=>v/n):null
}
export function consolidate(raw,w,h,points,ink,level,locked,labs,dist,fixed=features(raw,w,h,points,ink)){
 const cost=[0,.003,.007,.012][level],limit=[0,.085,.14,.185][level]
 const band=[0,.0036,.0072,.012][level],n=raw.length
 const frozen=i=>!raw[i]||!points[i]||locked[i]||fixed[i]
 const anchor=points.map((p,i)=>{
  if(frozen(i))return p
  const mean=flatEstimate(i,w,h,points,fixed,level===3?3:2,band)
  return mean?mix(p,mean,[0,.38,.68,.81][level]):p
 })
 const allowed=(i,k)=>{
  const a=labs[raw[i]],b=labs[k]
  return Math.abs(a[0]-b[0])<=limit&&gap(a,b)<=limit*limit*1.6
 }
 // Pool the votes over a wider window only when no local colour has a
 // connected majority. Every candidate still comes from this neighbourhood.
 let out=raw.slice()
 if(level>=2)for(let i=0;i<n;i++){
  if(frozen(i)||anchor[i]===points[i])continue
  const x=i%w,y=(i-x)/w,r=level===2?2:3,votes=new Map()
  let sides=0
  around(i,w,h,(j,diag)=>{if(!diag&&raw[j]===raw[i])sides++})
  if(sides>=2)continue
  for(let b=Math.max(0,y-r);b<=Math.min(h-1,y+r);b++)
  for(let a=Math.max(0,x-r);a<=Math.min(w-1,x+r);a++){
   const j=b*w+a,k=raw[j]
   if(!frozen(j)&&allowed(i,k))votes.set(k,(votes.get(k)||0)+1)
  }
  let best=Infinity
  for(const [k,count] of votes){
   const score=dist(anchor[i],labs[k])+.1*gap(labs[raw[i]],labs[k])-cost*Math.sqrt(count)*.55
   if(score<best){out[i]=k;best=score}
  }
 }
 // Read a stable snapshot on each pass so one decision cannot cascade
 // down a row. Preserve corners and both sides of a clean boundary.
 for(let pass=0;pass<level+1;pass++){
  const next=out.slice()
  let changed=0
  for(let i=0;i<n;i++){
   if(frozen(i))continue
   const c=out[i],votes=new Map([[c,0]])
   let total=0,sides=0
   around(i,w,h,(j,diag)=>{
    const v=out[j]
    if(!v)return
    if(!diag&&v===c)sides++
    const wt=diag?.64:1
    total+=wt;votes.set(v,(votes.get(v)||0)+wt)
   })
   const own=votes.get(c)
   if(votes.size===1||sides>=3||own>=total*.58||sides>=2&&votes.size===2&&own>=2.6)continue
   // Blend nearby source tones only within a noisy area.
   let winner=c,best=Infinity
   for(const [k,support] of votes){
    if(k!==c&&(!allowed(i,k)||support<1.4||support<own-.1))continue
    const shift=gap(labs[raw[i]],labs[k])
    const score=dist(anchor[i],labs[k])+.28*shift-cost*support
    if(score<best){winner=k;best=score}
   }
   if(winner!==c){next[i]=winner;changed++}
  }
  out=next
  if(!changed)break
 }
 // Consolidate remaining compact fragments as a unit. Never penalise a
 // pigment just because it occurs only a few times in the whole drawing.
 const seen=new Uint8Array(n),result=out.slice()
 for(let i=0;i<n;i++){
  const c=out[i]
  if(!c||seen[i])continue
  const cells=[i],ring=new Map()
  seen[i]=1
  for(const j of cells)around(j,w,h,(k,diag)=>{
   const v=out[k]
   if(v===c){if(!seen[k]){seen[k]=1;cells.push(k)}}
   else if(v)ring.set(v,(ring.get(v)||0)+(diag?.55:1))
  })
  const size=cells.length
  if(size>[0,2,6,12][level]||!ring.size||cells.some(frozen))continue
  const peak=Math.max(...ring.values())
  let best=Infinity,choice=c
  for(const [v,s] of ring){
   if(s<peak*.35||!cells.every(j=>allowed(j,v)))continue
   const loss=cells.reduce((sum,j)=>sum+dist(anchor[j],labs[v])-dist(anchor[j],labs[c]),0)/size
   const score=loss+.014*(1-s/peak)+.25*gap(labs[c],labs[v])
   if(score<best){best=score;choice=v}
  }
  if(best<cost*4/Math.sqrt(size))for(const j of cells)result[j]=choice
 }
 return result
}

// Separate fragile accents from scattered dyes before local cleanup.
// Only actual image beads contribute to rarity, never padding or bridges.
export function sparseRegions(raw,w,h,ink,level,locked,fixed){
 const groups=new Map(),fragments=[],stable=fixed.slice()
 let total=0
 for(let i=0;i<raw.length;i++){
  const k=raw[i]
  if(!k)continue
  total++
  if(!groups.has(k))groups.set(k,[])
  groups.get(k).push(i)
 }
 const rare=Math.max(3,Math.floor(total*[0,.006,.014,.025][level]))
 const seen=new Uint8Array(raw.length)
 for(const [key,indices] of groups){
  if(indices.length>rare)continue
  for(const i of indices){
   if(seen[i])continue
   const cells=[i]
   seen[i]=1
   for(const j of cells)around(j,w,h,q=>{
    if(raw[q]===key&&!seen[q]){seen[q]=1;cells.push(q)}
   })
   // Treat diagonals as continuous. One isolated pair may be a tiny motif.
   if(cells.length>2||cells.length===2&&(level===1||indices.length===2)||
      cells.some(j=>locked[j]||fixed[j]||ink[j])){
    for(const j of cells)stable[j]=1
   }else fragments.push({key,cells,n:indices.length})
  }
 }
 return {stable,fragments,total}
}

// Use one snapshot of the cleaned drawing. A target must still be common
// after local smoothing, and a merge cannot create another target.
export function mergeScattered(base,raw,w,h,points,ink,level,locked,labs,metric,regions){
 const counts=new Map(),data=base.slice()
 for(const k of base)if(k)counts.set(k,1+(counts.get(k)||0))
 // Also catch colours reduced to a few specks by the first passes.
 const {total}=regions,fragments=regions.fragments.slice()
 const residual=sparseRegions(base,w,h,ink,level,locked,regions.stable)
 const handled=new Uint8Array(base.length)
 for(const part of fragments)for(const i of part.cells)handled[i]=1
 for(const part of residual.fragments){
  if(part.cells.every(i=>!handled[i]&&raw[i]===base[i]))fragments.push(part)
 }
 const common=Math.max(8,total*[0,.05,.03,.026][level])
 const radius=[0,.045,.078,.108][level],light=[0,.033,.058,.08][level]
 let merged=0
 for(const {key,cells,n} of fragments){
  if(cells.some(i=>!base[i]))continue
  const a=labs[key],ring=new Map()
  for(const i of cells)around(i,w,h,(j,diag)=>{
   const v=base[j]
   if(v&&!cells.includes(j))ring.set(v,(ring.get(v)||0)+(diag?.6:1))
  })
  let best=Infinity,pick
  for(const [target,count] of counts){
   if(key===target||count<Math.max(common,n*[0,6,4,3][level]))continue
   const b=labs[target],support=ring.get(target)||0
   // Prefer a locally joined fill when it is a close match. Strong
   // denoising can also swallow a mark into an unrelated background;
   // allow a globally near-identical dye to correct that large shift.
   if(!support&&cells.some(i=>ring.has(base[i])&&gap(a,labs[base[i]])<.01))continue
   if(Math.abs(a[0]-b[0])>light)continue
   // Symmetric penalty for tinting a neutral or crossing into another hue.
   const distance=.7*gap(a,b)+.15*(metric(a,b)+metric(b,a))
   if(distance>(radius*(support?1:.75))**2)continue
   // Bound error against the real source, not just the two dye chips.
   let loss=0
   for(const i of cells)loss=Math.max(loss,gap(points[i],b)-gap(points[i],a))
   if(loss>radius*radius*1.3)continue
   const score=(distance+.35*loss)/((1+.12*Math.log2(count/n))*(1+.22*Math.min(4,support)))
   if(score<best){best=score;pick=target}
  }
  if(pick)for(const j of cells){data[j]=pick;merged++}
 }
 return {data,merged}
}

// Average weak fluctuations within a colour ramp before deciding between
// fitted dyes. Two small bilateral passes reduce oscillations around a dye
// boundary. Reuse the original samples for masks, ink, and sharp contours.
export function steadyTones(points,w,h,level,ink,locked,fixed){
 const radius=[0,1,2,3][level],band=[0,.038,.058,.073][level]**2
 let field=points
 for(let pass=0;pass<level;pass++){
  const next=field.slice()
  for(let i=0;i<points.length;i++){
   const p=points[i]
   if(!p||fixed[i]||locked[i]||ink[i])continue
   const x=i%w,y=(i-x)/w
   let l=0,a=0,b=0,total=0,count=0,same=0
   for(let v=Math.max(0,y-radius);v<=Math.min(h-1,y+radius);v++)
   for(let u=Math.max(0,x-radius);u<=Math.min(w-1,x+radius);u++){
    const j=v*w+u,q=field[j]
    if(!q||fixed[j]||locked[j]||ink[j])continue
    const dist=gap(field[i],q)
    if(dist>=band||gap(p,points[j])>band*2)continue
    if(gap(p,points[j])<1e-7)same++
    const weight=(1-dist/band)/(1+((x-u)**2+(y-v)**2)/(radius*radius))
    l+=weight*q[0];a+=weight*q[1];b+=weight*q[2];total+=weight;count++
   }
   // Avoid moving exact swatches on either side of a crisp boundary.
   if(count<5||same>=count*.4)continue
   next[i]=[l/total,a/total,b/total]
  }
  field=next
 }
 return field
}
