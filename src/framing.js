// Integer edge coordinates keep quarter turns lossless. History stores only
// a source-to-frame transform, never a stack of full-resolution bitmaps.
export const identity=(w,h)=>({w,h,a:1,b:0,c:0,d:1,e:0,f:0})
export function operation(kind,w,h,box){
 const m=identity(w,h)
 if(kind==='crop')return {...m,w:box.w,h:box.h,e:-box.x,f:-box.y}
 if(kind==='flipX')return {...m,a:-1,e:w}
 if(kind==='flipY')return {...m,d:-1,f:h}
 if(kind==='right')return {w:h,h:w,a:0,b:1,c:-1,d:0,e:h,f:0}
 if(kind==='left')return {w:h,h:w,a:0,b:-1,c:1,d:0,e:0,f:w}
 throw Error('Unknown frame operation')
}
export function chain(m,t){
 const {a,b,c,d,e,f}=m
 return {...t,a:t.a*a+t.c*b,b:t.b*a+t.d*b,c:t.a*c+t.c*d,d:t.b*c+t.d*d,
  e:t.a*e+t.c*f+t.e,f:t.b*e+t.d*f+t.f}
}
export function inverse(m,w,h){
 return {w,h,a:m.a,b:m.c,c:m.b,d:m.d,e:-m.a*m.e-m.b*m.f,f:-m.c*m.e-m.d*m.f}
}
export function transformLayers(layers,w,h,t){
 const mirror=t.a*t.d-t.b*t.c<0
 return layers.map(l=>{
  const x=l.x*w,y=l.y*h,angle=Math.atan2(t.b,t.a)*180/Math.PI+(mirror?180-l.angle:l.angle)
  return {...l,x:(t.a*x+t.c*y+t.e)/t.w,y:(t.b*x+t.d*y+t.f)/t.h,
   size:l.size*Math.min(w,h)/Math.min(t.w,t.h),angle:((angle+540)%360)-180,mirror:!!l.mirror!==mirror}
 })
}
// Project both the low-resolution brush and the source-resolution edge mask.
export function remap(src,w,h,t,full=false){
 if(!src)return null
 const W=full?t.w:Math.max(1,Math.round(t.w*(t.a?src.w/w:src.h/h)))
 const H=full?t.h:Math.max(1,Math.round(t.h*(t.d?src.h/h:src.w/w)))
 const bits=new Uint8Array(W*H)
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=(i+.5)*t.w/W-t.e,y=(j+.5)*t.h/H-t.f
  const a=Math.floor((x*t.a+y*t.b)*src.w/w),b=Math.floor((x*t.c+y*t.d)*src.h/h)
  if(a>=0&&b>=0&&a<src.w&&b<src.h)bits[j*W+i]=src.bits[b*src.w+a]
 }
 const out={...src,w:W,h:H,bits}
 if(src.edge)out.edge=remap(src.edge,w,h,t,true)
 return out
}
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
export function fitBox(W,H,r){
 const w=r?Math.min(W,H*r):W,h=r?w/r:H
 return {x:(W-w)/2,y:(H-h)/2,w,h}
}
export function integerBox(b,W,H){
 const x=clamp(Math.round(b.x),0,W-1),y=clamp(Math.round(b.y),0,H-1)
 return {x,y,w:clamp(Math.round(b.x+b.w)-x,1,W-x),h:clamp(Math.round(b.y+b.h)-y,1,H-y)}
}
function edges(b){return [[b.x,b.y],[b.x+b.w,b.y],[b.x,b.y+b.h],[b.x+b.w,b.y+b.h]]}
export function hitBox(b,x,y,tol){
 const dist=edges(b).map(([a,c])=>Math.hypot(a-x,c-y)),d=Math.min(...dist)
 if(d<tol)return dist.indexOf(d)
 return x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h?'move':'new'
}
export function moveBox(d,x,y,W,H,r){
 const b=d.box
 if(d.handle==='move')return {...b,x:clamp(b.x+x-d.x,0,W-b.w),y:clamp(b.y+y-d.y,0,H-b.h)}
 const [a,c]=d.handle==='new'?[d.x,d.y]:edges(b)[3-d.handle]
 const sx=x<a?-1:1,sy=y<c?-1:1
 const maxW=sx<0?a:W-a,maxH=sy<0?c:H-c
 let w=Math.min(maxW,Math.abs(x-a)),h=Math.min(maxH,Math.abs(y-c))
 if(r){w=Math.min(maxW,maxH*r,Math.max(w,h*r));h=w/r}
 return w<1||h<1?b:{x:sx<0?a-w:a,y:sy<0?c-h:c,w,h}
}
export function paintBox(ctx,b,W,H,k){
 const {width,height}=ctx.canvas
 const x=b.x*width/W,y=b.y*height/H,w=b.w*width/W,h=b.h*height/H
 ctx.save();ctx.fillStyle='rgba(24,16,40,.62)'
 ctx.beginPath();ctx.rect(0,0,width,height);ctx.rect(x,y,w,h);ctx.fill('evenodd')
 ctx.strokeStyle='#ffffffad';ctx.lineWidth=k;ctx.beginPath()
 for(const n of [1,2]){
  ctx.moveTo(x+w*n/3,y);ctx.lineTo(x+w*n/3,y+h)
  ctx.moveTo(x,y+h*n/3);ctx.lineTo(x+w,y+h*n/3)
 }
 ctx.stroke();ctx.strokeStyle='white';ctx.lineWidth=2*k;ctx.strokeRect(x,y,w,h)
 ctx.fillStyle='white';ctx.strokeStyle='#7747aa'
 for(const [a,c] of edges({x,y,w,h})){
  ctx.beginPath();ctx.arc(a,c,6*k,0,Math.PI*2);ctx.fill();ctx.stroke()
 }
 ctx.restore()
}

// Reflect the full bead grid, including empty margins. Keep the old array
// intact for undo and use the same permutation for the optional template.
export function mirrorCells({w,h,data},axis){
 const out=Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const src=axis==='x'?y*w+(w-1-x):(h-1-y)*w+x
  out[y*w+x]=data[src]
 }
 return out
}
