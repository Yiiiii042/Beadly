// BD2 uses the existing BD1 dye numbers (zero is empty). Each BMP character
// carries 14 bits. The first nibble records the final padding, so truncation
// and extra characters cannot silently become extra zeroes.
const base=0x4e00
export function fromText(text){
 if(text.length<5||text.length>28168)throw Error()
 const padding=(text.charCodeAt(0)-base)>>>10
 const bits=text.length*14-padding
 if(padding>=14||bits%8||bits<64)throw Error()
 const out=new Uint8Array(bits/8)
 let acc=0,n=0,i=0
 for(let j=0;j<text.length;j++){
  const value=text.charCodeAt(j)-base
  if(value<0||value>16383)throw Error()
  acc=(acc<<14)|value;n+=14
  while(n>=8&&i<out.length){n-=8;out[i++]=(acc>>>n)&255}
 }
 if(acc&((1<<n)-1))throw Error()
 return out
}

// Compare the full grid including its blank margins. Exact symmetry only.
export function fold(data,w,h){
 let horizontal=true,vertical=true
 for(let i=0;i<data.length&&(horizontal||vertical);i++){
  const x=i%w,y=(i-x)/w
  if(data[i]!==data[y*w+w-1-x])horizontal=false
  if(data[i]!==data[(h-1-y)*w+x])vertical=false
 }
 const width=horizontal?Math.ceil(w/2):w,height=vertical?Math.ceil(h/2):h
 const cells=new Uint8Array(width*height)
 for(let y=0;y<height;y++)cells.set(data.subarray(y*w,y*w+width),y*width)
 return {cells,width,flags:(horizontal?4:0)|(vertical?8:0)}
}
export function unfold(cells,w,h,flags){
 const width=flags&4?Math.ceil(w/2):w,height=flags&8?Math.ceil(h/2):h
 if(cells.length!==width*height)throw Error()
 const data=new Uint8Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)
  data[y*w+x]=cells[(y<height?y:h-1-y)*width+(x<width?x:w-1-x)]
 return data
}

// A 24-bit binary arithmetic coder. Every probability update uses integer
// counts and identical operations during writing and reading.
function binaryModel(input){
 const decoding=!!input,half=1<<23,quarter=half>>1,mask=2*half-1
 let low=0,high=mask,code=0,pos=0,pending=0,buffer=0,bits=0
 const bytes=[],counts=new Uint16Array(1024).fill(1)
 function read(){
  const v=(input[pos>>3]>>>(7-(pos&7)))&1
  pos++
  return v
 }
 function emit(v){
  buffer=(buffer<<1)|v
  if(++bits===8){bytes.push(buffer);buffer=bits=0}
 }
 function flush(v){
  emit(v)
  while(pending){emit(1-v);pending--}
 }
 if(decoding)for(let i=0;i<24;i++)code=(code<<1)|read()
 function bit(context,value,probability){
  const i=context*2,z=counts[i],o=counts[i+1]
  const split=low+(probability===undefined?Math.floor((high-low+1)*z/(z+o)):Math.floor((high-low+1)*probability/65536))
  const b=decoding?+(code>=split):+value
  if(b)low=split
  else high=split-1
  counts[i+b]+=2
  if(z+o>2048){counts[i]=(counts[i]+1)>>1;counts[i+1]=(counts[i+1]+1)>>1}
  for(;;){
   let offset
   if(high<half)offset=0
   else if(low>=half)offset=half
   else if(low>=quarter&&high<3*quarter)offset=quarter
   else break
   if(decoding)code=((code-offset)<<1)|read()
   else if(offset===quarter)pending++
   else flush(+(offset===half))
   low=(low-offset)<<1;high=((high-offset)<<1)|1
  }
  return b
 }
 function finish(){
  pending++;flush(+(low>=quarter))
  if(bits)emitPadding()
  return Uint8Array.from(bytes)
 }
 function emitPadding(){while(bits)emit(0)}
 return {bit,finish}
}

