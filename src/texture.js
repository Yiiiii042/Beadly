import {plastic,CLEAR} from './palette.js'
import {canvas} from './art.js'
export const clamp=x=>Math.max(0,Math.min(1,x))
export function smooth(lo,hi,x){const k=clamp((x-lo)/(hi-lo));return k*k*(3-2*k)}
const maps=new Map(),N=384
function rand(x,y){
 let h=Math.imul(x,1597334677)^Math.imul(y,3812015801)
 h=Math.imul(h^(h>>>16),2246822519);h=Math.imul(h^(h>>>13),3266489917)
 return ((h^(h>>>16))>>>0)/4294967296
}
function noise(x,y,period){
 const i=Math.floor(x),j=Math.floor(y),X=i%period,Y=j%period,U=(X+1)%period,V=(Y+1)%period
 const a=smooth(0,1,x-i),b=smooth(0,1,y-j)
 return (1-b)*((1-a)*rand(X,Y)+a*rand(U,Y))+b*((1-a)*rand(X,V)+a*rand(U,V))
}
// Periodic height fields in object coordinates, plus directional flakes.
function field(mat){
 if(maps.has(mat))return maps.get(mat)
 const h=new Float32Array(N*N),map=new Float32Array(N*N*4)
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
 const x=i/N,y=j/N,k=j*N+i
 const n=f=>noise(x*f,y*f,f)
 let z=0
 switch(mat){
 case 'mirror':z=0;break
 case 'smooth':z=.68*n(10)+.4*n(31)+.092*n(102)+.038*rand(i,j);break
 case 'towel':{
 let u=n(30),v=n(24),pile=noise(58*x+u*2,58*y+v*2,58)
 z=1.85*pile+.82*u+.4*n(116)+.27*rand(i,j);break
 }
 case 'scrub':{
 let a=(i%6-3)/3,b=(j%6-3)/3
 z=.8*Math.exp(-2.1*(a*a+b*b))+.45*n(180)+.16*rand(i,j);break
 }
 case 'waffle':{
 const U=Math.abs(Math.sin(24*Math.PI*x)),V=Math.abs(Math.sin(24*Math.PI*y))
 z=2.6*(1-smooth(.03,.68,Math.min(U,V)))+.42*(1-U*V)+.11*rand(i,j);break
 }
 case 'paper':{
 // The gradient breaks along cell boundaries create continuous paper ridges.
 let d1=10,d2=10
 for(let a=Math.floor(x*9)-1;a<=Math.floor(x*9)+1;a++)
 for(let b=Math.floor(y*9)-1;b<=Math.floor(y*9)+1;b++){
 const A=(a+9)%9,B=(b+9)%9,u=x*9-a-rand(A,B),v=y*9-b-rand(B,A+7)
 const d=u*u+v*v;if(d<d1){d2=d1;d1=d}else if(d<d2)d2=d
 }
 const X=(x*.8+y*.6+1),Y=(y*.8-x*.6+1)
 z=1.3*Math.exp(-13*(d2-d1))+3.6*Math.sqrt(d1)+1.35*noise(X*20,Y*20,20)+.68*noise(X*40,Y*40,40)+.24*noise(X*80,Y*80,80);break
 }
 case 'fine':case 'coarse':{
 // The two films have identical base material. The flake diameter is
 // measured in bead space, independent of strength, zoom and rotation.
 // Both pitches divide the 384 px tile. Fine keeps the original coarse pattern.
 const pitch=mat==='coarse'?24:16
 const a=Math.floor(i/pitch),b=Math.floor(j/pitch)
 const cx=(a+.5+.36*(rand(a+31,b)-.5))*pitch,cy=(b+.5+.36*(rand(a,b+71)-.5))*pitch
 const dx=i+.5-cx,dy=j+.5-cy,angle=rand(a+93,b+49)*6.283
 const r=pitch*(.19+.115*rand(a+19,b+29))
 const dist=Math.hypot(dx,dy)*(1+.066*Math.cos(6*(Math.atan2(dy,dx)+angle)))
 const flake=rand(a+7,b+9)>.32&&dist<=r
 map[4*k+3]=flake?.16+.83*rand(b+11,a+91):0
 z=.068*n(110)+(flake?.106+.13*(dx*Math.cos(angle)+dy*Math.sin(angle))/r:0)
 break
 }
 }
 h[k]=z
 }
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
 const k=y*N+x
 map[4*k]=h[y*N+(x+1)%N]-h[y*N+(x+N-1)%N]
 map[4*k+1]=h[((y+1)%N)*N+x]-h[((y+N-1)%N)*N+x]
 map[4*k+2]=h[k]
 }
 maps.set(mat,map);return map
}
export const reliefScale=mat=>({waffle:1.15,towel:1.08,scrub:.88,paper:1.38})[mat]||0
// Centre the height term independently of the texture's physical amplitude.
function height(kind,z){
 switch(kind){
 case 'waffle':return clamp(z/3)
 case 'towel':return clamp((z-.65)/1.85)
 case 'scrub':return clamp(z/1.12)
 case 'paper':return clamp((z-1.2)/3)
 default:return .5
 }
}
export function swatch(mat){
 const c=canvas(76,76),ctx=c.getContext('2d'),img=ctx.createImageData(76,76),m=field(mat)
 for(let y=0;y<76;y++)for(let x=0;x<76;x++){
 const i=(y*76+x)*4,j=(y*N+x)*4
 let val=1-.002*(x+y)+(.26+.13*reliefScale(mat))*(m[j]+m[j+1])+.38*Math.exp(-((x-26)**2+(y-21)**2)/165)
 if(mat==='mirror')val+=.25*Math.exp(-((x-22)**2+(y-27)**2)/450)-.05
 if(m[j+3]>0)val+=.17+.8*m[j+3]
 img.data.set([172*val,151*val,239*val,255],i)
 }
 ctx.putImageData(img,0,0);return c.toDataURL()
}
// Evaluate a continuous normal map across neighboring beads. The inverse
// projection keeps the imprint fixed to the piece as the camera rotates.
export function imprint(ctx,R,S,cx,cy,g,t,side,mat,strength,rough,bounds,focus,D,lightGain,tint=[1,1,1]){
 const e=R.elements,det=e[0]*e[5]-e[1]*e[4],front=det>0
 if(!t||Math.abs(det)<.001||(front?side==='back':side==='front'))return
 const trans=smooth(.02,.35,t),full=smooth(.54,1,t),over=smooth(1.1,1.2,t)
 const [a,b,c,d]=bounds
 const pad=Math.ceil(S*(2.4+over*.35)),x0=Math.max(0,Math.floor(a-pad)),y0=Math.max(0,Math.floor(b-pad))
 const w=Math.min(ctx.canvas.width,Math.ceil(c+pad))-x0,h=Math.min(ctx.canvas.height,Math.ceil(d+pad))-y0
 if(w<1||h<1)return
 const img=ctx.getImageData(x0,y0,w,h),p=img.data
 let source
 if(over>0){
 const blur=canvas(w,h),bc=blur.getContext('2d')
 bc.filter='blur('+Math.min(32,S*.22*over)+'px)';bc.drawImage(ctx.canvas,-x0,-y0)
 source=bc.getImageData(0,0,w,h).data
 }
 const m=field(mat),flakes=mat==='fine'||mat==='coarse',scale=(flakes?1:.42+strength*.42)*N/6
 const z=(front?1:-1)*(.45-.155*Math.min(t,1)-.05*over)
 if(D*Math.abs(e[10])<=Math.abs(z))return
 // Intersect each perspective ray with the heated face in model space.
 const focal=S*D,plane=D*e[10]-z
 // Rotate the textured normal into view space, then light it from +Z.
 const lightZ=Math.abs(det)
 const amount=strength*trans*(flakes?1:clamp(Math.abs(det)*4))
 const emboss=reliefScale(mat)*amount,amplitude=amount*(emboss?1.95:1.34)
 const pitch=mat==='fine'?.34:mat==='coarse'?.52:.375
 const phase=(front?1:-1)*(e[8]*.79+e[9]*.57)
 const fresnel=(1-Math.abs(det))**3
 const sheen=trans*(1-rough)**2*(.014+.07*fresnel)
 const glimmer=mat==='mirror'?.055*(1-rough)*(.35+.65*lightZ**8):0
 const normalFactor=mat==='towel'?.39:mat==='paper'?.42:mat==='waffle'?.38:mat==='smooth'?.38:.52
 // Rasterize the fused plane in one pass, independent of per-instance antialiasing.
 const seal=t>=1&&!over,colors={}
 const flatLight=.724+.343*lightZ-.011
 if(seal)for(const code of new Set(g.data))if(code)colors[code]=[1,3,5].map((a,i)=>parseInt(plastic(code).slice(a,a+2),16)*tint[i])
 const tone=x=>x<224?x:224+31*(x-224)/(x-193)
 const bevel=x=>1-smooth(0,.16,x)
 for(let y=0;y<h;y++){
 const sy=(cy-y0-y-.5)/focal
 for(let x=0;x<w;x++){
 const sx=(x0+x+.5-cx)/focal
 const depth=plane/(e[10]-sx*e[8]-sy*e[9])
 if(!(depth>0&&depth<2*D))continue
 const u=depth*(sx*e[0]+sy*e[1]-e[2])+D*e[2]
 const v=depth*(sx*e[4]+sy*e[5]-e[6])+D*e[6]
 const i=(y*w+x)*4
 if(over){
 const X=x+S*over*(.128*Math.sin(v*2.3+u*.55)+.07*Math.cos(u*3.7+v*.45))
 const Y=y+S*over*(.11*Math.cos(u*2.1-v*.6)+.06*Math.sin(v*3.4+u))
 if(X<0||Y<0||X>=w||Y>=h){p[i+3]=0;continue}
 const j=(Math.floor(Y)*w+Math.floor(X))*4
 p[i]=source[j];p[i+1]=source[j+1];p[i+2]=source[j+2];p[i+3]=255*smooth(.26,.72,source[j+3]/255)
 }
 if(!seal&&!p[i+3])continue
 const fx=u+g.w*.5,fy=g.h*.5-v,col=Math.floor(fx),row=Math.floor(fy)
 if(col<0||row<0||col>=g.w||row>=g.h||!g.data[row*g.w+col])continue
 if(seal){
 const idx=row*g.w+col,code=g.data[idx],c=colors[code],a=fx-col,b=fy-row
 let shade=flatLight
 if(!col||!g.data[idx-1])shade-=.149*bevel(a)
 if(col===g.w-1||!g.data[idx+1])shade-=.149*bevel(1-a)
 if(!g.data[idx-g.w])shade-=.149*bevel(b)
 if(!g.data[idx+g.w])shade-=.149*bevel(1-b)
 shade*=lightGain
 p[i]=tone(c[0]*shade+6);p[i+1]=tone(c[1]*shade+6);p[i+2]=tone(c[2]*shade+7)
 p[i+3]=focus&&focus!==code?36:code===CLEAR?138:255
 }
 const radius=(fx-col-.5)**2+(fy-row-.5)**2
 if(t<1&&radius<.058*(1-.6*t-.4*t*t)**2)continue
 const U=(Math.floor((u+400)*scale)%N),V=(Math.floor((v+400)*scale)%N),j=(V*N+U)*4
 const dx=m[j]*amplitude,dy=m[j+1]*amplitude
 const nz=clamp((lightZ-e[2]*dx-e[6]*dy)/Math.sqrt(1+dx*dx+dy*dy))
 let spec=sheen+glimmer
 let diffuse=1+(nz-lightZ)*normalFactor-.022*full+.014*rough
 if(emboss){
 const norm=1/Math.hypot(1,m[j],m[j+1])
 const ridge=(-.56*m[j]+.83*m[j+1])*norm
 const shade=emboss*(.35*ridge+.17*(height(mat,m[j+2])-.5))
 diffuse+=shade;spec+=.11*Math.max(0,shade)
 }
 if(flakes&&m[j+3]>0){
 // Distribute neighbouring flake directions evenly, with a little random jitter.
 const cellX=Math.floor((u+400)/pitch),cellY=Math.floor((v+400)/pitch)
 const jitter=Math.sin(cellX*12.9898+cellY*78.233)*43758.5453
 const seed=cellX*.276393+cellY*.61803+(jitter-Math.floor(jitter))*.83+m[j+3]*.22
 const blink=.5+.5*Math.cos(6.283185*(seed+phase-.31*sx-.27*sy))
 const power=amount*(1-.45*rough)
 spec+=lightGain*power*(.23+1.3*blink**4+.92*(1-blink)**10)
 diffuse-=power*.24
 }
 diffuse=Math.min(emboss?1.29:1.13,Math.max(.48,diffuse))
 p[i]=p[i]*diffuse+spec*255;p[i+1]=p[i+1]*diffuse+spec*251;p[i+2]=p[i+2]*diffuse+spec*246
 }
 }
 ctx.putImageData(img,x0,y0)
}

