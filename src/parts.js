import {crc} from './gridpng.js'
const verify=code=>crc(new TextEncoder().encode(code)).toString(36).padStart(7,'0')
const header=/^BS-([0-9a-z]{7})-(\d{1,4})-(\d{1,4})-([A-Za-z0-9_-]+)$/
export function splitCode(code,limit){
 if(!Number.isInteger(limit)||limit<50||limit>66000)throw Error('单条上限可设为 50 到 66000')
 if(code.length<=limit)return [code]
 const id=verify(code)
 let n=2
 // Both the count and the current index must fit, even at 9 → 10 etc.
 for(;;){
  const room=limit-(`BS-${id}-${n}-${n}-`).length
  const count=Math.ceil(code.length/room)
  if(count===n)break
  n=count
 }
 const length=Math.ceil(code.length/n)
 return Array.from({length:n},(_,i)=>`BS-${id}-${i+1}-${n}-`+code.slice(i*length,(i+1)*length))
}

// Keep partial messages in this dialog only. Accept separate submissions,
// out-of-order messages, and a multi-line paste. Mixed sets never replace
// parts already received. The complete code is checked again by readCode.
export function partInbox(){
 let id='',count=0,parts=new Map(),length=0
 const reset=()=>{id='';count=length=0;parts.clear()}
 function add(text){
  if(text.length>160000)throw Error('请只粘贴蓝图分享码')
  const next=new Map(parts)
  let tag=id,n=count,size=length
  for(const line of text.trim().split(/\s+/)){
   const m=header.exec(line)
   if(!m)throw Error('请连同 BS- 开头的编号一起粘贴，每段单独一行')
   const [,key,index,total,payload]=m,i=+index
   if(!i||i>+total||+total<2||+total>2400)throw Error('分段编号无效')
   if(tag&&(tag!==key||n!==+total))throw Error('这段来自其他分享码或分段方式，请核对后重试')
   tag=key;n=+total
   if(next.has(i)&&next.get(i)!==payload)throw Error('第 '+i+' 段内容不一致，请清除后重新粘贴')
   if(!next.has(i))size+=payload.length
   if(size>66000)throw Error('分享码过长')
   next.set(i,payload)
  }
  if(next.size===n){
   const code=Array.from({length:n},(_,j)=>next.get(j+1)).join('')
   reset()
   if(verify(code)!==tag)throw Error('分段内容有误，请重新粘贴所有分段')
   return {code}
  }
  id=tag;count=n;parts=next;length=size
  let missing=1
  while(parts.has(missing))missing++
  return {received:parts.size,total:count,missing}
 }
 return {add,reset,pending:()=>!!count}
}
