export const example={indicator:'SMA',days:100,frequency:'Monthly',on:100,off:0,cost:5,capital:100000}
export function validate(c){
 if(!['SMA','Momentum','Always'].includes(c.indicator)||!['Daily','Weekly','Monthly'].includes(c.frequency))throw Error('Unsupported rule or schedule')
 for(const [key,min,max] of [['days',1,500],['on',0,100],['off',0,100],['cost',0,500],['capital',1,1e10]])
  if(!Number.isInteger(c[key])||c[key]<min||c[key]>max)throw Error(key+' must be an integer from '+min+' to '+max)
 return c
}
export function interpret(s){
 const m=/^if SPY above (\d+) day SMA invest (\d+)% else (\d+)% (daily|weekly|monthly)$/i.exec(s.trim())
 if(!m)throw Error('Use the displayed sentence format. Other conditions need manual selection.')
 return validate({...example,days:+m[1],on:+m[2],off:+m[3],frequency:m[4][0].toUpperCase()+m[4].slice(1).toLowerCase()})
}
export function parse(text){
 const [head,...lines]=text.trim().split(/\r?\n/)
 if(head.trim()!=='date,open,close'||lines.length<8)throw Error('Expected date,open,close and at least eight sessions')
 let last=''
 return lines.map((line,i)=>{
  const [date,o,c,...rest]=line.split(',')
  if(rest.length||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<=last||![o,c].every(x=>Number.isFinite(+x)&&+x>0))throw Error('Invalid price, date or sequence at row '+(i+2))
  last=date
  return {date,open:+o,close:+c}
 })
}
export function fixture(){
 let seed=37,p=100,t=Date.UTC(2014,0,1)
 const rand=()=> (seed=seed*16807%2147483647)/2147483647-.5
 return Array.from({length:4200},(_,i)=>{
  while([0,6].includes(new Date(t).getUTCDay()))t+=86400000
  const date=new Date(t).toISOString().slice(0,10)
  t+=86400000
  const open=p*(1+rand()*.012)
  p=open*(1.00035+Math.sin(i/97)*.001+rand()*.031)
  return {date,open,close:p}
 })
}
function period(date,f){
 if(f==='Weekly')return Math.floor((Date.parse(date)/86400000+3)/7)
 return date.slice(0,f==='Monthly'?7:10)
}
export function simulate(data,c,benchmark=false){
 validate(c)
 const fee=c.cost/10000,trades=[],points=[]
 let cash=c.capital,units=0,peak=cash,worst=0,fees=0
 for(let i=0;i<Math.floor(data.length/2);i++){
  const {date,open,close}=data[i],prev=data[i-1]
  let weight=null
  if(benchmark||c.indicator==='Always'){
   if(!i)weight=benchmark?1:c.on/100
   else if(!benchmark&&period(date,c.frequency)!==period(prev.date,c.frequency))weight=c.on/100
  }else if(i>c.days&&period(date,c.frequency)!==period(prev.date,c.frequency)){
   const reference=c.indicator==='Momentum'?data[i-1-c.days].close:data.slice(i-c.days,i).reduce((v,r)=>v+r.close,0)/c.days
   weight=(prev.close>reference?c.on:c.off)/100
  }
  if(weight!==null){
   const value=units*open, gap=(cash+value)*weight-value
   const amount=gap/(1+Math.sign(gap)*weight*fee)
   if(Math.abs(amount)>1e-8){
    const charge=Math.abs(amount)*fee
    units+=amount/open
    cash-=amount+charge
    fees+=charge
    trades.push({date,open,amount,charge})
   }
  }
  const equity=cash+units*close
  peak=Math.max(peak,equity)
  const drawdown=equity/peak-1
  worst=Math.min(worst,drawdown)
  points.push({date,equity,drawdown,cash,units})
 }
 const end=points.at(-1).equity,years=(Date.parse(points.at(-1).date)-Date.parse(points[0].date)+86400000)/31557600000
 return {points,trades,end,worst,fees,cagr:(end/c.capital)**(1/years)-1}
}

// Compare close-to-close changes in ongoing portfolios, without resetting positions.
export function rolling(a,b){
 const months=new Map()
 a.forEach(({date},i)=>{
  const key=12*Number(date.slice(0,4))+Number(date.slice(5,7))
  if(!months.has(key))months.set(key,i)
 })
 return [1,3,6,12,24,36,60,84,120,180,240,300,360].map(span=>{
  const excess=[]
  let separate=0,next=0
  for(const [month,i] of months){
   const j=months.get(month+span)
   if(j===undefined)continue
   excess.push(a[j].equity/a[i].equity-b[j].equity/b[i].equity)
   if(i>=next){separate++;next=j}
  }
  const n=excess.length
  if(!n)return {span,n}
  excess.sort((x,y)=>x-y)
  return {span,n,separate,wins:excess.filter(x=>x>0).length/n,
   mean:excess.reduce((x,y)=>x+y,0)/n,median:(excess[Math.floor(n/2)]+excess[Math.floor((n-1)/2)])/2,
   low:excess[0],high:excess.at(-1)}
 })
}
