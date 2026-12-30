import {icon} from './icons.js'
const $=id=>document.getElementById(id)
const config='beadly.listening.1'
const clock=s=>isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'0:00'
let db
function library(method,value){
 if(!db)db=new Promise((resolve,reject)=>{
  const req=indexedDB.open('beadly-listening',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('tracks',{keyPath:'id'})
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
 })
 return db.then(base=>new Promise((resolve,reject)=>{
  const tx=base.transaction('tracks',method==='getAll'?'readonly':'readwrite')
  const store=tx.objectStore('tracks'),req=method==='getAll'?store.getAll():store[method](value)
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error)
 }))
}
// Four resonant modes plus two short contact impulses. Pitch changes only
// their frequencies, while the decay and brightness have separate controls.
const materials={
 plastic:{hz:[1380,2580,534,308],amp:[.27,.15,.19,.11],decay:[245,365,142,98],noise:.55,bounce:.36,attack:16000},
 wood:   {hz:[780,1560,452,242],amp:[.20,.09,.29,.18],decay:[245,440,152,104],noise:.43,bounce:.20,attack:11000},
 glass:  {hz:[1760,2850,986,3950],amp:[.24,.16,.18,.08],decay:[79,128,92,189],noise:.23,bounce:.23,attack:17500},
 felt:   {hz:[875,1320,420,205],amp:[.10,.05,.32,.16],decay:[480,690,240,152],noise:.62,bounce:.08,attack:5700}
}
export function toneSettings(value){
 const material=Object.hasOwn(materials,value?.material)?value.material:'plastic'
 const param=(key,min,max,fallback)=>Number.isFinite(value?.[key])?Math.max(min,Math.min(max,Math.round(value[key]))):fallback
 return {material,pitch:param('pitch',-12,12,0),crisp:param('crisp',0,100,50),tail:param('tail',40,180,100)}
}
export function tapSamples(rate,rand=Math.random,settings){
 const tone=toneSettings(settings),m=materials[tone.material]
 const pitch=(.91+.18*rand())*2**(tone.pitch/12),bounce=.009+rand()*.011
 const decay=tone.tail/100,bright=(tone.crisp-50)/50
 const out=new Float32Array(Math.ceil(rate*(bounce+.079*decay)))
 const a=m.amp.map((v,j)=>v*(1+bright*(j===1?.8:j===0?.42:-.32)))
 const grain=m.noise*(1+bright*.55),filter=(tone.material==='felt'?.78:.50)-bright*.18
 let noise=0
 function hit(u){
  if(u<0)return 0
  const time=u/decay,r=u*pitch*2*Math.PI
  let sum=grain*noise*Math.exp(-time*740)
  for(let j=0;j<4;j++)sum+=a[j]*Math.sin(m.hz[j]*r)*Math.exp(-time*m.decay[j])
  return (1-Math.exp(-u*m.attack))*sum
 }
 let peak=0
 for(let i=0;i<out.length;i++){
  const t=i/rate
  noise=noise*filter+(rand()-.5)*.75
  const fade=Math.min(1,(out.length-1-i)/(rate*.009))
  out[i]=(hit(t)+m.bounce*hit(t-bounce))*fade
  peak=Math.max(peak,Math.abs(out[i]))
 }
 if(peak>.88)for(let i=0;i<out.length;i++)out[i]*=.88/peak
 return out
}
export function listening(toast){
 const audio=new Audio(),panel=$('musicPanel'),zone=$('trackDrop'),screen=$('spectrum'),ctx=screen.getContext('2d')
 const prefs={volume:45,tap:45,on:true,repeat:false,current:null}
 try{Object.assign(prefs,JSON.parse(localStorage.getItem(config)))}catch{}
 prefs.tone=toneSettings(prefs.tone)
 function save(){try{localStorage.setItem(config,JSON.stringify(prefs));return true}catch{return false}}
 let context,analyser,source,bins,last=-1,raf,url='',tracks=[],active=null
 function enable(){
  if(!context){
   const Context=window.AudioContext||window.webkitAudioContext
   if(!Context)return null
   context=new Context()
  }
  if(context.state==='suspended')context.resume().catch(()=>{})
  return context
 }
 function tap(x=.5,tone=prefs.tone,audition=false){
  if(!audition&&(!prefs.on||!prefs.tap))return
  const volume=audition&&(!prefs.on||!prefs.tap)?25:prefs.tap
  try{
   const c=enable()
   if(!c){if(audition)$('toneNote').textContent='浏览器暂不支持播放音效';return}
   if(!audition&&c.currentTime-last<.032)return
   last=c.currentTime
   const samples=tapSamples(c.sampleRate,Math.random,tone),buffer=c.createBuffer(1,samples.length,c.sampleRate)
   buffer.getChannelData(0).set(samples)
   const node=c.createBufferSource(),gain=c.createGain()
   node.buffer=buffer;gain.gain.value=volume*.007*(.85+Math.random()*.15);node.connect(gain)
   if(c.createStereoPanner){
    const pan=c.createStereoPanner();pan.pan.value=(x-.5)*.76
    gain.connect(pan);pan.connect(c.destination)
   }else gain.connect(c.destination)
   node.start()
  }catch{if(audition)$('toneNote').textContent='暂时无法试听，请检查浏览器声音权限'}
 }
 const dialog=$('toneDialog'),buttons=[...dialog.querySelectorAll('[data-tone]')]
 const sliders={pitch:$('tonePitch'),crisp:$('toneCrisp'),tail:$('toneTail')}
 const name=tone=>buttons.find(b=>b.dataset.tone===tone.material).textContent
 let draft
 function describe(){
  $('toneName').textContent=name(prefs.tone)
  $('editTone').title='放豆音色 · '+name(prefs.tone)
 }
 function refreshTone(){
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.tone===draft.material))
  for(const [key,input] of Object.entries(sliders)){
   input.value=draft[key]
   input.style.setProperty('--v',100*(draft[key]-input.min)/(input.max-input.min)+'%')
   const value=key==='pitch'?((draft.pitch>0?'+':'')+draft.pitch+' 半音'):draft[key]+'%'
   $(input.id+'Out').textContent=value
   input.setAttribute('aria-valuetext',value)
  }
  $('toneNote').textContent=prefs.on&&prefs.tap?'切换音色或松开滑块即可试听。':'放豆音已静音，点击「试听」可单独听一次。'
 }
 function editTone(){
  if($('studioPanel').open)$('studioPanel').close()
  draft={...prefs.tone}
  refreshTone();dialog.showModal()
 }
 $('editTone').onclick=$('musicTone').onclick=editTone
 $('toneClose').onclick=()=>dialog.close()
 for(const b of buttons)b.onclick=()=>{
  draft.material=b.dataset.tone
  refreshTone();tap(.5,draft)
 }
 for(const [key,input] of Object.entries(sliders)){
  input.oninput=()=>{draft[key]=+input.value;refreshTone()}
  input.onchange=()=>tap(.5,draft)
 }
 $('toneListen').onclick=()=>tap(.5,draft,true)
 $('toneReset').onclick=()=>{draft=toneSettings();refreshTone();tap(.5,draft)}
 $('toneApply').onclick=()=>{
  prefs.tone={...draft}
  describe();dialog.close()
  toast(save()?'已应用放豆音色 · '+name(draft):'浏览器存储不可用，音色仅本次有效')
 }
 describe()
 function updateTap(){
  const b=$('tapSound')
  b.innerHTML=icon(prefs.on?'volume':'mute')+'放豆音'
  b.setAttribute('aria-pressed',prefs.on);b.title=prefs.on?'关闭放豆音效':'开启放豆音效'
  $('tapOn').checked=prefs.on
 }
 function toggle(){prefs.on=!prefs.on;updateTap();save();tap()}
 $('tapSound').onclick=toggle;$('tapOn').onchange=toggle;updateTap()
 function fill(el){el.style.setProperty('--v',el.value/el.max*100+'%')}
 for(const [id,k] of [['musicVolume','volume'],['tapVolume','tap']]){
  const r=$(id);r.value=prefs[k];fill(r)
  r.oninput=()=>{prefs[k]=+r.value;fill(r);audio.volume=prefs.volume/100;save()}
 }
 $('tapVolume').onchange=()=>tap()
 audio.volume=prefs.volume/100
 function paint(){
  cancelAnimationFrame(raf)
  const running=!audio.paused&&!document.hidden
  const visible=$('studioPanel').open&&!panel.hidden
  if(running)raf=requestAnimationFrame(paint)
  if(!visible&&!running)return
  if(analyser)analyser.getByteFrequencyData(bins)
  const style=getComputedStyle(panel),accent=style.getPropertyValue('--accent').trim(),hi=style.getPropertyValue('--bright').trim()
  for(const el of [screen,$('miniBands')]){
   if(el===screen&&!visible)continue
   if(el!==screen&&!running)continue
   const c=el===screen?ctx:el.getContext('2d'),W=el.width,H=el.height,n=el===screen?44:6
   c.clearRect(0,0,W,H)
   const gradient=c.createLinearGradient(0,0,W,H)
   gradient.addColorStop(0,el===screen?accent:'#fff0f9');gradient.addColorStop(1,hi)
   c.fillStyle=gradient
   for(let i=0;i<n;i++){
    const lo=Math.floor(Math.pow(190,i/n)),end=Math.max(lo+1,Math.floor(Math.pow(190,(i+1)/n)))
    let strength=0
    if(running&&bins)for(let j=lo;j<end;j++)strength=Math.max(strength,bins[j]/255)
    const a=H*(.08+.91*strength),w=W/n*.63
    c.beginPath();c.roundRect(W/n*(i+.18),(H-a)/2,w,a,w/2);c.fill()
   }
  }
 }
 function playing(){
  const on=!audio.paused
  $('musicPlay').innerHTML=icon(on?'pause':'play')
  $('musicPlay').setAttribute('aria-label',on?'暂停':'播放')
  $('musicButton').classList.toggle('isPlaying',on)
  $('miniBands').hidden=!on
  paint()
 }
 function updateList(){
  $('songName').textContent=active?.name||'还没有音乐'
  $('songName').title=active?.name||''
  $('trackCount').textContent=tracks.length+' 首'
  $('musicButton').title=active?'音乐 · '+active.name:'音乐播放器'
  for(const id of ['musicPrev','musicNext','musicPlay','musicSeek'])$(id).disabled=!active
  $('trackList').replaceChildren()
  for(const [i,track] of tracks.entries()){
   const line=document.createElement('div')
   line.className='track'
   const play=document.createElement('button'),del=document.createElement('button')
   play.classList.toggle('active',track===active)
   play.innerHTML='<small>'+(i+1)+'</small><span></span>'
   play.lastChild.textContent=track.name;play.title=track.name
   play.onclick=()=>{if(active!==track)select(track);start()}
   del.innerHTML=icon('x');del.title='移出歌单';del.setAttribute('aria-label','移除 '+track.name)
   del.onclick=async()=>{
    const index=tracks.indexOf(track)
    if(index<0)return
    tracks.splice(index,1)
    if(track===active){
     const wasPlaying=!audio.paused
     select(tracks[index%tracks.length]||null)
     if(wasPlaying&&active)start()
    }else updateList()
    if(!track.temp)try{await library('delete',track.id)}catch{toast('未能从本机歌单移除')}
   }
   line.append(play,del);$('trackList').append(line)
  }
 }
 function seek(){
  const r=$('musicSeek')
  r.value=audio.duration?audio.currentTime/audio.duration*1000:0;fill(r)
  $('musicNow').textContent=clock(audio.currentTime);$('musicEnd').textContent=clock(audio.duration)
 }
 function select(track){
  audio.pause()
  if(url)URL.revokeObjectURL(url)
  active=track;prefs.current=track?.id;save()
  if(active){url=URL.createObjectURL(active.blob);audio.src=url}
  else{url='';audio.removeAttribute('src');audio.load()}
  seek();updateList();playing()
 }
 async function start(){
  if(!active)return
  try{
   const c=enable()
   if(c&&!source){
    analyser=c.createAnalyser();analyser.fftSize=512;analyser.smoothingTimeConstant=.77
    bins=new Uint8Array(analyser.frequencyBinCount)
    source=c.createMediaElementSource(audio);source.connect(analyser);analyser.connect(c.destination)
   }
   await audio.play()
  }catch(e){if(e.name!=='AbortError')toast('无法播放，请检查音频格式或重试')}
 }
 function step(n){
  if(!tracks.length)return
  select(tracks[(tracks.indexOf(active)+n+tracks.length)%tracks.length]);start()
 }
 audio.onpause=audio.onplaying=playing
 audio.ontimeupdate=audio.onloadedmetadata=seek
 audio.onended=()=>step(1)
 $('musicPlay').onclick=()=>audio.paused?start():audio.pause()
 $('musicNext').onclick=()=>step(1);$('musicPrev').onclick=()=>step(-1)
 function repeat(){audio.loop=prefs.repeat;$('musicLoop').setAttribute('aria-pressed',prefs.repeat)}
 repeat();$('musicLoop').onclick=()=>{prefs.repeat=!prefs.repeat;repeat();save()}
 $('musicSeek').oninput=e=>{if(audio.duration)audio.currentTime=audio.duration*e.target.value/1000;seek()}
 const ready=library('getAll').then(rows=>{
  tracks=rows.sort((a,b)=>a.order-b.order)
  select(tracks.find(t=>t.id===prefs.current)||tracks[0]||null)
 }).catch(()=>{updateList()})
 async function add(files){
  await ready
  let added=0,temporary=false
  for(const file of files){
   if(!file.type.startsWith('audio/')&&!/\.(mp3|wav|m4a|ogg|flac|aac|opus|webm)$/i.test(file.name))continue
   const id=JSON.stringify([file.name,file.size,file.lastModified])
   if(tracks.some(t=>t.id===id))continue
   const song={id,name:file.name.replace(/\.[^.]+$/,''),blob:file,order:Date.now()+tracks.length}
   tracks.push(song);added++
   if(!active)select(song);else updateList()
   try{await library('put',song)}catch{song.temp=true;temporary=true}
  }
  $('trackNote').textContent=temporary?'本地存储不足，部分歌曲仅本次可用':added?'已加入 '+added+' 首 · 仅保存在本机':'请选择未添加过的音乐文件'
 }
 zone.onclick=()=>$('trackFile').click()
 $('trackFile').onchange=e=>{add([...e.target.files]);e.target.value=''}
 for(const type of ['dragover','dragleave','drop'])panel.addEventListener(type,e=>{
  e.preventDefault();e.stopPropagation();zone.classList.toggle('drag',type==='dragover')
  if(type==='drop')add([...e.dataTransfer.files])
 })
 document.addEventListener('visibilitychange',paint)
 new MutationObserver(paint).observe($('studioPanel'),{attributes:true,attributeFilter:['open','data-pane']})
 new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['data-palette','data-mode']})
 updateList();return tap
}
