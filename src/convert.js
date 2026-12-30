import {fitDyes,resolveTies} from './quantizer.js'
import {trace,consolidate,features,steadyTones,sparseRegions,mergeScattered} from './strokes.js'
import {assemble,prune} from './structure.js'
import {cleanup} from './cleanup.js'
import {projectCutout} from './edge.js'
import {palette as P,CLEAR} from './palette.js'
import {canvas} from './art.js'
export function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))}
export function ink(k){const [r,g,b]=rgb(P[k]);return (r*3+g*6+b)>1470?'#272534':'white'}
const linear=Array.from({length:256},(_,i)=>i<11?i/3294.6:((i/255+.055)/1.055)**2.4)
function lab([r,g,b]){
 r=linear[r];g=linear[g];b=linear[b];
 const l=Math.cbrt(.41222147*r+.53633254*g+.05144599*b),m=Math.cbrt(.2119035*r+.68069955*g+.10739696*b),s=Math.cbrt(.08830246*r+.28171884*g+.6299787*b)
 return [.210454*l+.793618*m-.004072*s,1.977998*l-2.428592*m+.450594*s,.025904*l+.782772*m-.808676*s]
}
const labs=Object.fromEntries(Object.keys(P).map(k=>[k,lab(rgb(P[k]))]))
export function dyeDistance(k,q){
 const a=labs[k],b=labs[q]
 return (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2
}
// Near-neutral colours need a stronger chroma penalty: a gap in the grey
// ramp should not turn a charcoal coat into alternating teal and brown.
function dye(a,b){
 const chroma=a[1]*a[1]+a[2]*a[2]
 const hue=Math.max(0,-a[1]*b[1]-a[2]*b[2])
 return (a[0]-b[0])**2+(2.8+4.8/(1+chroma*420))*((a[1]-b[1])**2+(a[2]-b[2])**2)+8*hue
}
function closest(point,keys,metric){let min=Infinity,choice;for(let k of keys){let d=metric(point,labs[k]);if(d<min){min=d;choice=k}}return choice}
// The selected size is the outside edge of the physical square board.
// Sample only the image rectangle: blank margins must not bias dye fitting,
// flood fill, line tracing, or the foreground alpha mask.
function rimWidth(border){return border&&border!=='none'?2:0}
export function innerSide(side,border){return side-rimWidth(border)}
export function imageArea(img,side,border='none'){
 const span=innerSide(side,border)
 const longest=Math.max(img.width,img.height)
 const w=Math.max(1,Math.round(img.width*span/longest))
 const h=Math.max(1,Math.round(img.height*span/longest))
 return {w,h,x:Math.floor((side-w)/2),y:Math.floor((side-h)/2)}
}
export function sample(img,side){
 const {w,h}=imageArea(img,side), source=readPixels(img), out=new Uint8ClampedArray(w*h*4)
 // Area sampling with an edge-preserving dark-line vote. Browser interpolation
 // softens one-cell outlines, so each output cell uses real source pixels and
 // keeps a supported dark minority when it forms a connected contour.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const x0=Math.floor(x*source.w/w),x1=Math.max(x0+1,Math.ceil((x+1)*source.w/w))
  const y0=Math.floor(y*source.h/h),y1=Math.max(y0+1,Math.ceil((y+1)*source.h/h))
  let r=0,g=0,b=0,a=0,n=0,darkN=0,minL=1,minIndex=-1
  for(let sy=y0;sy<y1;sy++)for(let sx=x0;sx<x1;sx++){
   const j=(sy*source.w+sx)*4,alpha=source.p[j+3]/255;if(!alpha)continue
   const rr=source.p[j]/255,gg=source.p[j+1]/255,bb=source.p[j+2]/255
   r+=rr*alpha;g+=gg*alpha;b+=bb*alpha;a+=alpha;n++
   const l=.2126*rr+.7152*gg+.0722*bb;if(l<.12)darkN++;if(l<minL){minL=l;minIndex=j}
  }
  const i=(y*w+x)*4
  if(!n){out[i+3]=0;continue}
  let rr=r/a,gg=g/a,bb=b/a
  // Keep a compact dark outline visible if at least two source samples agree
  // and the cell contains a strong luminance edge.
  if(n>=2&&darkN>=Math.min(3,Math.ceil(n*.15))&&minIndex>=0&&minL<.24){const ml=.2126*(source.p[minIndex]/255)+.7152*(source.p[minIndex+1]/255)+.0722*(source.p[minIndex+2]/255);if(ml<.12){rr=.72*rr+.28*source.p[minIndex]/255;gg=.72*gg+.28*source.p[minIndex+1]/255;bb=.72*bb+.28*source.p[minIndex+2]/255}}
  out[i]=Math.round(rr*255);out[i+1]=Math.round(gg*255);out[i+2]=Math.round(bb*255);out[i+3]=Math.round(255*Math.min(1,a/n))
 }
 return {w,h,p:out}
}
export function scaleMask(mask,w,h){
 if(!mask)return new Uint8Array(w*h)
 if(mask.w===w&&mask.h===h)return mask.bits.slice()
 return Uint8Array.from({length:w*h},(_,i)=>mask.bits[
 Math.floor((Math.floor(i/w)+.5)*mask.h/h)*mask.w+Math.floor((i%w+.5)*mask.w/w)])
}
export function readPixels(img){
 const w=img.width,h=img.height
 return {w,h,p:img.getContext('2d').getImageData(0,0,w,h).data}
}
export function maskedSample(img,span,mask,source){
 const src=sample(img,span),{w,h,p}=src
 const overrides=scaleMask(mask,w,h)
 let partial=false
 for(let j=3;j<p.length;j+=4)if(p[j]<255){partial=true;break}
 if(!mask?.edge&&!partial)return {...src,coverage:new Float32Array(w*h).fill(1),bits:overrides.map(v=>v===1?1:0)}
 const projected=projectCutout(source||readPixels(img),mask?.edge,w,h)
 const {coverage,bits}=projected
 // A low-coverage hairline can fall below the area cutoff along its
 // entire length. Recover only narrow ridges supported along the tangent.
 for(let i=0;i<w*h;i++)if(overrides[i]){
  bits[i]=overrides[i]===1?1:0
  coverage[i]=1-bits[i]
  // Explicitly restored translucent pixels take priority over the
  // regular opacity threshold. Never invent colour in empty pixels.
  if(overrides[i]===2&&p[i*4+3]>0)p[i*4+3]=255
 }
 for(let i=0;i<w*h;i++){
  if(overrides[i])continue
  if(bits[i]&&thinRidge(coverage,i,w,h))bits[i]=0
  if(!bits[i])p.set(projected.p.subarray(i*4,i*4+4),i*4)
 }
 return {...src,bits,coverage}
}
function thinRidge(a,i,w,h){
 const x=i%w,y=(i-x)/w,v=a[i]
 if(v<.085)return false
 const at=(x,y)=>x<0||y<0||x>=w||y>=h?0:a[y*w+x]
 for(const [u,t] of [[1,0],[0,1],[1,1],[1,-1]]){
  const ridge=(x,y)=>{
   const m=at(x,y),l=at(x+t,y-u),r=at(x-t,y+u)
   return m>=.085&&m>l&&m>=r&&m>(l+r)*.76
  }
  if(!ridge(x,y))continue
  const prev=ridge(x-u,y-t),next=ridge(x+u,y+t)
  if(prev&&next||prev&&ridge(x-2*u,y-2*t)||next&&ridge(x+2*u,y+2*t))return true
 }
 return false
}
// Rasterise added artwork separately. A covered cell takes the artwork dye,
// without averaging the base image into a fine letter or an opaque sticker.
// Compare the stroke with the two cells across it. This retains thin
// horizontal serifs without filling in the counters of small bold letters.
export function coverageAt(alpha,i,w,h){
 const value=alpha[i]
 if(value>=122)return true
 if(value<42)return false
 const x=i%w,y=Math.floor(i/w)
 for(const [along,across] of [[1,w],[w,1]]){
  if(along===1?(x===0||x===w-1):(y===0||y===h-1))continue
  const before=(across===1?x:y)>0?alpha[i-across]:0
  const after=(across===1?x<w-1:y<h-1)?alpha[i+across]:0
  if(value<=before||value<after)continue
  if(Math.min(alpha[i-along],alpha[i+along])>=34&&value>(before+after)*.6)return true
 }
 return false
}
export function overlayCells(decoration,w,h,locked,paint){
 if(!decoration)return
 const k=6,stride=w*k,ctx=canvas(stride,h*k).getContext('2d')
 ctx.imageSmoothingQuality='high';ctx.drawImage(decoration,0,0,stride,h*k)
 const p=ctx.getImageData(0,0,stride,h*k).data
 const alpha=new Uint8Array(w*h),rgb=new Uint8ClampedArray(w*h*3)
 for(let i=0;i<w*h;i++){
  if(locked[i]===1)continue
  let r=0,g=0,b=0,a=0
  const start=(Math.floor(i/w)*stride+i%w)*k*4
  for(let y=0;y<k;y++)for(let j=start+y*stride*4,end=j+k*4;j<end;j+=4){
   const density=p[j+3]
   a+=density;r+=density*p[j];g+=density*p[j+1];b+=density*p[j+2]
  }
  if(!a)continue
  alpha[i]=Math.round(a/(k*k));rgb[3*i]=r/a;rgb[3*i+1]=g/a;rgb[3*i+2]=b/a
 }
 for(let i=0;i<w*h;i++)if(coverageAt(alpha,i,w,h)){
  locked[i]=2
  paint(i,rgb.subarray(3*i,3*i+3))
 }
}
export function quantize(img,span,limit,pal,mask,noise=0,smooth=0,decoration,protection){
 const source=readPixels(img)
 const {w,h,p,bits:hidden,coverage}=maskedSample(img,span,mask,source)
 const locked=scaleMask(mask,w,h)
 const keys=Object.keys(P).filter(k=>k!==CLEAR&&(pal==='all'||(pal==='soft'?labs[k][0]>.74||['H7','M12','H5'].includes(k):/^H[1-7]$/.test(k))))
 // One source, one palette. Denoising reuses the fitted dyes.
 const metric=dye
 const {points,ink}=trace(source,w,h,p,hidden,mask,locked,lab)
 const weight=new Uint8Array(w*h).fill(1)
 overlayCells(decoration,w,h,locked,(i,color)=>{
  points[i]=lab(color);ink[i]=1;weight[i]=3
 })
 // A protected bead keeps its original dye without changing palette weights.
 if(protection)scaleMask(protection,w,h).forEach((v,i)=>{
  if(v&&points[i]&&!locked[i])locked[i]=2
 })
 const removed=prune(points,w,h,locked)
 const nearest=points.map(p=>p?closest(p,keys,metric):'')
 const details=features(nearest,w,h,points,ink)
 const raw=fitDyes(points,nearest,keys,limit,labs,metric,details,ink,weight)
 // Never feed contour edits back into the denoiser or the palette fit.
 const regions=noise?sparseRegions(raw,w,h,ink,noise,locked,details):null
 const fixed=regions?.stable||details
 const tones=noise?steadyTones(points,w,h,noise,ink,locked,fixed):points
 const fitted=[...new Set(raw.filter(Boolean))]
 const stable=noise?tones.map((p,i)=>p&&p!==points[i]?closest(p,fitted,metric):raw[i]):raw
 const voted=noise?resolveTies(stable,w,h,tones,labs,metric,noise,locked,fixed):raw
 const base=noise?consolidate(voted,w,h,tones,ink,noise,locked,labs,metric,fixed):raw
 const cleaned=cleanup(base,w,h,smooth,locked,fixed,{coverage,points,labs,metric})
 const {data,merged}=regions?mergeScattered(cleaned,raw,w,h,points,ink,noise,locked,labs,metric,regions)
  :{data:cleaned,merged:0}
 return {data,w,h,locked,removed,merged}
}
// Center rows without inserting white or transparent physical beads.
// Odd spare cells go on the right or bottom, consistently with the brush.
export function squareGrid(grid,side=Math.max(grid.w,grid.h)){
 const {w,h,data,locked}=grid
 const x=Math.floor((side-w)/2),y=Math.floor((side-h)/2)
 const cells=Array(side*side).fill(''),pins=locked&&new Uint8Array(side*side)
 for(let row=0;row<h;row++){
  const start=(y+row)*side+x
  for(let col=0;col<w;col++){
   cells[start+col]=data[row*w+col]
   if(pins)pins[start+col]=locked[row*w+col]
  }
 }
 const result={...grid,w:side,h:side,data:cells}
 if(pins)result.locked=pins
 return result
}
export function finishGrid(raw,border='none',side=Math.max(raw.w,raw.h)+rimWidth(border)){
 const {data,w,h,locked,removed}=squareGrid(raw,side)
 return {...assemble(data,w,h,locked,border,removed),merged:raw.merged||0}
}
export function convert(img,side,limit,pal,mask,noise=0,smooth=0,border='none',decoration,protection,painting=false){
 const raw=quantize(img,innerSide(side,border),limit,pal,mask,noise,smooth,decoration,protection)
 return finishGrid(raw,painting?'none':border,side)
}
