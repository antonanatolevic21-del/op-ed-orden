// Route selection is a boolean hint. Destinations are never read from storage.
(()=>{
 const primary='https://ordennom.ru',backup='https://aboba-fallback-7ab5e9.keeperkeeper2003-01e.workers.dev'
 const key='aboba.route.until.v1'
 let until=0,probeAfter=0
 try{until=Math.min(Number(localStorage.getItem(key))||0,Date.now()+900000)}catch{}
 function prefer(alternate){
  if(alternate===(until>Date.now()))return
  until=alternate?Date.now()+900000:0
  probeAfter=Date.now()+120000
  try{localStorage.setItem(key,String(until))}catch{}
 }
 function probe(){
  if(until<=Date.now()||Date.now()<probeAfter)return
  probeAfter=Date.now()+120000
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),2000)
  fetch(primary+'/v1/catalog-preview.snapshot.json',{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:c.signal})
   .then(async r=>{if(r.ok&&(await r.json()).rows?.length)prefer(false)}).catch(()=>{}).finally(()=>clearTimeout(timer))
 }
 globalThis.AbobaFetch=async(input,init={})=>{
  const u=new URL(String(input)),path=u.pathname
  if(u.origin!==primary||u.username||u.password||!/^\/(?:player-marks|aboba-video|v1\/(?:ratings\/mirror|votes\/[\w-]{1,128}|(?:catalog|catalog-preview|rating-aggregates)\.snapshot\.json))$/.test(path))throw Error('Unsupported request')
  if(init.signal?.aborted)throw init.signal.reason
  const alternate=until>Date.now()
  if(alternate)probe()
  const controllers=[new AbortController(),new AbortController()]
  const cancel=()=>controllers.forEach(c=>c.abort())
  init.signal?.addEventListener('abort',cancel,{once:true})
  const write=path==='/v1/ratings/mirror'||(path==='/player-marks'&&Object.hasOwn(JSON.parse(init.body),'marks'))
  let timer,startSecond,firstError
  const second=new Promise(resolve=>{startSecond=resolve})
  const run=async i=>{
   const alt=i?!alternate:alternate
   try{
    const r=await fetch((alt?backup:primary)+path+u.search,{...init,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal:controllers[i].signal})
    if(r.status>=500||r.status===408||r.status===429)throw Object.assign(Error('upstream'),{response:r})
    if(r.ok&&r.status!==204&&path!=='/v1/ratings/mirror'){
     const data=await r.json()
     if(!data||typeof data!=='object'||(path==='/player-marks'&&!Array.isArray(data.marks))||(path==='/aboba-video'&&!data.url)||(path.startsWith('/v1/')&&!Array.isArray(data.rows)))throw Error('bad data')
     return {i,alt,response:{ok:true,status:r.status,json:async()=>data}}
    }
    return {i,alt,response:r}
   }catch(e){if(!i){firstError=e;startSecond()}throw e}
  }
  // Reads race. Mutations use a single route at a time and the same revision on retry.
  const hedge=path.startsWith('/v1/')&&!write&&path!=='/v1/catalog.snapshot.json'?300:2000
  timer=setTimeout(()=>{if(write)controllers[0].abort();startSecond()},hedge)
  try{
   const winner=await Promise.any([run(0),second.then(()=>run(1))])
   controllers[1-winner.i].abort()
   if(winner.response.ok&&(hedge===2000||firstError||winner.i===0))prefer(winner.alt)
   return winner.response
  }catch(e){
   if(init.signal?.aborted)throw init.signal.reason
   const response=firstError?.response||e.errors?.[1]?.response
   if(response)return response
   throw firstError||e
  }finally{clearTimeout(timer);init.signal?.removeEventListener('abort',cancel)}
 }
 globalThis.AbobaUsingBackup=()=>until>Date.now()
})()
