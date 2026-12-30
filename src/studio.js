import {installDream,showTime} from './dream.js'
import {icon} from './icons.js'
import {environment,skies,dayKey,phases,durations,freshTimer,advance,left,countdown,serverOffset} from './rhythm.js'
const $=id=>document.getElementById(id)
const all=s=>[...document.querySelectorAll(s)]
const settingKey='beadly.preferences.1',timerKey='beadly.timer.1'
const defaults={theme:'iris',look:'light',fade:1400,sky:'auto',ambient:90,outline:true,seconds:false,clockFormat:true,bell:true,saveDraft:true,petStart:'开始拼豆啦，今天也要做出喜欢的作品。',petPause:'休息一下，豆宠替你看着桌面。',petEnd:'这一轮完成，做得很漂亮。',petIdle:'还在吗？我想看看你的拼豆。',...durations}
const themes={
 iris:['鸢尾紫','#8950bd','#dfa3ff'],ocean:['海盐蓝','#2467cc','#86baff'],
 mint:['松石绿','#087d70','#5de0c1'],rose:['莓果粉','#bf3f74','#ff90bb'],
 apricot:['杏橙','#b9531a','#ffac70'],slate:['石墨灰','#505d70','#c0cede']
}
const two=n=>String(n).padStart(2,'0')
const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
const prefs={...defaults,...read(settingKey)}
const media=matchMedia('(prefers-color-scheme: dark)')
let offset=0,lastSync=0,sky,lastMinute='',audio,syncing=false
const corrected=()=>new Date(Date.now()+offset)
export const lightNow=()=>sky
export const savesDraft=()=>prefs.saveDraft
const hourText=(d,sec)=> (prefs.clockFormat?'':d.getHours()<12?'上午 ':'下午 ')+two(prefs.clockFormat?d.getHours():d.getHours()%12||12)+':'+two(d.getMinutes())+(sec?':'+two(d.getSeconds()):'')
const labels={music:'音乐播放器',clock:'本地时钟',timer:'番茄钟',prefs:'工作室设置',wallpaper:'更换背景'}
const active=(btn,state)=>{btn.classList.toggle('active',state);btn.setAttribute('aria-pressed',String(state))}
const title=document.title
function ring(){
 if(!prefs.bell||!audio||audio.state!=='running')return
 for(const [freq,delay] of [[659,0],[880,.18]]){
  const osc=audio.createOscillator(),amp=audio.createGain(),at=audio.currentTime+delay
  osc.frequency.value=freq;osc.connect(amp);amp.connect(audio.destination)
  amp.gain.setValueAtTime(.0001,at);amp.gain.exponentialRampToValueAtTime(.095,at+.025);amp.gain.exponentialRampToValueAtTime(.0001,at+.66)
  osc.start(at);osc.stop(at+.7)
 }
}
function enableBell(){
 if(!prefs.bell||!window.AudioContext)return
 try{audio??=new AudioContext();audio.resume().catch(()=>{})}catch{}
}
export function setupStudio({redraw,toast,draftChanged}){
 const panel=$('studioPanel')
 installDream(toast)
 let timer=read(timerKey)||freshTimer('focus',prefs),opener,warning=false
 function save(k,v){
  try{localStorage.setItem(k,JSON.stringify(v))}
  catch{if(!warning)toast('浏览器存储不可用，本次更改仅在当前页面有效');warning=true}
 }
 const persist=()=>save(settingKey,prefs)
 function show(name,button){
  const same=panel.open&&panel.dataset.pane===name
  if(same){panel.close();return}
  if(!panel.contains(button))opener=button
  panel.dataset.pane=name
  $('studioTitle').innerHTML=icon(name==='prefs'?'gear':name==='wallpaper'?'image':name)+labels[name]
  for(const k in labels)$(k+'Panel').hidden=name!==k
  for(const b of all('button[data-open]'))b.setAttribute('aria-expanded',String(name===b.dataset.open))
  if(!panel.open)panel.show()
  panel.scrollTop=0;tick()
 }
 for(const b of all('button[data-open]')){
  b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls','studioPanel')
  b.onclick=()=>show(b.dataset.open,b)
 }
 panel.onclose=()=>{for(const b of all('[data-open]'))b.setAttribute('aria-expanded','false')}
 $('panelClose').onclick=()=>{panel.close();opener?.focus({preventScroll:true})}
 document.addEventListener('pointerdown',e=>{
  if(panel.open&&!panel.contains(e.target)&&!e.target.closest('[data-open]'))panel.close()
 },true)
 document.addEventListener('keydown',e=>{
  if(panel.open&&e.key==='Escape'){e.preventDefault();e.stopPropagation();$('panelClose').click()}
 },true)
 $('openGuide').onclick=()=>{panel.close();$('help').click()}
 const root=document.documentElement
 const looks=all('#appearances input')
 let pending,cleanup
 function applyAppearance(){
  const target=prefs.look==='system'?(media.matches?'dark':'light'):prefs.look
  if(!root.dataset.mode||root.dataset.mode===target||matchMedia('(prefers-reduced-motion: reduce)').matches){
   paintAppearance();return
  }
  if(document.startViewTransition){
   if(pending)return
   root.classList.add('blending')
   pending=document.startViewTransition(()=>{
    paintAppearance();redraw()
   })
   pending.finished.finally(()=>{
    pending=null
    root.classList.remove('blending')
    applyAppearance()
   })
  }else{
   root.classList.add('gentle')
   clearTimeout(cleanup)
   paintAppearance();redraw()
   cleanup=setTimeout(()=>root.classList.remove('gentle'),parseInt(root.style.getPropertyValue('--fader'))||1400)
  }
 }
 function paintAppearance(){
  const system=prefs.look==='system'
  const dark=system?media.matches:prefs.look==='dark'
  const mode=dark?'dark':'light'
  root.dataset.mode=mode
  root.style.colorScheme=mode
  const toggle=$('nightDay')
  toggle.title=dark?'切换到浅色':'切换到深色'
  toggle.setAttribute('aria-label',toggle.title)
  toggle.innerHTML=icon(dark?'day':'night')
  for(const input of looks)input.checked=input.value===prefs.look
  $('lookStatus').textContent=(system?'系统 · ':'当前 · ')+(dark?'深色':'浅色')
  const meta=document.querySelector('meta[name="theme-color"]')
  if(meta)meta.content=dark?'#241b37':'#f8ecf1'
 }
 function applyPalette(){
  const [name,color,bright]=themes[prefs.theme]
  root.dataset.palette=prefs.theme
  root.style.setProperty('--accent',color)
  root.style.setProperty('--bright',bright)
  $('themeName').textContent=name
  for(const b of all('#themeOptions button'))active(b,b.dataset.theme===prefs.theme)
 }
 function reflectSky(date){
  prefs.ambient=Math.min(100,Math.max(50,prefs.ambient??defaults.ambient))
  const next=environment(date,prefs.sky,prefs.ambient)
  const changed=sky?.key!==next.key
  sky=next
  window.__beadlyEnvironment={...next,mode:prefs.sky}
  window.dispatchEvent(new CustomEvent('beadly:environment',{detail:window.__beadlyEnvironment}))
  const auto=prefs.sky==='auto',name=skies[sky.name][0]
  $('skyIcon').innerHTML=icon(sky.name)
  $('currentSky').innerHTML=icon(sky.name)+(auto?'自动 · ':'固定 · ')+name
  $('sceneButton').innerHTML=icon(sky.name)+'<span>'+name+'</span>'
  $('sceneButton').title='环境光 · '+name+' '+prefs.ambient+'%'
  $('skyStatus').textContent=(auto?'自动 · ':'固定 · ')+name
  $('autoSky').checked=auto
  for(const b of all('[data-sky]'))active(b,b.dataset.sky===sky.name)
  $('skyHint').textContent=auto?'光色随本地时间渐变，选择场景可固定光色。':'已固定光色，开启“跟随本地时间”可恢复自动切换。'
  const level=$('ambientLevel')
  level.value=prefs.ambient;level.style.setProperty('--v',100*prefs.ambient/level.max+'%')
  $('ambientOut').textContent=prefs.ambient+'%'
  if(changed)redraw()
 }
 function applyOutline(){
  const on=prefs.outline!==false
  const box=$('sceneOutline')
  if(box)box.checked=on
  window.__beadlyOutline=on
  window.dispatchEvent(new CustomEvent('beadly:outline',{detail:{enabled:on}}))
 }
 function setFade(){
  $('fadeTime').value=prefs.fade
  root.style.setProperty('--fader',prefs.fade+'ms')
 }
 $('fadeTime').onchange=e=>{prefs.fade=Number(e.target.value);setFade();persist()}
 $('nightDay').onclick=()=>looks.find(el=>el.value===(root.dataset.mode==='dark'?'light':'dark')).click()
 function controls(){
  setFade()
  for(const k of ['seconds','clockFormat','bell','saveDraft'])$(k).checked=prefs[k]
  for(const k of ['petStart','petPause','petEnd','petIdle'])$(k).value=prefs[k]
  for(const k in phases)$(k+'Minutes').value=prefs[k]
 applyPalette();applyAppearance();reflectSky(corrected());applyOutline()
 }
 $('themeOptions').innerHTML=Object.entries(themes).map(([k,[name,c,hi]])=>'<button aria-label="'+name+'" title="'+name+'" data-theme="'+k+'" style="--chip:'+c+';--glow:'+hi+'">'+icon('check')+'</button>').join('')
 $('skyOptions').innerHTML=Object.entries(skies).map(([k,[name]])=>'<button data-sky="'+k+'"><i>'+icon(k)+'</i>'+name+'</button>').join('')
 for(const input of looks)input.onchange=()=>{
  if(!input.checked)return
  prefs.look=input.value
  applyAppearance();redraw();persist()
 }
 for(const b of all('#themeOptions button'))b.onclick=()=>{
  prefs.theme=b.dataset.theme
  applyPalette();redraw();persist()
 }
 for(const b of all('#skyOptions button'))b.onclick=()=>{
  prefs.sky=b.dataset.sky
  reflectSky(corrected());persist()
 }
 media.addEventListener('change',()=>{
  if(prefs.look==='system'){applyAppearance();redraw()}
 })
 $('autoSky').onchange=e=>{prefs.sky=e.target.checked?'auto':sky.name;persist();reflectSky(corrected())}
 $('ambientLevel').oninput=e=>{prefs.ambient=+e.target.value;reflectSky(corrected());persist()}
 const outlineBox=$('sceneOutline')
 if(outlineBox)outlineBox.onchange=e=>{prefs.outline=e.target.checked;applyOutline();persist()}
 $('restorePrefs').onclick=()=>{for(const k of ['theme','look','fade','sky','ambient','outline'])prefs[k]=defaults[k];persist();controls();redraw()}
 for(const k of ['petStart','petPause','petEnd','petIdle'])$(k).onchange=e=>{prefs[k]=e.target.value.trim()||defaults[k];persist()}
 for(const k of ['seconds','clockFormat','bell','saveDraft'])$(k).onchange=e=>{
  prefs[k]=e.target.checked;persist()
  if(k==='saveDraft')draftChanged()
  if(k==='bell'&&prefs.bell)enableBell()
  tick()
 }
 async function sync(){
  if(syncing)return
  const status=$('syncStatus')
  lastSync=Date.now()
  if(!/^https?:$/.test(location.protocol)||!navigator.onLine){
   offset=0;status.textContent='已同步设备时间';tick();return
  }
  syncing=true;$('resync').disabled=true;status.textContent='正在校时…'
  const abort=new AbortController(),limit=setTimeout(()=>abort.abort(),4200)
  try{
   const start=Date.now()
   const url=new URL('./logo.svg',location.href)
   url.searchParams.set('time',start)
   const response=await fetch(url,{method:'HEAD',cache:'no-store',signal:abort.signal,mode:'same-origin'})
   if(!response.ok)throw Error()
   offset=serverOffset(response.headers.get('date'),start,Date.now(),+response.headers.get('age'))
   status.textContent='已校时 · '+hourText(corrected(),false)
  }catch{
   offset=0;status.textContent='已同步设备时间'
  }finally{
   clearTimeout(limit);syncing=false;$('resync').disabled=false;tick()
  }
 }
 $('resync').onclick=sync
 function clock(date){
  const m=dayKey(date)+'/'+date.getHours()+'/'+date.getMinutes()+'/'+date.getTimezoneOffset()
  if(m!==lastMinute){
   lastMinute=m
   $('dayText').textContent=date.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})
   const tz=-date.getTimezoneOffset()
   $('zone').textContent=(Intl.DateTimeFormat().resolvedOptions().timeZone||'本地时间')+'  ·  UTC'+(tz>=0?'+':'−')+two(Math.floor(Math.abs(tz)/60))+':'+two(Math.abs(tz)%60)
   reflectSky(date)
  }
  const hh=hourText(date,prefs.seconds)
  const face=two(prefs.clockFormat?date.getHours():date.getHours()%12||12)+':'+two(date.getMinutes())
  if($('clockFace').textContent!==face)showTime(face)
  const sub=(!prefs.clockFormat?(date.getHours()<12?'上午 · ':'下午 · '):'')+$('dayText').textContent.replace('星期','  星期')
  if($('homeDate').textContent!==sub)$('homeDate').textContent=sub
  if($('wallTime').textContent!==hh)$('wallTime').textContent=hh
  if(panel.open&&panel.dataset.pane==='clock')$('fullTime').textContent=hourText(date,true)
  $('clockButton').title=$('dayText').textContent+' · '+hh
 }
 function record(){save(timerKey,timer);tick()}
 let previousStatus
 function tick(){
  const date=corrected(),now=Date.now()
  clock(date)
  if(timer.end&&timer.end<=now){
   const ended=new Date(timer.end+offset)
   timer=advance(timer,prefs,true,dayKey(ended));save(timerKey,timer)
   toast(timer.notice);ring();document.dispatchEvent(new CustomEvent('beadly:timer',{detail:{state:'end'}}))
  }
  const running=!!timer.end,ms=left(timer,now),started=running||timer.remaining<timer.duration
  const label=phases[timer.phase],value=countdown(ms),today=timer.day===dayKey(date)
  const status=running?'进行中':started?'已暂停':'准备开始'
  if($('remaining').textContent!==value)$('remaining').textContent=value
  $('arc').style.strokeDashoffset=String(1-ms/timer.duration)
  const signature=[timer.phase,status,timer.notice,timer.round,timer.count,timer.minutes,timer.duration,today].join('/')
  if(previousStatus===signature&&!running)return
  $('miniTime').textContent=started?value:timer.notice?'已完成':'番茄钟'
  const summary=label+' · '+value+' · '+status
  $('timerButton').title=summary
  $('timerButton').setAttribute('aria-description',summary)
  document.title=started?value+' · '+label+' | '+title:timer.notice?'计时结束 · '+title:title
  if(previousStatus===signature)return
  previousStatus=signature
  $('phaseName').textContent=label+' · '+status
  $('timerNote').textContent=timer.notice||'关闭面板后仍可在顶部查看倒计时'

  $('timerButton').classList.toggle('counting',started||!!timer.notice)
  $('timerButton').querySelector('svg').outerHTML=icon(timer.notice?'check':started&&!running?'pause':'timer')

  $('todayCount').textContent=(today?timer.count:0)+' 次 · '+(today?timer.minutes:0)+' 分钟'
  $('startTimer').innerHTML=icon(running?'pause':'play')+(running?'暂停':started?'继续':'开始'+label)
  all('[data-phase]').forEach(b=>active(b,b.dataset.phase===timer.phase))
  all('#cycleDots i').forEach((dot,i)=>dot.classList.toggle('done',i<timer.round||(timer.phase==='long'&&!!timer.notice)))

 }
 $('startTimer').onclick=()=>{
  enableBell()
  const now=Date.now()
  if(timer.end&&timer.end<=now)return tick()
  timer.notice=''
  if(timer.end){timer.remaining=left(timer,now);timer.end=0}
  else timer.end=now+timer.remaining
  document.dispatchEvent(new CustomEvent('beadly:timer',{detail:{state:wasRunning?'pause':'start'}}))
  record()
 }
 function choose(phase){timer=freshTimer(phase,prefs,timer);record()}
 $('restart').onclick=()=>choose(timer.phase)
 $('nextPhase').onclick=()=>{timer=advance(timer,prefs,false);record()}
 for(const b of all('[data-phase]'))b.onclick=()=>{if(timer.phase!==b.dataset.phase)choose(b.dataset.phase)}
 for(const k in phases){
  const input=$(k+'Minutes')
  input.onchange=()=>{
   if(!input.checkValidity()){input.value=prefs[k];toast('时长请填 1 到 '+input.max+' 的整数');return}
   prefs[k]=input.valueAsNumber;persist()
   if(timer.phase===k&&!timer.end&&timer.remaining===timer.duration)choose(k)
  }
 }
 window.addEventListener('storage',e=>{
  if(e.key===timerKey){timer=read(timerKey)||freshTimer('focus',prefs);tick()}
  if(e.key===settingKey){Object.assign(prefs,defaults,read(settingKey));controls();tick();redraw()}
 })
 function wake(){
  // Browsers can restore radio values or change system colours while suspended.
  const mode=root.dataset.mode
  applyAppearance()
  if(mode!==root.dataset.mode)redraw()
  tick()
  if(Math.abs(Date.now()-lastSync)>60000)sync()
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()})
 window.addEventListener('pageshow',wake)
 window.addEventListener('online',sync)
 window.addEventListener('focus',wake)
 // A resumed session can re-enable audio after the first user gesture.
 if(timer.end)document.addEventListener('pointerdown',()=>{if(timer.end)enableBell()},{once:true})
 controls();tick();sync()
 // Derive the countdown from its deadline, never from the number of callbacks.
 function loop(){
  if(!document.hidden||timer.end)tick()
  if(!document.hidden&&Math.abs(Date.now()-lastSync)>1800000)sync()
  setTimeout(loop,1000-(Date.now()%1000)+12)
 }
 loop()
}
