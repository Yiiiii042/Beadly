// Crisp eleven-row digits. The semantic <time> stays available to screen readers.
const $=id=>document.getElementById(id)
const glyphs=[
 '3c 7e e7 c3 c3 c3 c3 c3 e7 7e 3c',
 '0c 1c 3c 7c 0c 0c 0c 0c 0c 7e 7e',
 '7e ff c3 03 07 0e 1c 38 70 ff ff',
 '7e ff c3 03 1e 1e 03 03 c3 ff 7e',
 '06 0e 1e 36 66 c6 ff ff 06 06 06',
 'ff ff c0 c0 fe ff 03 03 c3 ff 7e',
 '3e 7e e0 c0 fe ff c3 c3 c3 ff 7e',
 'ff ff 03 03 06 0c 18 18 30 30 30',
 '7e ff c3 c3 7e 7e c3 c3 c3 ff 7e',
 '7e ff c3 c3 c3 ff 7f 03 07 7e 7c'
]
export function showTime(face){
 $('clockFace').textContent=face
 $('clockFace').dateTime=face
 let path=''
 for(let n=0;n<5;n++){
  if(n===2)continue
  glyphs[+face[n]].split(' ').forEach((row,y)=>{
   for(let i=0;i<8;i++)if(parseInt(row,16)&(128>>i))path+='M'+([0,10,0,24,34][n]+i)+' '+y+'h1v1h-1z'
  })
 }
 $('pixelTime').innerHTML='<svg viewBox="0 0 42 11" fill="currentColor" shape-rendering="crispEdges"><path d="'+path+'"/><path fill="#ffe4ef" d="M20 2h2v2h-2zM20 7h2v2h-2z"/></svg>'
}

// Tiny pixel motifs for the three studio tools.
function tile(key){
 const ink='#593f76',white='#fff9ed',lilac='#b292ef',shade='#9669d3',pink='#ff91bb',rose='#db568b',gold='#ffda74'
 let bits=''
 function rect(c,x,y,w=1,h=1){
  bits+='<rect fill="'+c+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"/>'
 }
 function box(c,x,y,w,h){
  rect(c,x+1,y,w-2,h);rect(c,x,y+1,w,h-2)
 }
 function shine(x,y,c=gold){
  rect(c,x-1,y,3);rect(c,x,y-1,1,3);rect(white,x,y)
 }
 if(key==='convert'){
  box(ink,2,6,19,15);box(lilac,3,7,17,13)
  box(ink,5,3,19,15);rect(white,6,4,17,13)
  rect('#9ddafb',7,5,15,11)
  rect('#c8f4ff',7,5,15)
  box(gold,16,7,4,4)
  for(let i=0;i<15;i++){
   const peak=9+Math.abs(i-4),ridge=11+Math.abs(i-11)
   if(peak<=15)rect('#8a83e4',7+i,peak,1,16-peak)
   if(peak<11)rect(white,7+i,peak)
   if(ridge<=15)rect('#52b5ad',7+i,ridge,1,16-ridge)
   if(ridge<=14)rect('#80dfca',7+i,ridge)
  }
  shine(3,3);shine(22,20,pink)
 }else if(key==='album'){
  box(ink,3,3,20,18);box('#69b9ad',4,4,18,16)
  rect('#baf4db',5,4,16,14);rect(ink,7,4,1,16)
  for(const y of [6,11,16]){box(ink,1,y,5,3);rect(white,2,y+1,3)}
  rect(ink,10,6,10,9);rect(white,11,7,8,7)
  box('#ffaf63',13,8,4,4);rect('#f37f9e',12,10,6,2)
  rect(gold,14,10,2,1);rect(ink,14,16,5,3);rect(pink,15,16,3,4)
  shine(22,3);shine(23,16,pink)
 }else if(key==='edit'){
  // Pencil, from the graphite tip to the lilac eraser.
  for(let y=0;y<22;y++)for(let x=0;x<26;x++){
   const u=x+y-24,v=x-y+16
   if(v<0||v>36||Math.abs(u)>Math.min(6,v)||v+Math.abs(u)>39)continue
   const edge=v<5||v>34||v+Math.abs(u)>37||Math.abs(u)>=Math.min(5,v-1)
   rect(edge||[10,11,25,26,30,31].includes(v)?ink:v<10?(u>1?'#f1bc79':'#ffe5ad'):v<25?(u<-2?'#ffd8de':u>1?rose:pink):v<30?(u<1?white:lilac):u<1?lilac:shade,x,y)
  }
  box('#ffbb51',6,3,3,5);box('#ffbb51',5,4,5,3);shine(7,5)
  shine(19,16,lilac);shine(3,10,pink)
 }else{
  box(ink,2,4,22,17);rect('#ffce8e',3,5,20,15)
  rect('#df946a',3,19,20);rect('#ae655d',4,6,18,13)
  rect('#edac7e',5,7,16,11)
  for(let i=0;i<8;i++)rect('#db886d',6+(i*3)%14,8+(i*7)%9)
  const rows=['.##.##.','#######','#######','.#####.','..###..','...#...']
  for(const outline of [true,false])rows.forEach((line,j)=>[...line].forEach((v,i)=>{
   if(v==='#')outline?rect(white,i+9,j+9,3,3):rect(j>=3?rose:pink,i+10,j+10)
  }))
  rect(white,11,11)
  box(ink,10,1,6,5);box('#a48aea',11,2,4,3);rect(white,12,2)
  shine(22,5);shine(3,18)
 }
 return '<svg viewBox="0 0 26 23" shape-rendering="crispEdges">'+bits+'</svg>'
}