// Predict a bead from already decoded neighbours. The context depends
// only on their equality pattern, not on the actual palette numbering.
// Use an adaptive binary tree over the local palette for the exceptions.
function scan(data,w,palette,input){
 const model=binaryModel(input),writing=!input
 for(let i=0;i<data.length;i++){
  const x=i%w,left=x?data[i-1]:-1,up=i>=w?data[i-w]:-1
  const corner=x&&i>=w?data[i-w-1]:-1,diagonal=x+1<w&&i>=w?data[i-w+1]:-1
  const context=+(left===up)|((left===corner)<<1)|((up===corner)<<2)|
   ((diagonal===up)<<3)|((x>1&&data[i-2]===left)<<4)|((i>=2*w&&data[i-2*w]===up)<<5)
  const candidates=left===corner?[up,left,diagonal]:[left,up,diagonal]
  let found=false
  for(let j=0;j<3;j++){
   const k=candidates[j]
   if(k<0||candidates.indexOf(k)<j)continue
   if(model.bit(context*3+j,data[i]===k)){
    data[i]=k;found=true;break
   }
  }
  if(found)continue
  const target=writing?palette.indexOf(data[i]):0
  let start=0,end=palette.length
  while(end-start>1){
   const mid=(start+end)>>1
   if(model.bit(192+mid,target>=mid))start=mid
   else end=mid
  }
  data[i]=palette[start]
 }
 return writing?model.finish():data
}
export function encodePattern(data,width){
 const counts=new Uint32Array(256)
 for(const k of data)counts[k]++
 const palette=Uint8Array.from(new Set(data)).sort((a,b)=>counts[b]-counts[a]||a-b)
 const stream=scan(data,width,palette)
 const bytes=new Uint8Array(1+palette.length+stream.length)
 bytes[0]=palette.length;bytes.set(palette,1);bytes.set(stream,1+palette.length)
 return bytes
}
export function decodePattern(bytes,width,size){
 const n=bytes[0]
 if(!n||n+2>bytes.length)throw Error()
 return scan(new Uint8Array(size),width,bytes.subarray(1,1+n),bytes.subarray(1+n))
}

// BD4 learns how often each dye continues at a given kind of edge.
// Mix predictors in log-odds space. Build the tables with fixed arithmetic
// so that decoding the same packet never depends on a device's math library.
const odds=new Uint16Array(513),stretch=new Int16Array(65536)
{
 let ratio=1
 for(let j=0;j<=256;j++){
  const p=Math.max(1,Math.round(65536/(1+ratio)))
  odds[256-j]=p;odds[256+j]=65536-p
  ratio*=1.044273782427414
 }
 let j=0
 for(let i=0;i<65536;i++){
  while(j<512&&odds[j]+odds[j+1]<2*i)j++
  stretch[i]=j-256
 }
}
function predictor(input){
 const stream=binaryModel(input),stats=new Map()
 const mixes=Array.from({length:5},()=>[60,65,36,45,20,24,6]),values=new Int16Array(7)
 function guess(contexts,match){
  const weights=mixes[Math.min(4,Math.floor(contexts[0]/1000000))]
  let sum=0
  for(let j=0;j<contexts.length;j++){
   const count=stats.get(contexts[j])||0
   const ones=count&65535,zeros=count>>>16
   values[j]=stretch[Math.floor(65536*(ones*2+1)/((ones+zeros)*2+2))]
   sum+=weights[j]*values[j]
  }
  const p=odds[Math.max(0,Math.min(512,256+Math.round(sum/256)))]
  const bit=stream.bit(0,match,65536-p)
  for(let j=0;j<contexts.length;j++){
   const id=contexts[j],count=stats.get(id)||0
   const ones=(count&65535)+bit,zeros=(count>>>16)+1-bit
   stats.set(id,ones+zeros>1024?((zeros>>1)<<16)+(ones>>1):(zeros<<16)+ones)
   const delta=Math.round(values[j]*(65536*bit-p)/524288)
   weights[j]=Math.min(512,Math.max(-128,weights[j]+delta))
  }
  return bit
 }
 return {guess,finish:stream.finish}
}

