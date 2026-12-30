const presets=['#504963','#16161d','#e05378','#287fb0','#18856f','#ffffff']
const key='beadly.sheet.divider'
let selected=presets[0]
try{
 const colour=localStorage.getItem(key)
 if(/^#[0-9a-f]{6}$/i.test(colour))selected=colour
}catch{}

export function sheetControls(root){
 const picker=document.createElement('div')
 picker.className='sheetPicker'
 picker.innerHTML='<div class="control">每五格加粗<span id="sheetSample"></span></div><div class="sheetColors"></div>'
 const row=picker.lastElementChild,custom=document.createElement('input')
 function choose(colour){
  selected=custom.value=colour
  picker.style.setProperty('--divider',colour)
  for(const btn of row.querySelectorAll('button'))btn.setAttribute('aria-pressed',btn.value===colour)
  try{localStorage.setItem(key,colour)}catch{}
 }
 for(const [i,name] of ['深紫','墨黑','玫红','湖蓝','青绿','白色'].entries()){
  const btn=document.createElement('button')
  btn.value=presets[i];btn.style.background=btn.value
  btn.title=name;btn.setAttribute('aria-label',name+'分界线')
  btn.onclick=()=>choose(btn.value);row.append(btn)
 }
 custom.type='color';custom.id='lineColor';custom.title='自定义分界线颜色'
 custom.setAttribute('aria-label',custom.title)
 custom.oninput=()=>choose(custom.value)
 row.append(custom);choose(selected);root.before(picker)
}

export function sheetLines(ctx,w,h,s,x,y,colour=selected){
 ctx.save()
 // Put the fine grid down first. A contrasting hairline under each major
 // division keeps black-on-black and white-on-white legible in print.
 function lines(major,width,ink){
  ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.beginPath()
  for(let i=0;i<=Math.max(w,h);i++){
   if((i%5===0)!==major)continue
   if(i<=w){ctx.moveTo(x+i*s,y);ctx.lineTo(x+i*s,y+h*s)}
   if(i<=h){ctx.moveTo(x,y+i*s);ctx.lineTo(x+w*s,y+i*s)}
  }
  ctx.stroke()
 }
 const luma=[1,3,5].reduce((sum,n,i)=>sum+parseInt(colour.slice(n,n+2),16)*[.21,.72,.07][i],0)
 const thick=Math.max(2,Math.round(s*.08))
 lines(false,1,'#36304059')
 lines(true,thick+2,luma>160?'#201b3366':'#ffffffa6')
 lines(true,thick,colour)
 ctx.restore()
}