// Keep the polymer substrate dielectric. Only flake inclusions sparkle.
export const finishes={
 smooth:['标准塑料',.72,0],mirror:['全熔亮面',.30,0],
 scrub:['澡巾磨砂',.75,0],towel:['毛巾烫',.85,0],
 waffle:['华夫格',.60,0],paper:['褶皱纸',.70,0],
 fine:['细闪烫',.66,0],coarse:['粗闪烫',.66,0]
}
export function normalPixels(kind){
 const m=field(kind),data=new Uint8Array(N*N*4)
 for(let i=0;i<data.length;i+=4){
 const x=-m[i],y=-m[i+1],k=127/Math.hypot(x,y,1)
 data[i]=128+k*x;data[i+1]=128+k*y;data[i+2]=128+k;data[i+3]=255*(reliefScale(kind)?height(kind,m[i+2]):m[i+3])
 }
 return {data,N}
}

// v2 pieces carried one finish. Expand it into two independent records.
export function restoreFinish(item={}){
 function face(src){
  const key=({fabric:'waffle',matte:'scrub',glitter:'fine'})[src.mat]||src.mat
  const mat=Object.hasOwn(finishes,key)?key:'smooth'
  return {mat,strength:clamp(src.strength??.65),rough:clamp(src.rough??finishes[mat][1])}
 }
 return {side:item.side||'both',light:Math.min(.9,Math.max(.75,item.light??.9)),faces:{
  front:face(item.faces?.front??item),back:face(item.faces?.back??item)
 }}
}