function predictGrid(data,w,palette,input){
 const {guess,finish}=predictor(input)
 const recent=Array.from(palette)
 for(let i=0;i<data.length;i++){
  const x=i%w,l=x?data[i-1]:255,u=i>=w?data[i-w]:255
  const c=x&&i>=w?data[i-w-1]:255,r=x+1<w&&i>=w?data[i-w+1]:255
  const shape=+(l===u)|((l===c)<<1)|((u===c)<<2)|((r===u)<<3)|((l===r)<<4)
  const run=+(x>1&&data[i-2]===l)|((i>=2*w&&data[i-2*w]===u)<<1)
  const list=l===c?[u,l,r,c]:[l,u,r,c]
  let found=false,rank=0
  for(let j=0;j<4;j++){
   const k=list[j]
   if(k===255||list.indexOf(k)<j)continue
   const base=rank*1000000
   if(++rank===palette.length||guess([base+shape,base+100+shape*4+run,base+300+k,
     base+600+k*32+shape,base+10000+l*256+u,base+80000+run,base+81000],data[i]===k)){
    data[i]=k;found=true;break
   }
  }
  if(!found){
   const remaining=recent.filter(k=>!list.includes(k))
   let a=0,b=remaining.length
   const target=input?0:remaining.indexOf(data[i])
   while(b-a>1){
    const m=(a+b)>>1,base=4000000+m*1000000
    if(guess([base,base+1+shape,base+100+l,base+400+u,base+800+l*256+u,base+70000+run,base+71000+rank],target>=m))a=m
    else b=m
   }
   data[i]=remaining[a]
  }
  const pos=recent.indexOf(data[i])
  if(pos>0)recent.unshift(recent.splice(pos,1)[0])
 }
 return input?data:finish()
}

export function encodeEdges(data,width){
 const counts=new Uint32Array(256)
 for(const k of data)counts[k]++
 const palette=Uint8Array.from(new Set(data)).sort((a,b)=>counts[b]-counts[a]||a-b)
 const stream=predictGrid(data,width,palette)
 const result=new Uint8Array(1+palette.length+stream.length)
 result[0]=palette.length;result.set(palette,1);result.set(stream,1+palette.length)
 return result
}
export function decodeEdges(bytes,width,size){
 const n=bytes[0],palette=bytes.subarray(1,n+1)
 if(!n||n>222||n+2>bytes.length||new Set(palette).size!==n||palette.some(k=>k>=222))throw Error()
 return predictGrid(new Uint8Array(size),width,palette,bytes.subarray(n+1))
}

// Try different scan directions without rotating the decoded artwork.
function reorder(cells,w,mode,reverse=false){
 const out=new Uint8Array(cells.length),h=cells.length/w
 for(let i=0;i<cells.length;i++){
  const x=i%w,y=(i-x)/w,v=mode&1?h-1-y:y
  const j=mode&2?x*h+v:v*w+x
  if(reverse)out[i]=cells[j]
  else out[j]=cells[i]
 }
 return out
}
export function edgePacket(raw){
 const [w,h]=raw,{cells,width,flags}=fold(raw.subarray(2),w,h)
 if(cells.length<16||new Set(cells).size>64)return null
 let best
 const modes=cells.length<=10000?[0,1,2,3]:[0,2]
 for(const mode of modes){
  const bytes=encodeEdges(reorder(cells,width,mode),mode&2?cells.length/width:width)
  if(best&&best.length<=bytes.length+3)continue
  best=new Uint8Array(bytes.length+3)
  best.set([mode|flags,w,h]);best.set(bytes,3)
 }
 return best
}
export function readEdges(bytes){
 const [flags,w,h]=bytes
 if(flags>15||!w||!h||w>222||h>222||bytes[3]>64)throw Error()
 const width=flags&4?Math.ceil(w/2):w,height=flags&8?Math.ceil(h/2):h
 const scan=decodeEdges(bytes.subarray(3),flags&2?height:width,width*height)
 return unfold(reorder(scan,width,flags,true),w,h,flags)
}
