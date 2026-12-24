// A deterministic discrete palette fit. A centre is always a real dye.
// Compress the observations to at most one group per nearest dye. Count
// colour evidence before denoising, independently of both cleanup sliders.
export function fitDyes(points,nearest,keys,limit,labs,metric,features,ink,weight){
 const groups=new Map()
 for(let i=0;i<points.length;i++){
  const k=nearest[i]
  if(!k)continue
  if(!groups.has(k))groups.set(k,{n:0,mass:0,sum:[0,0,0]})
  const g=groups.get(k),p=points[i]
  const importance=weight[i]*(features[i]?(ink[i]?4:2.7):1)
  g.n++;g.mass+=importance
  for(let c=0;c<3;c++)g.sum[c]+=importance*p[c]
 }
 if(groups.size<=limit)return nearest
 const candidates=keys.map(k=>labs[k]),m=candidates.length
 // Slightly compress large region weights so several similar ramps do
 // not crowd out a small, distinctive accent. Score the original colour
 // as well as its snapped representative to keep pure flat fills stable.
 // In flat illustrations one or two small colours may carry all of the
 // chromatic contrast. Scale their influence down on busy photographs.
 const scarcity=Math.min(1,2*limit/groups.size)**3
 const rows=[]
 for(const [k,g] of groups){
  const mean=g.sum.map(x=>x/g.mass)
  const accent=Math.min(1,Math.hypot(mean[1],mean[2])/.12)
  const bonus=scarcity*accent*Math.min(1,(g.mass-g.n)/1.6)*Math.max(0,10-g.n)
  const mass=g.mass/g.n**.18+bonus
  const row=Float64Array.from(candidates,q=>mass*(.84*metric(mean,q)+.16*metric(labs[k],q)))
  rows.push(row)
 }
 const n=rows.length,best=new Float64Array(n).fill(Infinity)
 const selected=[],used=new Uint8Array(m)
 // Greedy marginal distortion reduction over all eligible MARD dyes.
 for(let j=0;j<limit;j++){
  let pick=-1,min=Infinity
  for(let c=0;c<m;c++)if(!used[c]){
   let loss=0
   for(let i=0;i<n;i++)loss+=Math.min(best[i],rows[i][c])
   if(loss<min){pick=c;min=loss}
  }
  if(pick<0)break
  used[pick]=1;selected.push(pick)
  for(let i=0;i<n;i++)best[i]=Math.min(best[i],rows[i][pick])
 }
 // Evaluate all one-dye swaps in O(groups × dyes) per iteration. The
 // runner-up matters only for a group losing its current favourite.
 const second=new Float64Array(n),owner=new Int32Array(n),extra=new Float64Array(limit)
 for(let step=0;step<limit;step++){
  best.fill(Infinity);second.fill(Infinity)
  for(let i=0;i<n;i++)for(let j=0;j<selected.length;j++){
   const loss=rows[i][selected[j]]
   if(loss<best[i]){second[i]=best[i];best[i]=loss;owner[i]=j}
   else if(loss<second[i])second[i]=loss
  }
  let swap=-1,slot=-1,delta=-1e-10
  for(let c=0;c<m;c++)if(!used[c]){
   extra.fill(0)
   let change=0
   for(let i=0;i<n;i++){
    const v=rows[i][c],keep=Math.min(v,best[i])
    change+=keep-best[i]
    extra[owner[i]]+=Math.min(v,second[i])-keep
   }
   for(let j=0;j<selected.length;j++)if(change+extra[j]<delta){
    delta=change+extra[j];slot=j;swap=c
   }
  }
  if(swap<0)break
  used[selected[slot]]=0;used[swap]=1;selected[slot]=swap
 }
 // Hard projection per original observation, without random dithering.
 return points.map(p=>{
  if(!p)return ''
  let best=Infinity,dye=''
  for(const c of selected){
   const cost=metric(p,candidates[c])
   if(cost<best){best=cost;dye=keys[c]}
  }
  return dye
 })
}

// One spatial prior for ambiguous dye choices. Compute a local softmax
// over only observed candidates, with a separate off switch (noise=0).
// A continuous colour boundary weakens the vote across it. Hard-project
// again, retaining the original in ties, so no mixed or dithered dyes.
export function resolveTies(raw,w,h,points,labs,metric,level,locked,fixed){
 const out=raw.slice()
 for(let i=0;i<raw.length;i++){
  const k=raw[i],p=points[i]
  if(!k||locked[i]||fixed[i])continue
  const primary=metric(p,labs[k])
  if(primary<.00015)continue
  const x=i%w,y=(i-x)/w,support=new Map()
  let same=0
  for(let v=Math.max(y-1,0);v<=Math.min(y+1,h-1);v++)
  for(let u=Math.max(x-1,0);u<=Math.min(x+1,w-1);u++){
   const j=v*w+u,q=raw[j]
   if(!q||j===i)continue
   if(k===q)same++
   const s=(x===u||y===v?1:.7)/(1+metric(p,points[j])/.012)
   support.set(q,s+(support.get(q)||0))
  }
  if(same>=2)continue
  const temp=Math.min(.014,primary)*[0,.55,1,1.35][level]
  let best=1+(support.get(k)||0)
  for(const [q,s] of support){
   if(q===k||s<.85||Math.abs(labs[q][0]-labs[k][0])>.24)continue
   // Common normaliser cancels in argmax.
   const score=Math.exp((primary-metric(p,labs[q]))/temp)*(1+s)
   if(score>best){best=score;out[i]=q}
  }
 }
 return out
}