// Keep the uploaded wallpaper out of the localStorage quota used by the felt board.
const key='beadly.wall.1'
const defaults={bg:'petal',softness:0,shadeWall:0,wallX:50,wallY:50,alsoWork:true}
function photoStore(action,blob){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('beadly-wallpaper',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('images')
  request.onerror=()=>reject(request.error)
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('images',action==='get'?'readonly':'readwrite')
   const store=tx.objectStore('images')
   const op=action==='put'?store.put(blob,'custom'):store[action]('custom')
   tx.oncomplete=()=>{db.close();resolve(op.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function resized(file){
 if(!file?.type.match(/^image\/(png|jpeg|webp|avif|gif|bmp)$/))throw Error('format')
 const url=URL.createObjectURL(file),img=new Image()
 try{
  img.src=url;await img.decode()
  const s=Math.min(1,2560/Math.max(img.naturalWidth,img.naturalHeight))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(s*img.naturalWidth))
  canvas.height=Math.max(1,Math.round(s*img.naturalHeight))
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
  return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('decode')),'image/webp',.93))
 }finally{URL.revokeObjectURL(url)}
}
export function installDream(toast){
 for(const b of document.querySelectorAll('.launchLinks button'))b.querySelector('.pixelArt').innerHTML=tile(b.dataset.go)
 const reduce=matchMedia('(prefers-reduced-motion: reduce)')
 const rebounds=new WeakMap()
 document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b||b.disabled||!b.animate||reduce.matches)return
  rebounds.get(b)?.cancel()
  const large=b.matches('#dayClock,#bigUpload,#drop')
  const frames=large?['.972 .95','1.02 1.03','.995 .99','1']:['.94 .84','1.045 1.105','.99 .96','1.01 1.022','1']
  rebounds.set(b,b.animate(frames.map(scale=>({scale,easing:'ease-in-out'})),{duration:420}))
 },true)
 const wall=$('wall'),picker=$('wallFile'),status=$('wallStatus'),scenery=$('scenery')
 const state={...defaults}
 try{Object.assign(state,JSON.parse(localStorage.getItem(key)))}catch{}
 const choices=[...document.querySelectorAll('[data-bg]')]
 const sliders=['softness','shadeWall','wallX','wallY']
 let photo='',photoAspect=0,busy=false,hadError=false
 function cropControls(){
  // Cover crops only one axis. Compare against the blurred, overscanned photo.
  const overscan=state.softness*3.6
  const ratio=(innerWidth+overscan)/(innerHeight+overscan)
  for(const id of ['wallX','wallY']){
   const visible=photoAspect>0&&(id==='wallX'?photoAspect>ratio+.001:photoAspect<ratio-.001)
   $(id).hidden=!visible
   $(id).previousElementSibling.hidden=!visible
  }
 }
 window.addEventListener('resize',cropControls)
 function save(){
  try{localStorage.setItem(key,JSON.stringify(state))}
  catch{if(!hadError)toast('存储空间不足，背景设置仅在本页生效');hadError=true}
 }
 if(state.bg!=='photo'&&!choices.some(b=>b.dataset.bg===state.bg)){
  state.bg=defaults.bg
  save()
 }
 function apply(){
  const bg=state.bg==='photo'&&!photo?defaults.bg:state.bg
  scenery.dataset.wall=bg
  document.body.toggleAttribute('data-clear-work',!state.alsoWork)
  $('alsoWork').checked=state.alsoWork
  $('myPhoto').hidden=!photo
  $('positionWall').hidden=bg!=='photo'
  cropControls()
  $('usePhoto').setAttribute('aria-pressed',String(bg==='photo'))
  $('wallName').textContent=bg==='photo'?'我的图片':''
  for(const b of choices){
   const selected=bg===b.dataset.bg
   b.setAttribute('aria-pressed',String(selected))
   if(selected)$('wallName').textContent=b.textContent
  }
  for(const id of sliders){
   const range=$(id)
   range.value=state[id]
   range.style.setProperty('--v',100*range.value/range.max+'%')
   const value=range.value+(id==='softness'?' px':'%')
   document.querySelector('output[for="'+id+'"]').textContent=value
   scenery.style.setProperty('--'+id,value.replace(' ',''))
  }
 }
 function useBlob(blob){
  if(photo)URL.revokeObjectURL(photo)
  photo=blob?URL.createObjectURL(blob):''
  photoAspect=0
  if(photo){
   const preview=new Image()
   preview.onload=()=>{
    if(preview.src!==photo)return
    photoAspect=preview.naturalWidth/preview.naturalHeight
    cropControls()
   }
   preview.src=photo
  }
  wall.style.setProperty('--photo',photo?'url("'+photo+'")':'none')
  $('usePhoto').firstElementChild.style.backgroundImage=photo?'url("'+photo+'")':'none'
  apply()
 }
 function select(bg){
  state.bg=bg
  apply();save()
 }
 for(const id of sliders){
  $(id).oninput=e=>{state[id]=+e.target.value;apply()}
  $(id).onchange=save
 }
 $('alsoWork').onchange=e=>{state.alsoWork=e.target.checked;apply();save()}
 for(const b of choices)b.onclick=()=>select(b.dataset.bg)
 $('usePhoto').onclick=()=>select('photo')
 $('wallDefault').onclick=()=>{Object.assign(state,defaults);apply();save()}
 $('wallDone').onclick=()=>$('panelClose').click()
 $('uploadWall').onclick=()=>picker.click()
 const note=status.textContent
 function lock(value){
  busy=value
  for(const id of ['uploadWall','forgetPhoto','usePhoto','wallDefault'])$(id).disabled=value
  for(const b of choices)b.disabled=value
 }
 async function upload(file){
  if(!file||busy)return
  lock(true)
  status.textContent='正在读取图片…'
  try{
   const blob=await resized(file)
   state.wallX=state.wallY=50;state.bg='photo';state.softness=0;state.shadeWall=15
   useBlob(blob)
   try{await photoStore('put',blob);save();status.textContent=note}
   catch{status.textContent='当前浏览器无法保存图片，背景仅在本页生效。'}
  }catch{status.textContent='无法读取图片，请换一张 JPG、PNG 或 WebP 图片。'}
  finally{lock(false)}
 }
 picker.onchange=()=>{upload(picker.files[0]);picker.value=''}
 $('forgetPhoto').onclick=async()=>{
  lock(true)
  try{
   await photoStore('delete')
   if(state.bg==='photo')select(defaults.bg)
   useBlob(null);status.textContent=note
  }catch{status.textContent='本地存储不可用，未能移除图片。'}
  finally{lock(false)}
 }
 // A drop or paste with the wallpaper controls open belongs to the wallpaper only.
 for(const type of ['dragover','dragleave','drop','paste'])window.addEventListener(type,e=>{
  if(!$('studioPanel').open||$('wallpaperPanel').hidden)return
  const file=(e.dataTransfer||e.clipboardData)?.files[0]
  if(type==='paste'&&!file)return
  e.preventDefault();e.stopImmediatePropagation()
  if(type==='paste'||type==='drop')upload(file)
 },true)
 apply()
 photoStore('get').then(blob=>{if(blob&&!busy&&!photo)useBlob(blob)}).catch(()=>{})
}
