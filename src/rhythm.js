// RGB multipliers apply only to ambient illumination. The key stays white.
export const skies={
 dawn:['晨曦',[1.14,.94,.78]],
 day:['日光',[1,1,1]],
 dusk:['暖暮',[1.27,.79,.56]],
 night:['月色',[.62,.78,1.15]]
}
const stops=[[0,'night'],[5,'night'],[7,'dawn'],[9,'day'],[16,'day'],[18,'dusk'],[21,'night'],[24,'night']]
export function environment(date,mode='auto',level=90){
 // Relative fill. The renderer applies the 90% master gain once to both lights.
 level=Math.min(90,Math.max(0,level))*100/90
 let name=mode,rgb=skies[mode]?.[1]
 if(!rgb){
  const h=date.getHours()+date.getMinutes()/60
  const i=stops.findIndex(([hour])=>hour>h)
  const [from,a]=stops[i-1],[to,b]=stops[i]
  const u=(h-from)/(to-from),v=u*u*(3-2*u)
  name=u<.5?a:b
  rgb=skies[a][1].map((x,j)=>x+(skies[b][1][j]-x)*v)
 }
 const ambient=rgb.map(x=>Math.round(x*level*10)/1000)
 // Approximate the linear-light ambient contribution in the sRGB renderer.
 const tint=ambient.map(x=>Math.sqrt((2.46+1.75*x)/4.21))
 return {name,ambient,tint,key:ambient.join('/')}
}
export const phases={focus:'专注',short:'短休息',long:'长休息'}
export const durations={focus:25,short:5,long:15}
export function dayKey(d){return [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')}
export function freshTimer(phase,lengths,old={}){
 const duration=lengths[phase]*60000
 return {phase,duration,remaining:duration,end:0,round:old.round||0,day:old.day||'',count:old.count||0,minutes:old.minutes||0,notice:''}
}
export function left(t,now){return Math.max(0,t.end?t.end-now:t.remaining)}
export function advance(t,lengths,completed,day){
 let next=t.phase==='focus'?'short':'focus'
 const stats={...t}
 if(completed&&t.phase==='focus'){
  if(t.day!==day){stats.count=0;stats.minutes=0;stats.day=day}
  stats.count++;stats.minutes+=t.duration/60000
  stats.round=(stats.round+1)%4
  if(!stats.round)next='long'
 }
 const result=freshTimer(next,lengths,stats)
 if(completed)result.notice=t.phase==='focus'?'专注完成，休息一下吧':'休息结束，可以继续拼豆了'
 return result
}
export function countdown(ms){
 const seconds=Math.ceil(ms/1000)
 return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')
}
// HTTP Date has second precision. Ignore sub-second jitter on accurate devices.
export function serverOffset(header,start,end,age=0){
 const utc=Date.parse(header)
 if(!Number.isFinite(utc)||end-start>5000||end<start||age>0)throw Error('No fresh server time')
 const offset=utc+500-(start+end)/2
 return Math.abs(offset)<1200?0:Math.round(offset)
}
