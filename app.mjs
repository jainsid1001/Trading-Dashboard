import {rolling,example,validate,simulate,parse,fixture,interpret} from './engine.mjs'
const $=id=>document.getElementById(id), form=$('editor'), field=k=>form.elements.namedItem(k)
const usd=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})
const pct=n=>(100*n).toFixed(2)+'%'
let data,result,spy,config,runs=[],versions=JSON.parse(localStorage.getItem('versions')||'[]')
function safe(fn){
 return async event=>{
  event?.preventDefault()
  try{$('error').textContent='';await fn()}catch(e){$('error').textContent=e.message;$('error').scrollIntoView({block:'nearest'})}
 }
}
function edit(c){
 validate(c)
 for(const k in example)field(k).value=c[k]
 form.oninput()
}
form.oninput=()=>{
 field('days').disabled=field('off').disabled=field('indicator').value==='Always'
 $('error').textContent='Draft changed. Run to update results.'
}
function read(){
 return validate(Object.fromEntries(Object.entries(example).map(([k,v])=>[k,typeof v==='number'?field(k).valueAsNumber:field(k).value])))
}
function list(){
 $('library').replaceChildren(...versions.map(({name},i)=>new Option(name,i)))
 $('library').selectedIndex=versions.length-1
}
$('save').onclick=safe(()=>{
 const name=$('title').value.trim()
 if(!name||versions.some(v=>v.name===name))throw Error('Choose a unique version name')
 const next=[...versions,{name,c:read()}]
 localStorage.setItem('versions',JSON.stringify(next))
 versions=next
 list()
 $('error').textContent='Saved locally in this browser.'
})
$('load').onclick=safe(()=>{
 const v=versions[$('library').selectedIndex]
 if(!v)throw Error('Save a version first')
 edit(v.c)
 $('title').value=v.name+' copy'
})
$('translate').onclick=safe(()=>edit({...read(),...(({days,on,off,frequency,indicator})=>({days,on,off,frequency,indicator}))(interpret($('sentence').value))}))
function download(name,text){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([text]))
 link.download=name
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
$('export').onclick=safe(()=>download('strategy.json',JSON.stringify(read(),null,2)))
function upload(ext,fn){
 const input=document.createElement('input')
 input.type='file'
 input.accept=ext
 input.onchange=safe(async()=>{
  if(input.files[0].size>2000000)throw Error('Maximum file size is 2 MB')
  fn(await input.files[0].text())
 })
 input.click()
}
$('import').onclick=()=>upload('.json',s=>edit(JSON.parse(s)))
$('csv').onclick=()=>upload('.csv',s=>{read();reset(parse(s),false)})
$('demo').onclick=safe(()=>{edit(example);reset(fixture(),true)})
let sourceId
$('registry').onclick=()=>download('runs.json',localStorage.getItem('runs')||'[]')
function reset(rows,demo){
 sourceId=demo?'fixture-v1':crypto.randomUUID()
 data=rows
 runs=[]
 $('source').textContent=demo?'SYNTHETIC • DEMO ONLY':'IMPORTED • UNVERIFIED'
 run()
}
function table(id,rows){
 $(id).replaceChildren(...rows.map(row=>{
  const tr=document.createElement('tr')
  for(const cell of row)tr.insertCell().textContent=cell
  return tr
 }))
}
function run(){
 config=read()
 const c=config
 result=simulate(data,c)
 spy=simulate(data,c,true)
 const p=result.points
 $('notice').textContent='Development only  ·  '+p[0].date+' — '+p.at(-1).date+'  ·  '+p.length+' sessions  ·  Validation and holdout locked'
 const horizons=rolling(p,spy.points)
 table('horizons',horizons.map(r=>[r.span<12?r.span+' mo':r.span/12+' yr',...(r.n?[r.n,r.separate,pct(r.wins),...[r.mean,r.median,r.low,r.high].map(v=>(100*v).toFixed(2))]:['Insufficient history'])]))
 const label=(c.indicator==='Always'?'Fixed '+c.on+'%':c.indicator+' '+c.days+' · '+c.on+'/'+c.off+'%')+' · '+c.frequency+' · '+c.cost+' bp · '+usd(c.capital)
 $('rule').textContent=label
 $('metrics').innerHTML=[['Ending value',usd(result.end)],['Annualized',pct(result.cagr)],['Max drawdown',pct(result.worst)],['CAGR vs SPY',((result.cagr-spy.cagr)*100).toFixed(2)+' pp']].map(([k,v])=>'<div><small>'+k.toUpperCase()+'</small><b>'+v+'</b></div>').join('')
 const summary=(name,r)=>[name,pct(r.end/c.capital-1),pct(r.cagr),pct(r.worst),usd(r.fees),r.trades.length]
 runs=[summary(label,result),...runs.slice(0,9)]
 table('history',[summary('SPY buy & hold',spy),...runs])
 table('ledger',result.trades.slice().reverse().map(t=>[t.date,t.open.toFixed(4),t.amount.toFixed(2),t.charge.toFixed(2)]))
 $('error').textContent=result.trades.length?'':'No trades. Check lookback, schedule and weights.'
 draw()
 const records=JSON.parse(localStorage.getItem('runs')||'[]')
 records.push({time:new Date().toISOString(),sourceId,source:$('source').textContent,config,start:p[0].date,end:p.at(-1).date,count:p.length,engine:1,summary:runs[0],benchmark:summary('SPY',spy)})
 localStorage.setItem('runs',JSON.stringify(records))
}
form.onsubmit=safe(run)
$('download').onclick=()=>download('performance.csv',['source,date,equity,spy,drawdown,cash,units',...result.points.map((p,i)=>[$('source').textContent,p.date,p.equity,spy.points[i].equity,p.drawdown,p.cash,p.units].join(','))].join('\n'))
const canvas=$('chart')
function draw(mouse){
 const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio,ctx=canvas.getContext('2d')
 canvas.width=w*d;canvas.height=h*d;ctx.scale(d,d)
 const color=k=>getComputedStyle(document.body).getPropertyValue('--'+k)
 const key=$('view').value,fmt=key==='equity'?usd:pct
 const lines=[result,spy].map(r=>r.points.map(p=>p[key]))
 const n=lines[0].length
 let lo=Infinity,hi=-Infinity
 for(const line of lines)for(const v of line){lo=Math.min(lo,v);hi=Math.max(hi,v)}
 if(lo===hi)lo-=1
 const x=i=>72+i*(w-95)/(n-1),y=v=>18+(hi-v)*(h-55)/(hi-lo)
 ctx.font='11px system-ui'
 for(let i=0;i<=4;i++){
  const v=lo+i*(hi-lo)/4
  ctx.fillStyle=color('muted');ctx.fillText(fmt(v),0,y(v)+4)
  ctx.fillStyle=color('edge');ctx.fillRect(72,y(v),w-95,1)
 }
 ctx.fillStyle=color('muted')
 for(let i=0;i<=4;i+=w<450?2:1){
  const j=Math.round(i*(n-1)/4)
  ctx.fillText(result.points[j].date.slice(0,7),x(j)-22,h-9)
 }
 const j=mouse==null?n-1:Math.max(0,Math.min(n-1,Math.round((mouse-72)*(n-1)/(w-95))))
 ctx.fillStyle=color('muted');ctx.fillRect(x(j),18,1,h-55)
 for(const i of [1,0]){
  ctx.strokeStyle=ctx.fillStyle=color(i?'green':'blue')
  ctx.lineWidth=i?1.6:2
  ctx.beginPath()
  lines[i].forEach((v,k)=>ctx.lineTo(x(k),y(v)))
  ctx.stroke()
  ctx.beginPath();ctx.arc(x(j),y(lines[i][j]),4,0,2*Math.PI);ctx.fill()
 }
 $('info').textContent=result.points[j].date+'   ·   Strategy '+fmt(lines[0][j])+'   ·   SPY '+fmt(lines[1][j])
}
canvas.onpointermove=e=>draw(e.offsetX)
canvas.onpointerleave=$('view').onchange=window.onresize=()=>draw()
$('theme').onclick=()=>{
 $('theme').textContent=document.body.classList.toggle('light')?'Dark theme':'Light theme'
 draw()
}
list()
edit(example)
reset(fixture(),true)