// Find real flake centres in the same repeating film used for shading.
// A separate transparent layer animates only those tiny light peaks.
let pulseFrame=0
export function twinkle(layer,t,mat,strength,rough,g,R,S,cx,cy,D,dpr,light){
 cancelAnimationFrame(pulseFrame)
 layer.hidden=true
 const e=R.elements,front=e[10]>0
 const pitch=mat==='fine'?22:mat==='coarse'?34:0
 const power=strength*smooth(0,.32,t)*(1-.45*rough)*light
 if(!pitch||power<.015||Math.abs(e[10])<.001||t>1.1)return
 const z=(front?1:-1)*(.45-.155*Math.min(t,1))
 if(D*Math.abs(e[10])<=Math.abs(z))return
 const width=layer.clientWidth||layer.parentElement.clientWidth
 const height=layer.clientHeight||layer.parentElement.clientHeight
 const W=width*dpr,H=height*dpr
 const limit=Math.ceil(width*height/2200)+48
 const spots=[],tile=N/pitch,cell=6/tile
 const hole=.246*(1-.6*t-.4*t*t)
 const active=[]
 g.data.forEach((code,i)=>{if(code&&code!==CLEAR)active.push(i)})
 const trials=Math.min(active.length*tile*tile,Math.max(900,limit*10))
 const seen=new Set()
 for(let k=0;k<trials&&spots.length<limit;k++){
  const index=active[Math.floor(rand(k,11)*active.length)]
  const X=index%g.w-g.w/2,Y=g.h/2-Math.floor(index/g.w)-1
  const I=Math.floor((X+400+rand(k,31))/cell),J=Math.floor((Y+400+rand(k,75))/cell)
  const a=I%tile,b=J%tile,id=I*8192+J
  if(seen.has(id)||rand(a+7,b+9)<=.32)continue
  seen.add(id)
  const u=(I+.5+.36*(rand(a+31,b)-.5))*cell-400
  const v=(J+.5+.36*(rand(a,b+71)-.5))*cell-400
  const ax=Math.abs(u-X-.5),ay=Math.abs(v-Y-.5)
  if(Math.max(ax,ay)>.48||Math.hypot(ax,ay)<hole+.03||Math.hypot(ax,ay)>.46+.21*Math.min(t,1))continue
  const f=S*D/(D-u*e[2]-v*e[6]-z*e[10])
  const x=cx+f*(u*e[0]+v*e[4]+z*e[8]),y=cy-f*(u*e[1]+v*e[5]+z*e[9])
  if(x<0||x>=W||y<0||y>=H)continue
  const r=Math.min(5*dpr,Math.max(.95*dpr,cell*f*.16))
  spots.push({x,y,r,offset:6.283*rand(I,J),speed:1.7+rand(J,I)*2.1})
 }
 if(!spots.length)return
 layer.hidden=false
 if(layer.width!==W||layer.height!==H){layer.width=W;layer.height=H}
 const ctx=layer.getContext('2d')
 let last=-Infinity
 function pulse(now){
  if(layer.hidden||!layer.isConnected||!layer.getClientRects().length)return
  pulseFrame=requestAnimationFrame(pulse)
  if(now-last<48)return
  last=now;ctx.clearRect(0,0,W,H)
  ctx.fillStyle='#fffdf5'
  for(const {x,y,r,offset,speed} of spots){
   const peak=(.5+.5*Math.sin(now*.001*speed+offset))**12
   if(peak<.05)continue
   ctx.globalAlpha=Math.min(.94,peak*power*1.9)
   ctx.beginPath();ctx.arc(x,y,r*(.36+.55*peak),0,Math.PI*2);ctx.fill()
   if(peak>.6){
    const l=r*peak*2.3
    ctx.globalAlpha*=.63
    ctx.fillRect(x-l,y-r*.14,2*l,r*.28);ctx.fillRect(x-r*.14,y-l,r*.28,2*l)
   }
  }
 }
 pulse(performance.now())
}
