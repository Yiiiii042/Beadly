import {overlayCells,maskedSample,readPixels,scaleMask} from './convert.js'
import {autoMask} from './edge.js'

function distance(p,i,j){
 const a=4*i,b=4*j
 return (p[a]-p[b])**2+(p[a+1]-p[b+1])**2+(p[a+2]-p[b+2])**2
}
// Match against a fixed reference, so a gradual change cannot flood into the subject.
export function connected({w,h,p},seeds,reference,tolerance,bits,value){
 const seen=new Uint8Array(w*h),stack=[]
 function add(i){
  if(seen[i])return
  seen[i]=1
  if(p[4*i+3]>=110&&distance(p,i,reference)<=tolerance*tolerance){bits[i]=value;stack.push(i)}
 }
 seeds.forEach(add)
 while(stack.length){
  const i=stack.pop()
  if(i%w)add(i-1)
  if(i%w<w-1)add(i+1)
  if(i>=w)add(i-w)
  if(i<w*(h-1))add(i+w)
 }
}
export function backgroundEditor(source,apply){
 const $=id=>document.getElementById(id),dialog=$('maskEditor'),pad=$('maskPad'),image=$('maskImage'),ctx=image.getContext('2d'),range=$('maskValue')
 let src,bits,originalBits,edge,initialEdits,op=1,tool='wand',radius=0,tolerance=60,undo=[],redo=[],drag,zoom
 const preview=$('brushPreview'),tag=$('brushTag')
 let pointer=null,previewTimer
 const valid=i=>src.p[i*4+3]>=110
 function trace(whiteOnly){
  const {img,width}=source(),edge=autoMask(readPixels(img),whiteOnly)
  const mask={edge,w:1,h:1,bits:new Uint8Array(1)}
  const s=maskedSample(img,width,mask)
  let kept=0,removed=0
  s.bits.forEach((v,i)=>{if(s.p[i*4+3]>=110)v?removed++:kept++})
  if(!kept||!removed){
   open();$('maskCount').textContent=!kept?'未识别到主体，请手动选取背景':whiteOnly?'未找到相连的白底，请手动选择':'未找到稳定的纯色底，请手动选择'
   return
  }
  apply(mask)
 }
 $('remove').onclick=()=>trace(false)
 $('whiteOnly').onclick=()=>trace(true)
 $('restoreMask').onclick=()=>apply(null)
 $('adjustMask').onclick=open
 function open(){
  const {img,width,mask,decoration}=source()
  src=maskedSample(img,width,mask);image.width=src.w;image.height=src.h
  edge=mask?.edge;initialEdits=scaleMask(mask,src.w,src.h)
  overlayCells(decoration,src.w,src.h,new Uint8Array(src.w*src.h),(i,color)=>{
   src.p.set([...color,255],4*i)
   if(initialEdits[i]!==1)src.bits[i]=0
  })
  originalBits=src.bits;bits=originalBits.slice();undo=[];redo=[];drag=null;zoom=1;op=1;tool='wand'
  hideBrush();dialog.showModal();controls();resize();paint()
 }
 function resize(){
  if(!dialog.open)return
  const s=Math.min((pad.clientWidth-16)/src.w,(pad.clientHeight-16)/src.h)*zoom
  image.style.width=src.w*s+'px';image.style.height=src.h*s+'px'
  if(pointer)showBrush(pointer)
  $('maskFit').textContent=zoom*100+'%';$('maskSmaller').disabled=zoom<=1;$('maskLarger').disabled=zoom>=8
 }
 new ResizeObserver(resize).observe(pad)
 function magnify(k){
  const x=(pad.scrollLeft+pad.clientWidth/2)/pad.scrollWidth,y=(pad.scrollTop+pad.clientHeight/2)/pad.scrollHeight
  zoom=k;resize();pad.scrollLeft=pad.scrollWidth*x-pad.clientWidth/2;pad.scrollTop=pad.scrollHeight*y-pad.clientHeight/2
 }
 $('maskFit').onclick=()=>magnify(1)
 $('maskLarger').onclick=()=>magnify(zoom*2)
 $('maskSmaller').onclick=()=>magnify(zoom/2)
 function paint(){
  const frame=ctx.createImageData(src.w,src.h),out=frame.data
  out.set(src.p);let removed=0,left=0
  for(let i=0;i<bits.length;i++){
   if(!valid(i)){out[i*4+3]=0;continue}
   if(bits[i]){out[i*4+3]=op?28:105;removed++}else left++
  }
  ctx.putImageData(frame,0,0)
  $('maskCount').textContent='剔除 '+removed+' 颗 · 保留 '+left+' 颗'
  $('maskApply').disabled=!left
  $('maskUndo').disabled=!undo.length;$('maskRedo').disabled=!redo.length
 }
 function controls(){
  for(const [attr,selected] of [['operation',op],['shape',tool]]){
   for(const b of dialog.querySelectorAll('[data-'+attr+']')){
    const active=b.dataset[attr]===String(selected)
    b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)
   }
  }
  $('maskRange').style.visibility=tool==='box'?'hidden':'visible'
  $('maskLabel').textContent=tool==='wand'?'颜色容差':'画笔直径'
  const brush=tool==='brush'
  range.disabled=tool==='box';range.min=brush?1:0;range.step=brush?2:1;range.max=brush?19:180
  range.value=brush?2*radius+1:tolerance
  const value=range.value+(brush?' 格':'')
  $('maskOutput').textContent=value
  range.setAttribute('aria-valuetext',value)
  range.style.setProperty('--v',100*(range.value-range.min)/(range.max-range.min)+'%')
  if(brush){
   preview.classList.toggle('restore',!op)
   tag.textContent=(op?'剔除':'恢复')+' · '+value
   showBrush(pointer)
  }else hideBrush()
 }
 range.oninput=()=>{if(tool==='wand')tolerance=+range.value;else radius=(range.value-1)/2;controls()}
 for(const b of dialog.querySelectorAll('[data-operation]'))b.onclick=()=>{op=+b.dataset.operation;controls();paint()}
 for(const b of dialog.querySelectorAll('[data-shape]'))b.onclick=()=>{tool=b.dataset.shape;controls()}
 function remember(before){
  if(bits.some((v,i)=>v!==before[i])){undo.push(before);if(undo.length>80)undo.shift();redo=[]}
  paint()
 }
 function history(from,to){if(from.length){to.push(bits);bits=from.pop();paint()}}
 $('maskUndo').onclick=()=>history(undo,redo)
 $('maskRedo').onclick=()=>history(redo,undo)
 dialog.onkeydown=e=>{
  if(tool==='brush'&&!drag&&!e.ctrlKey&&!e.metaKey&&['[',']'].includes(e.key)){
   e.preventDefault();radius=Math.max(0,Math.min(9,radius+(e.key==='['?-1:1)));controls();return
  }
  if(!(e.ctrlKey||e.metaKey)||!['z','y'].includes(e.key.toLowerCase()))return
  e.preventDefault();$(e.shiftKey||e.key.toLowerCase()==='y'?'maskRedo':'maskUndo').click()
 }
 function xy(e){
  const r=image.getBoundingClientRect()
  const cell=(f,n)=>Math.min(n-1,Math.max(0,Math.floor(f*n)))
  return [cell((e.clientX-r.left)/r.width,src.w),cell((e.clientY-r.top)/r.height,src.h)]
 }
 // The overlay and actual stroke use identical clipping and pixel coverage.
 function footprint(x,y,visit){
  for(let j=Math.max(0,y-radius);j<=Math.min(src.h-1,y+radius);j++)
  for(let i=Math.max(0,x-radius);i<=Math.min(src.w-1,x+radius);i++){
   if((i-x)**2+(j-y)**2<=(radius+.35)**2&&valid(j*src.w+i))visit(i,j)
  }
 }
 function dab(x,y){footprint(x,y,(i,j)=>{bits[j*src.w+i]=op})}
 function hideBrush(){
  pointer=null;clearTimeout(previewTimer);preview.hidden=true
 }
 function showBrush(point){
  if(tool!=='brush'||!dialog.open)return
  clearTimeout(previewTimer)
  pointer=point
  const view=pad.getBoundingClientRect(),r=image.getBoundingClientRect()
  const W=pad.clientWidth,H=pad.clientHeight,sx=r.width/src.w,sy=r.height/src.h
  const left=r.left-view.left,top=r.top-view.top
  // While adjusting the slider, sample the centre of the visible area.
  const [x,y]=xy(point||{clientX:view.left+W/2,clientY:view.top+H/2})
  if(!point)previewTimer=setTimeout(hideBrush,1250)
  const cells=new Set(),stride=src.w+2
  footprint(x,y,(i,j)=>cells.add(j*stride+i))
  let fill='',edgePath=''
  for(const k of cells){
   const i=k%stride,j=Math.floor(k/stride)
   fill+='M'+i+' '+j+'h1v1h-1Z'
   if(!cells.has(k-stride))edgePath+='M'+i+' '+j+'h1'
   if(!cells.has(k+stride))edgePath+='M'+i+' '+(j+1)+'h1'
   if(!cells.has(k-1))edgePath+='M'+i+' '+j+'v1'
   if(!cells.has(k+1))edgePath+='M'+(i+1)+' '+j+'v1'
  }
  $('brushGrid').setAttribute('transform','translate('+left+' '+top+') scale('+sx+' '+sy+')')
  $('brushFill').setAttribute('d',fill)
  $('brushHalo').setAttribute('d',edgePath)
  $('brushEdge').setAttribute('d',edgePath)
  preview.hidden=false
  const cx=left+(x+.5)*sx,cy=top+(y+.5)*sy
  const above=top+(y-radius)*sy-36,below=top+(y+radius+1)*sy+8
  const labelY=above>=4?above:below<=H-32?below:cy>H/2?4:H-32
  tag.style.left=Math.max(4,Math.min(W-tag.offsetWidth-4,cx-tag.offsetWidth/2))+'px'
  tag.style.top=labelY+'px'
 }
 function track(e){
  if(tool!=='brush'||(drag&&drag.id!==e.pointerId))return
  showBrush({clientX:e.clientX,clientY:e.clientY})
 }
 image.onpointerenter=track
 image.onpointerleave=()=>{if(!drag)hideBrush()}
 pad.onscroll=()=>{if(pointer)showBrush(pointer);else hideBrush()}
 dialog.onclose=hideBrush
 function mark(e){
  const [x,y]=xy(e),{a,b}=drag
  if(tool==='box'){
   bits.set(drag.before)
   for(let j=Math.min(b,y);j<=Math.max(b,y);j++)for(let i=Math.min(a,x);i<=Math.max(a,x);i++)if(valid(j*src.w+i))bits[j*src.w+i]=op
  }else{
   const n=Math.max(1,Math.abs(x-a),Math.abs(y-b))
   for(let i=0;i<=n;i++)dab(Math.round(a+(x-a)*i/n),Math.round(b+(y-b)*i/n))
   drag.a=x;drag.b=y
  }
  paint()
 }
 image.onpointerdown=e=>{
  if(e.button!==0||drag)return
  const [a,b]=xy(e),i=b*src.w+a,before=bits.slice()
  if(tool==='wand'){
   if(valid(i))connected(src,[i],i,tolerance,bits,op)
   remember(before);return
  }
  track(e);image.setPointerCapture(e.pointerId);drag={a,b,before,id:e.pointerId};mark(e)
 }
 image.onpointermove=e=>{track(e);if(drag?.id===e.pointerId)mark(e)}
 image.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  mark(e);remember(drag.before);drag=null
  if(e.pointerType==='touch'||!image.matches(':hover'))hideBrush()
  else track(e)
 }
 image.onpointercancel=()=>{hideBrush();if(drag){bits=drag.before;drag=null;paint()}}
 $('maskReset').onclick=()=>{const before=bits.slice();bits.fill(0);remember(before)}
 $('maskClose').onclick=$('maskCancel').onclick=()=>dialog.close()
 $('maskApply').onclick=()=>{
  // Retain manual overrides independently of the source contour.
  const edits=edge?initialEdits.slice():bits
  if(edge)bits.forEach((v,i)=>{if(v!==originalBits[i])edits[i]=v?1:2})
  const changed=bits.some((v,i)=>v!==originalBits[i])
  if(!changed||apply(bits.some((v,i)=>v&&valid(i))?{w:src.w,h:src.h,edge,bits:edits}:null))dialog.close()
 }
}
