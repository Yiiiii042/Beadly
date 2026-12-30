import {physical} from './physical.js'
import {smooth,imprint,twinkle} from './texture.js'
export {swatch} from './texture.js'
import * as T from './three.module.min.js'
import {plastic,CLEAR} from './palette.js'
import {canvas} from './art.js'
import {rgb} from './convert.js'

// One perspective lens for WebGL, software projection and export. Shift the
// principal point instead of tilting the camera when the user pans.
const camera=new T.PerspectiveCamera(35,1,.05,2500)
export function lens(W,H,S,cx,cy,D){
 camera.position.z=D;camera.near=D*.1
 camera.fov=T.MathUtils.radToDeg(2*Math.atan(H/(2*S*D)))
 camera.setViewOffset(W,H,W/2-cx,H/2-cy,W,H)
 camera.updateMatrixWorld()
 return camera
}
// Separate profiles keep the unpressed end round even when the other end is sealed.
function geometry(t,n,side='both'){
 const geo=new T.BufferGeometry(),verts=[],norms=[],ao=[],idx=[]
 const profile=[]
 for(const sign of [1,-1]){
 const f=(side==='both'||(sign===1?side==='front':side==='back'))?t:0
 const fusion=Math.min(f,1),spill=smooth(1.10,1.20,f)
 const medium=smooth(.07,.86,fusion),full=smooth(.52,1,fusion),join=smooth(0,.24,fusion)
 const z=.45-.155*fusion-.05*spill,r=.484+.016*join
 const hole=.246*(1-.6*fusion-.4*fusion*fusion)
 const b=.078-.049*medium-.029*full,d=Math.min(hole*.6,.053*(1-.8*full))
 const blend=.085*join+.71*medium+.205*full
 const end=[
 [hole,sign*(z-d),-1,0,.53],
 [hole+d*.21,sign*(z-d*.3),-.66,sign*.75,.85],
 [hole+d,sign*z,0,sign,.98],
 [r-b,sign*z,0,sign,1],
 [r-.3*b,sign*(z-.3*b),.707,sign*.707,.97],
 [r,sign*(z-b),1,0,.9]
 ].map(row=>[...row,blend,full])
 if(sign>0)profile.push(...end,[.484+.016*join,0,1,0,.72,blend*.55,0])
 else profile.push(...end.reverse(),[.177,0,-1,0,.23,0,0])
 }
 for(let j=0;j<profile.length;j++){
 const [radius,height,radial,vertical,shade,blend,full]=profile[j]
 for(let i=0;i<n;i++){
 const a=i*2*Math.PI/n,c=Math.cos(a),v=Math.sin(a)
 const corner=1/Math.max(Math.abs(c),Math.abs(v)),q=radius>.32?blend:0
 const r=radius*(1+q*(corner-1))
 // At full pressure the outer vertices land on shared half-cell coordinates.
 const edge=x=>q>=.999999&&Math.abs(x)>.499999?Math.sign(x)*.5:x
 verts.push(edge(c*r),edge(v*r),height)
 const normal=new T.Vector3(c,v,0).lerp(new T.Vector3(c**31,v**31,0).normalize(),q).normalize()
 norms.push(normal.x*radial,normal.y*radial,vertical)
 ao.push(shade+(1-shade)*full*.93)
 const i0=j*n+i,i1=j*n+(i+1)%n,i2=(i0+n)%(n*profile.length),i3=(i1+n)%(n*profile.length)
 idx.push(i0,i2,i1,i1,i2,i3)
 }
 }
 geo.setIndex(idx);geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('normal',new T.Float32BufferAttribute(norms,3));geo.setAttribute('ambient',new T.Float32BufferAttribute(ao,1))
 return geo
}
function surface(geo,rotation,size,t,rough=.72,lightGain=1,rx=0,ry=0,depthInv=0,tint=[1,1,1]){
 const {position,normal,ambient}=geo.attributes,V=[],indices=geo.index.array

 let dim=Math.ceil(size*(depthInv?1.24:.92))*2,len=dim*dim
 for(let i=0;i<position.count;i++){
 const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(rotation)
 const a=new T.Vector3().fromBufferAttribute(normal,i).transformDirection(rotation)
 // Project local vertices around the ray through the bead centre.
 const f=size/(1-p.z*depthInv)
 V.push([dim/2+(p.x+rx*p.z)*f,dim/2-(p.y+ry*p.z)*f,p.z,a.x,a.y,a.z,ambient.getX(i)])
 }
 const depth=new Float32Array(len).fill(-Infinity),light=new Float32Array(len),gloss=new Float32Array(len)
 const N=new T.Vector3()
 for(let k=0;k<indices.length;k+=3){
 const a=V[indices[k]],b=V[indices[k+1]],c=V[indices[k+2]],u=b[0]-a[0],v=b[1]-a[1],m=c[0]-a[0],n=c[1]-a[1],det=u*n-m*v
 if(Math.abs(det)<1e-8)continue
 const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(dim,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(dim,Math.ceil(Math.max(a[1],b[1],c[1])))
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
 let e=x+.5-a[0],f=y+.5-a[1],B=(e*n-f*m)/det,C=(f*u-e*v)/det,A=1-B-C
 if(A<-.00001||B<-.00001||C<-.00001)continue
 let i=y*dim+x,z=A*a[2]+B*b[2]+C*c[2];if(z<depth[i])continue
 depth[i]=z
 N.set(A*a[3]+B*b[3]+C*c[3],A*a[4]+B*b[4]+C*c[4],A*a[5]+B*b[5]+C*c[5]).normalize()
 // N is in camera coordinates. The light comes straight from +Z.
 const ao=A*a[6]+B*b[6]+C*c[6],facing=Math.max(0,N.z)
 let diff=(.724+.343*facing)*ao**.81
 let sp=(.015*facing**12+.009*(1-Math.abs(N.z))**3+.024)*ao
 if(t){sp*=1-t*(.54+.4*rough);diff-=.011*t}
 light[i]=diff*lightGain;gloss[i]=sp*lightGain
 }
 }
 // Compress highlights smoothly without clipping texture on pale dyes.
 const tone=x=>x<224?x:224+31*(x-224)/(x-193)
 return function stamp(code){
 const c=canvas(dim,dim),ctx=c.getContext('2d'),img=ctx.createImageData(dim,dim),out=img.data,color=rgb(plastic(code)).map((v,c)=>v*tint[c])
 for(let i=0;i<len;i++)if(depth[i]>-Infinity){
 const a=light[i],spec=gloss[i]*(code==='H7'?1.6:1),j=4*i
 out[j]=tone(color[0]*a+spec*253);out[j+1]=tone(color[1]*a+spec*251);out[j+2]=tone(color[2]*(a+.006)+spec*260+2);out[j+3]=255
 }
 ctx.putImageData(img,0,0)
 return c
 }
}
export const home=()=>({x:0,y:0,z:0})
let beadSize,beadMap,beadStamp
export function topBead(k,s){
 const size=Math.min(150,Math.max(36,Math.round(s*3)))
 if(size!==beadSize){
 beadMap=new Map();beadSize=size
 const geo=geometry(0,48)
 beadStamp=surface(geo,new T.Matrix4(),size,0)
 geo.dispose()
 }
 if(!beadMap.has(k))beadMap.set(k,beadStamp(k))
 return beadMap.get(k)
}
let last='',buckets=new Map()
export function render(canvasEl,shadow,g,{rot,zoom,t,faces,mat='smooth',focus='',dx=0,dy=0,bare=false,side='front',rough=.72,strength=.65,light=.9,fast=false,boardPitch=0,environment,sparkles}){
 const W=canvasEl.width,H=canvasEl.height,ctx=canvasEl.getContext('2d'),dpr=bare?1:W/canvasEl.clientWidth
 ctx.clearRect(0,0,W,H)
 const sc=shadow?.getContext('2d');sc?.clearRect(0,0,W,H)
 const R=new T.Matrix4().makeRotationFromEuler(new T.Euler(rot.x,rot.y,rot.z,'YXZ'))
 const front=R.elements[10]>=0
 const pressed=side==='both'||(front?side==='front':side==='back')
 light=Math.min(.9,light)
 if(!faces)faces={front:{mat,rough,strength},back:{mat,rough,strength}}
 ;({mat,rough,strength}=front?faces.front:faces.back)
 const cells=[],p=new T.Vector3()
 let maxX=0,maxY=0
 const D=boardPitch?1500:Math.max(4.5,Math.max(g.w,g.h)*1.58)
 for(let i=0;i<g.data.length;i++){
 if(!g.data[i])continue
 p.set(i%g.w-(g.w-1)/2,(g.h-1)/2-Math.floor(i/g.w),0).applyMatrix4(R)
 const ratio=D/(D-p.z)
 cells.push([p.x,-p.y,p.z,g.data[i],ratio])
 maxX=Math.max(maxX,(Math.abs(p.x)+.77)*ratio-.75)
 maxY=Math.max(maxY,(Math.abs(p.y)+.77)*ratio-.75)
 }
 const distance2=([x,y,z])=>x*x+y*y+(D-z)*(D-z)
 cells.sort((a,b)=>distance2(b)-distance2(a))
 const small=W/dpr<560,top=bare?0:(small?82:106)*dpr,bottom=bare?0:(H/dpr<570?60:103)*dpr
 const S=boardPitch?boardPitch:bare?Math.min(W/Math.max(g.w+.5,maxX*2+1.75),H/Math.max(g.h+.5,maxY*2+1.75)):Math.min(W*(small?.9:.823)/(g.w+2),Math.max(30,H-top-bottom)*.91/(g.h*.94+2),W*.93/(2*maxX+1.5),Math.max(30,H-top-bottom)*.975/(2*maxY+1.5))*zoom
 const cx=W/2+dx*dpr,cy=(H+top-bottom)*.5+dy*dpr
 const view=lens(W,H,S,cx,cy,D)
 const gpu=!focus&&physical(ctx,g,geometry,R,S,view,t,side,faces,light,environment)
 if(!bare)canvasEl.dataset.engine=gpu?'WebGL 2 · MeshStandardMaterial':'CPU · Three.js'
 function silhouette(){
 if(sparkles)twinkle(sparkles,fast||focus||!pressed?0:t,mat,strength,rough,g,R,S,cx,cy,D,dpr,light)
 if(!sc)return
 sc.save()
 sc.drawImage(canvasEl,0,0)
 sc.globalCompositeOperation='source-in';sc.fillStyle='#291751';sc.fillRect(0,0,W,H);sc.restore()
 }
 if(gpu){
 silhouette()
 return
 }
 const res=Math.round(Math.max(22,Math.min(fast?58:174,S*(fast?1.08:1.35))))
 const hash=[rot.x,rot.y,rot.z,res,t,side,rough,D,light,fast,environment?.key].join(',')
 if(hash!==last){buckets.clear();last=hash}
 ctx.imageSmoothingQuality='medium'
 let bounds=[W,H,0,0],geo
 // Approximate adjacent view rays with a shared mesh raster at small scales.
 // Each bead centre and projected size still have continuous perspective.
 const steps=fast?5:res<42?6:res<80?10:16
 const maxBuckets=Math.min(128,Math.floor(1550000/(res*res)))
 const maxDyes=res>100?2:res>60?5:16
 for(let [x,y,z,k,ratio] of cells){
 const unit=S*ratio,X=cx+x*unit,Y=cy+y*unit
 if(X< -unit*1.5||Y< -unit*1.5||X>W+unit*1.5||Y>H+unit*1.5)continue
 bounds[0]=Math.min(bounds[0],X);bounds[1]=Math.min(bounds[1],Y);bounds[2]=Math.max(bounds[2],X);bounds[3]=Math.max(bounds[3],Y)
 const rx=Math.round(x/(D-z)*steps)/steps,ry=Math.round(-y/(D-z)*steps)/steps
 const inv=fast?1/D:Math.round(100/(D-z))/100,key=rx+','+ry+','+inv
 let bucket=buckets.get(key)
 if(!bucket){
  geo??=geometry(t,res>100?48:res>50?32:16,side)
  bucket={make:surface(geo,R,res,pressed?t:0,pressed?rough:.72,light,rx,ry,inv,environment?.tint),images:new Map()}
  if(buckets.size>=maxBuckets)buckets.delete(buckets.keys().next().value)
  buckets.set(key,bucket)
 }
 if(!bucket.images.has(k)){
  if(bucket.images.size>=maxDyes)bucket.images.delete(bucket.images.keys().next().value)
  bucket.images.set(k,bucket.make(k))
 }
 const img=bucket.images.get(k),d=img.width*unit/res
 ctx.globalAlpha=focus&&focus!==k?.14:k===CLEAR?.54:1
 ctx.drawImage(img,X-d/2,Y-d/2,d,d)

 }
 geo?.dispose()
 ctx.globalAlpha=1
 if(t&&pressed&&bounds[0]<=bounds[2])imprint(ctx,R,S,cx,cy,g,t,side,mat,strength,rough,bounds,focus,D,light,environment?.tint)
 silhouette()
}
