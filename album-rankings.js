// Private rankings. Store references, never snapshots of the catalog or scores.
const categories = {
  performers: ['Топ исполнителей', 'Песня', 'Средняя оценка песен', 'Лучшая песня'],
  directors: ['Топ режиссёров', 'Визуал', 'Средняя оценка визуала', 'Лучший визуал'],
  studios: ['Топ студий', 'Общая оценка', 'Средняя общая оценка', 'Лучшая работа'],
  franchises: ['Топ франшиз', 'Общая оценка', 'Средняя общая оценка', 'Лучшая работа']
}

function element(tag, text, cls) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (cls) node.className = cls
  return node
}
function button(text, fn, label, cls) {
  const el = element('button', text, cls)
  el.type = 'button'
  el.onclick = fn
  if (label) el.setAttribute('aria-label', label)
  return el
}
const fmt = n => Number.isFinite(n) ? n.toLocaleString('ru-RU', {maximumFractionDigits:2}) : '—'
const workTitle = e => [e.sameSongTitle, e.title, e.type, e.year].filter(Boolean).join(' · ')
function placeholder(card) {
  const hue = [...String(card.id)].reduce((n,ch)=>(n*31+ch.codePointAt(0))%360,180)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="hsl('+hue+',64%,42%)"/><stop offset="1" stop-color="#191129"/></linearGradient></defs><rect width="200" height="200" fill="url(#a)"/><circle cx="95" cy="106" r="73" fill="#100f23" fill-opacity=".72"/><g stroke="#fff" fill="none" stroke-opacity=".21"><circle cx="95" cy="106" r="67"/><circle cx="95" cy="106" r="53"/><circle cx="95" cy="106" r="48"/></g><circle cx="95" cy="106" r="27" fill="hsl('+((hue+70)%360)+',85%,74%)"/><circle cx="95" cy="106" r="7" fill="#191129"/><path d="M163 16l5 18 18 5-18 5-5 18-5-18-18-5 18-5z" fill="#ffefdb"/></svg>'
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
}
function guardCover(img,card) {
  if(img.dataset.arGuard===card.id)return
  img.dataset.arGuard=card.id
  const fallback=()=>{img.onerror=null;img.removeAttribute('srcset');img.src=placeholder(card)}
  img.onerror=fallback
  if(!img.getAttribute('src') || (img.complete && !img.naturalWidth))fallback()
}
function squareCover(card,src) {
  const img = element('img',null,'ar-cover')
  img.alt=''
  img.loading='lazy'
  if(src) img.src=src
  guardCover(img,card)
  return img
}
export function summarize(entries, score, chosen) {
  const works = entries.map(entry => ({entry, value:score(entry)}))
    .sort((a,b) => (b.value ?? -1) - (a.value ?? -1))
  const rated = works.filter(w => Number.isFinite(w.value))
  const mean = rated.length ? rated.reduce((s,w) => s+w.value,0)/rated.length : null
  const best = chosen ? works.find(w => w.entry.id === chosen) : works[0]
  return {works, mean, count:rated.length, best}
}

export function mountRankings(panel, progress, score, imageUrl, refresh) {
  const root = element('div',null,'ar')
  panel.querySelector('.oc-entity-hero').after(root)
  const modal = element('dialog',null,'ar ar-dialog')
  document.body.append(modal)
  const year = new Date().getFullYear()
  let key, type, cards, album, max, period = 'all', top = false, editing = false
  let data, order
  function read() {
    const saved = JSON.parse(localStorage.getItem(key) || '{"done":[],"lists":{}}')
    if (!Array.isArray(saved.done) || !saved.lists) throw Error()
    saved.queues ||= {}
    return saved
  }
  function save(fn, target=period) {
    try {
      const state = read()
      const before=JSON.stringify(state)
      message=''
      const list = state.lists[type+'/'+target] ||= []
      fn(state,list)
      const after=JSON.stringify(state)
      localStorage.setItem(key,after)
      if(before!==after)undo={before,after}
      if(period!==target){period=target;modal.close();refresh();return true}
    } catch {
      alert('Не удалось сохранить топ. Проверьте доступ к памяти браузера.')
      return false
    }
    modal.close()
    draw()
    return true
  }
  const queueKey = (p=period) => p==='all' ? type : type+'/'+p
  const doneId = (id,p=period) => p==='all' ? id : JSON.stringify([type,p,id])
  function eligible(c,p=period) {
    return data.done.includes(doneId(c.id,p)) || progress(c,p).complete
  }
  let undo=null, message='', years=false, lookup, pending, selectedRanks
  function entriesFor(c,p) {
    return progress(c).related.filter(e=> (!e.year || Number(e.year)<=year) &&
      (p==='all'||(String(e.year)===String(p)&&['OP','ED'].includes(e.type))))
  }
  function summary(c,id,p=period) {
    return summarize(entriesFor(c,p),e=>score(e,type),id)
  }
  function availableYears(c) {
    return [...new Set(entriesFor(c,'all').filter(e=>e.year>=1900&&['OP','ED'].includes(e.type)).map(e=>String(e.year)))].sort().reverse()
  }
  function priority(c,p) {return c ? summary(c,null,p).mean ?? -1 : -1}
  // Find the least disruptive insertion gap in a manually ordered list.
  function gap(values,v) {
    let best=0,cost=0,min=0
    values.forEach((value,i)=>{
      cost+=value<v?1:-1
      if(cost<=min){min=cost;best=i+1}
    })
    return best
  }
  function suggest(list,c,p) {
    return gap(list.map(r=>priority(lookup.get(r.id),p)),priority(c,p))
  }
  function insertBatch(state,group,withYears,onlyYears=false) {
    const batches=new Map()
    let count=0,annual=0,skips=0
    for(const c of group) {
      const targets=onlyYears?[]:[period]
      if(withYears && period==='all') targets.push(...availableYears(c))
      for(const p of targets) {
        if(!batches.has(p)) batches.set(p,[])
        batches.get(p).push(c)
      }
    }
    for(const [p,items] of batches) {
      const k=type+'/'+p, old=state.lists[k]||[], ids=new Set(old.map(r=>r.id))
      const values=old.map(r=>priority(lookup.get(r.id),p))
      const slots=Array.from({length:old.length+1},()=>[])
      const fresh=[]
      for(const c of items) {
        if(ids.has(c.id)) {continue}
        const v=priority(c,p)
        if(v<0)skips++
        ids.add(c.id)
        fresh.push({id:c.id,v})
        if(p==='all')count++; else annual++
      }
      const q=queueKey(p)
      if(state.queues[q])state.queues[q]=state.queues[q].filter(id=>!ids.has(id))
      if(!fresh.length)continue
      fresh.sort((a,b)=>b.v-a.v)
      for(const {id,v} of fresh)slots[gap(values,v)].push({id,work:'',note:''})
      state.lists[k]=slots.flatMap((rows,i)=>i<old.length?[...rows,old[i]]:rows)
    }
    return [count && 'В общий топ +'+count,annual && 'В годовые +'+annual,skips && 'Без оценки · '+skips].filter(Boolean).join(' · ') || 'Все уже в топе'
  }
  function yearSwitch(box){
    const label=element('label',null,'ar-confirm ar-year-switch')
    box.type='checkbox'
    box.setAttribute('role','switch')
    box.checked=years
    label.append(box,element('span','Также в топы по годам'))
    return label
  }
  function annualToggle(){
    const box=element('input')
    const label=yearSwitch(box)
    if(period!=='all')label.style.display='none'
    box.onchange=()=>{
      const focused=document.activeElement===box
      years=box.checked
      draw()
      if(focused)root.querySelector('.ar-year-switch input')?.focus({preventScroll:true})
    }
    return label
  }
  function enqueue(c){
    const mark=!eligible(c)
    const dates=period==='all'?availableYears(c):[]
    const choices=[]
    const add=()=>save(state=>{
      const targets=[period,...choices.filter(box=>box.checked).map(box=>box.value)]
      const added=[]
      for(const p of targets){
        if(state.lists[type+'/'+p]?.some(row=>row.id===c.id))continue
        const ids=state.queues[queueKey(p)] ||= []
        if(ids.includes(c.id))continue
        ids.push(c.id)
        const id=doneId(c.id,p)
        if(mark&&!state.done.includes(id))state.done.push(id)
        added.push(p==='all'?'за всё время':p)
      }
      message=c.value+' · в кандидатах · '+added.join(', ')
    })
    if(!mark&&!dates.length)return add()
    const heading=element('h3',null,'ar-editor-heading')
    heading.append(squareCover(c,imageUrl(c.image)),c.value)
    modal.replaceChildren(heading,element('p',period==='all'?'В кандидаты за всё время':'В кандидаты за '+period+' год'))
    if(mark)modal.append(element('p','Оценены не все треки. Завершить оценивание вручную?'))
    if(dates.length){
      const all=element('input')
      all.type='checkbox'
      const label=element('label',null,'ar-confirm')
      label.append(all,'Также добавить за каждый год')
      const options=element('div',null,'ar-flex')
      options.style.cssText='max-height:30vh;overflow:auto;padding:10px 0'
      for(const y of dates){
        const box=element('input')
        box.type='checkbox'
        box.value=y
        const ranked=data.lists[type+'/'+y]?.some(row=>row.id===c.id)
        const queued=data.queues[queueKey(y)]?.includes(c.id)
        if(ranked||queued)box.disabled=box.checked=true
        else choices.push(box)
        const row=element('label',null,'ar-confirm')
        row.append(box,y+(ranked?' · в топе':queued?' · в кандидатах':''))
        options.append(row)
        box.onchange=()=>{
          all.checked=choices.every(item=>item.checked)
          all.indeterminate=!all.checked&&choices.some(item=>item.checked)
        }
      }
      all.disabled=!choices.length
      all.onchange=()=>{for(const box of choices)box.checked=all.checked}
      modal.append(label,element('small','Или выберите отдельные годы'),options)
    }
    const actions=element('div',null,'ar-flex ar-finish')
    actions.append(button('Отмена',()=>modal.close()),button(mark?'Завершить и в кандидаты':'Добавить в кандидаты',add,null,'ar-primary'))
    modal.removeAttribute('aria-labelledby')
    modal.setAttribute('aria-label',c.value)
    modal.append(actions)
    modal.showModal()
  }
  function displayBatch(group) {
    const box=element('div',null,'ar-batch')
    const full=group.filter(c=>progress(c,period).complete).sort((a,b)=>a.value.localeCompare(b.value,'ru'))
    const ready=full.filter(c=>priority(c,period)>=0)
    const n=full.filter(c=>!selectedRanks.has(c.id)).length
    const add=button('Добавить всех в топ · '+n,()=>save(state=>{
      message=insertBatch(state,full,years)
    }),null,'ar-primary')
    add.disabled=!full.length||(!n&&!years)
    const line=element('div',null,'ar-flex')
    const summary=element('div',null,'ar-total')
    summary.append(element('strong','Полностью оценены · '+full.length),
      element('small',[period==='all'?'Вся категория, без фильтров':'Все альбомы за '+period+' год', full.length>n && 'В топе · '+(full.length-n),full.length>ready.length && 'Без оценки · '+(full.length-ready.length)].filter(Boolean).join(' · ')))
    line.append(summary,annualToggle(),add)
    box.append(line)
    if(years && period==='all'){
      const available=[...new Set(full.flatMap(availableYears))].sort()
      box.append(element('small','Годы релизов · '+(available.join(', ')||'нет')+'. Существующие места сохранятся.'))
    }
    if(pending.length)box.append(button('Открыть кандидатов · '+pending.length,()=>{top=true;draw()},null,'ar-open-candidates'))
    root.append(box)
  }
  function displayQueue() {
    if(!pending.length)return
    const box=element('div',null,'ar-batch ar-candidates')
    const head=element('div',null,'ar-flex')
    head.append(element('h3','Кандидаты в топ · '+pending.length),annualToggle(),
      button('Расставить всех по средней',()=>save(state=>{message=insertBatch(state,pending,years)}),null,'ar-primary'))
    box.append(head)
    const list=data.lists[type+'/'+period]||[]
    for(const c of pending){
      const line=element('div',null,'ar-candidate')
      const mean=priority(c,period)
      const identity=element('div')
      identity.append(element('strong',c.value),element('small',mean<0?'Нет оценки':'Средняя '+fmt(mean)+' / '+max))
      line.append(squareCover(c,imageUrl(c.image)),identity,
        button('На место № '+(suggest(list,c,period)+1),()=>showEditor(null,[c])),
        removeButton(c,null,'ar-dismiss'))
      box.append(line)
    }
    root.append(box)
  }
  function status(){
    if(!undo&&!message)return
    const bar=element('div',null,'ar-flex ar-status')
    bar.setAttribute('role','status')
    bar.append(element('span',message||'Изменения сохранены'))
    if(!top&&!album)bar.append(button('Открыть топ',()=>{top=true;draw()}))
    if(undo)bar.append(button('Отменить',()=>{
      if(localStorage.getItem(key)===undo.after) {
        localStorage.setItem(key,undo.before)
        message='Последнее действие отменено'
      }else message='Список уже изменён в другой вкладке'
      undo=null;draw()
    }))
    root.append(bar)
  }
  const grid = panel.querySelector('#oc-entity-grid')
  function removeEntry(c,target){
    save((state,list)=>{
      if(target===null){
        state.queues[queueKey()]=(state.queues[queueKey()]||[]).filter(id=>id!==c.id)
        message=c.value+' · убрано из кандидатов'
      }else{
        const index=list.findIndex(r=>r.id===c.id)
        if(index>=0)list.splice(index,1)
        message=c.value+' · убрано из '+(target==='all'?'общего топа':'топа за '+target+' год')
      }
    },target??period)
  }
  function removeButton(c,target,cls,full=false){
    const label=target===null?'Убрать из кандидатов':target==='all'?'Убрать из общего топа':'Убрать из топа за '+target+' год'
    const btn=button(full?label:cls==='ar-row-remove'?'Убрать':'×',event=>{
      event.preventDefault()
      event.stopPropagation()
      removeEntry(c,target)
    },label+' · '+c.value,cls)
    btn.title=label
    return btn
  }
  function albumRemoval(c,full=false){
    if(selectedRanks.has(c.id))return removeButton(c,period,'ar-card-remove',full)
    if(pending.some(r=>r.id===c.id))return removeButton(c,null,'ar-card-remove',full)
    return null
  }
  function cardButton(c) {
    const rank = selectedRanks.get(c.id) ?? -1
    const inQueue=pending.some(item=>item.id===c.id)
    const label=rank>=0?'★ В топе · № '+(rank+1):inQueue?'✓ В кандидатах':'+ В кандидаты'
    return button(label, event=>{
      event.preventDefault()
      event.stopPropagation()
      if(rank>=0)showEditor(data.lists[type+'/'+period][rank],[c])
      else if(inQueue&&!album){top=true;draw()}
      else if(inQueue)showEditor(null,[c])
      else enqueue(c)
    },label+' · '+c.value,'ar-card-action'+(rank<0&&!inQueue?'':' ar-ranked'))
  }
  function decorate() {
    const lookup=new Map((cards||[]).map(c=>[c.id,c]))
    for(const node of grid.querySelectorAll('[data-entity-open]')) {
      const previous=node.querySelector('.ar-card-action')
      const c=lookup.get(node.dataset.entityOpen)
      const cover=node.querySelector('.oc-entity-cover')
      if(c && cover){
        const img=cover.querySelector('img')
        if(img)guardCover(img,c)
        else cover.replaceChildren(squareCover(c,imageUrl(c.image)))
      }
      const oldRemove=node.querySelector('.ar-card-remove')
      if(!key || !data || !c || c.type!==type) { previous?.remove(); oldRemove?.remove(); continue }
      const remove=albumRemoval(c)
      if(!remove)oldRemove?.remove()
      else if(!oldRemove)node.append(remove)
      else if(remove.title!==oldRemove.title || remove.ariaLabel!==oldRemove.ariaLabel)oldRemove.replaceWith(remove)
      const next=cardButton(c)
      if(!previous) node.append(next)
      else if(previous.getAttribute('aria-label')!==next.getAttribute('aria-label')) previous.replaceWith(next)
    }
  }
  new MutationObserver(decorate).observe(grid,{subtree:true,childList:true})
  function showEditor(item, options) {
    const [title,,,bestLabel] = categories[type]
    const form = element('form')
    const who = element('select')
    const work = element('select')
    const note = element('textarea')
    const when = element('select')
    const place = element('select')
    const mark = element('input')
    mark.type='checkbox'
    const confirm=element('label',null,'ar-confirm')
    confirm.append(mark,'Я закончил оценивать альбом')
    when.add(new Option('За всё время','all'))
    const also=element('input')
    const yearly=yearSwitch(also)
    const hint=element('small')
    function resetPeriods(){
      when.length=1
      const c=options.find(c=>c.id===who.value)
      for(const y of availableYears(c))when.add(new Option(y,y))
      when.value=period
      when.disabled=period!=='all'
      if(!when.value)when.value='all'
    }
    note.maxLength=220
    note.rows=2
    note.placeholder='Чем запомнилась эта работа?'
    for(const c of options) who.add(new Option(c.value,c.id))
    who.disabled=options.length===1
    const heading=element('h3',null,'ar-editor-heading')
    heading.id='ar-heading'
    modal.setAttribute('aria-labelledby',heading.id)
    modal.removeAttribute('aria-label')
    form.append(heading)
    const auto=element('small',null,'ar-automatic')
    for (const [label,input] of [['Альбом',who],['Период',when],['Место',place],[bestLabel,work],['Мой комментарий',note]]) {
      const field=element('label',label)
      field.append(input)
      if(input===when || input===place)field.className='ar-half'
      if(input===work)field.append(auto)
      if(input===who && who.disabled)field.hidden=true
      form.append(field)
    }
    const actions=element('div',null,'ar-flex')
    const remove=button('Убрать из топа',()=>removeEntry(lookup.get(who.value),when.value),null,'ar-remove')
    const submit=element('button','Добавить в топ','ar-primary')
    submit.type='submit'
    actions.append(remove,button('Отмена',()=>modal.close()),submit)
    form.append(yearly,hint,confirm,actions)
    function fill(){
      const card=options.find(c=>c.id===who.value)
      heading.replaceChildren(squareCover(card,imageUrl(card.image)),who.disabled?card.value:title)
      const list=data.lists[type+'/'+when.value]||[]
      const index=list.findIndex(r=>r.id===card.id)
      item=list[index]
      remove.hidden=!item
      submit.textContent=item?'Сохранить':'Добавить в топ'
      place.replaceChildren()
      for(let i=0;i<list.length+(item?0:1);i++) place.add(new Option('№ '+(i+1),String(i)))
      place.value=String(item?index:suggest(list,card,when.value))
      yearly.hidden=when.value!=='all'
      hint.textContent=yearly.hidden?'':'Доступные годы · '+(availableYears(card).join(', ')||'нет')
      note.value=item?.note||''
      const {works}=summary(card,null,when.value)
      work.replaceChildren(new Option('Автоматически по оценке',''))
      for(const {entry,value} of works) work.add(new Option(fmt(value)+' · '+workTitle(entry),entry.id))
      if(item?.work && works.some(w=>w.entry.id===item.work)) work.value=item.work
      auto.textContent=works.length?workTitle(works[0].entry)+' · '+fmt(works[0].value):''
      work.onchange=()=>{auto.hidden=!!work.value}
      work.onchange()
      confirm.hidden=!!item||eligible(card,when.value)
      mark.required=!confirm.hidden
      mark.checked=false
    }
    resetPeriods()
    who.onchange=()=>{resetPeriods();fill()}
    when.onchange=fill
    fill()
    form.onsubmit=event=>{
      event.preventDefault()
      save((state,list)=>{
        const id=who.value
        if(mark.required && mark.checked && !state.done.includes(doneId(id,when.value))) state.done.push(doneId(id,when.value))
        const i=list.findIndex(r=>r.id===id)
        if(i>=0) list.splice(i,1)
        list.splice(Number(place.value),0,{id,work:work.value,note:note.value.trim()})
        const q=queueKey(when.value)
        if(state.queues[q])state.queues[q]=state.queues[q].filter(k=>k!==id)
        if(when.value==='all'){
          if(also.checked)insertBatch(state,[lookup.get(id)],true,true)
        }
      },when.value)
    }
    modal.replaceChildren(form)
    modal.showModal()
  }
  function moveTo(id,pos){
    save((state,list)=>{
      const from=list.findIndex(r=>r.id===id)
      if(from<0)return
      const [row]=list.splice(from,1)
      list.splice(Math.max(0,Math.min(list.length,pos)),0,row)
    })
  }
  function handle(row,card,i,visible){
    const grip=button('⠿',()=>{},'Перетащить '+card.value,'ar-grip')
    grip.onpointerdown=e=>{
      if(e.button!==0)return
      e.preventDefault()
      grip.setPointerCapture(e.pointerId)
      let y=e.clientY,target=i,frame
      const rows=[...root.querySelectorAll('.ar-row')]
      row.classList.add('ar-moving')
      function tick(){
        if(!grip.isConnected)return
        const dy=y<65?-12:y>innerHeight-65?12:0
        if(dy)window.scrollBy(0,dy)
        rows[target]?.classList.remove('ar-before','ar-after')
        target=rows.filter((el,j)=>{
          const r=el.getBoundingClientRect()
          return j!==i&&y>r.top+r.height/2
        }).length
        if(target!==i)rows[target].classList.add(target<i?'ar-before':'ar-after')
        frame=requestAnimationFrame(tick)
      }
      tick()
      grip.onpointermove=ev=>{y=ev.clientY}
      const finish=ev=>{
        cancelAnimationFrame(frame)
        row.classList.remove('ar-moving')
        rows[target]?.classList.remove('ar-before','ar-after')
        grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null
        if(ev.type==='pointerup'&&target!==i)moveTo(card.id,order.indexOf(visible[target]))
      }
      grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish
    }
    const input=element('input',null,'ar-index')
    input.type='number';input.min=1;input.max=visible.length;input.value=i+1
    input.setAttribute('aria-label','Место '+card.value)
    input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
    input.onchange=()=>{
      if(input.value&&input.checkValidity())moveTo(card.id,order.indexOf(visible[Number(input.value)-1]))
      else input.value=i+1
    }
    const rank=element('div',null,'ar-rank')
    rank.append(grip,input)
    return rank
  }
  function renderRow(card,item,i,visible) {
    const [,metric,meanLabel,bestLabel] = categories[type]
    const {mean,count,best,works} = summary(card,item.work)
    const row = element('article',null,'ar-row')
    const src = card.image || best?.entry.image || best?.entry.fallbackImage
    const image = squareCover(card,imageUrl(src))
    const name = element('div',null,'ar-name')
    name.append(element('h3',card.value),element('small',meanLabel),
      element('b',fmt(mean)+(count?' / '+max:'')),element('span',' · '+count+' из '+works.length))
    if (!eligible(card)) name.append(element('small','Есть неоценённые работы'))
    const choice = element('div',null,'ar-choice')
    choice.append(element('small','★ '+bestLabel),element('strong',best?workTitle(best.entry):'Выберите другую работу'),
      element('b',metric+'  '+fmt(best?.value)+(Number.isFinite(best?.value)?' / '+max:'')))
    if (item.note) choice.append(element('p',item.note))
    const actions = element('div',null,'ar-actions')
    if (editing) for (const delta of [-1,1]) {
      const other = visible[i+delta]
      const move = button(delta<0?'↑':'↓',()=>save((state,list)=>{
        const a=list.findIndex(r=>r.id===card.id), b=list.findIndex(r=>r.id===other.id)
        if (a>=0 && b>=0) [list[a],list[b]]=[list[b],list[a]]
      }),(delta<0?'Поднять ':'Опустить ')+card.value)
      move.disabled = !other
      actions.append(move)
    }
    actions.append(button('Выбор',()=>showEditor(item,[card]),'Мой выбор · '+card.value))
    actions.append(removeButton(card,period,'ar-row-remove'))
    row.append(editing?handle(row,card,i,visible):element('div',String(i+1).padStart(2,'0'),'ar-rank'),image,name,choice,actions)
    return row
  }
  function draw() {
    root.replaceChildren()
    panel.classList.toggle('ar-open',Boolean(key && top && !album))
    const categoryCards=cards.filter(c=>c.type===type)
    const group=period==='all'?categoryCards:categoryCards.filter(c=>entriesFor(c,period).length)
    const select=element('select')
    select.setAttribute('aria-label','Год выпуска')
    select.style.width='auto'
    select.add(new Option('За всё время','all'))
    const dates=new Set([year,...categoryCards.flatMap(availableYears).map(Number)])
    if(period!=='all')dates.add(Number(period))
    for(const y of [...dates].sort((a,b)=>b-a))select.add(new Option(y+' год',String(y)))
    select.value=period
    select.onchange=()=>{
      period=select.value
      message='';undo=null;years=false;editing=false
      refresh()
    }
    root.append(select)
    if (!key) { decorate(); return }
    try {
      data = read()
      order = data.lists[type+'/'+period] || []
      if (!Array.isArray(order)) throw Error()
    } catch {
      panel.classList.remove('ar-open')
      root.textContent = 'Для личных топов нужен доступ к памяти браузера.'
      return
    }
    lookup=new Map(group.map(c=>[c.id,c]))
    selectedRanks=new Map((data.lists[type+'/'+period]||[]).map((r,i)=>[r.id,i]))
    pending=(data.queues[queueKey()]||[]).map(id=>lookup.get(id)).filter(Boolean)
    decorate()
    if (album) {
      const bar = element('div',null,'ar-flex')
      const label = element('label')
      const check = element('input')
      check.type = 'checkbox'
      check.disabled = progress(album,period).complete
      check.checked = eligible(album)
      check.onchange = () => {
        if (!save(state=>{
          state.done = state.done.filter(id=>id!==doneId(album.id))
          if (check.checked) state.done.push(doneId(album.id))
        })) check.checked = !check.checked
      }
      label.append(check,check.disabled?'Все треки оценены':'Я закончил оценивать')
      bar.append(select)
      if(period!=='all'&&!entriesFor(album,period).length){root.append(bar);return}
      bar.append(label)
      bar.append(cardButton(album))
      const remove=albumRemoval(album,true)
      if(remove)bar.append(remove)
      root.append(bar)
      status()
      return
    }
    const tabs = element('div',null,'ar-tabs')
    for (const mode of [false,true]) {
      const tab = button(mode?'Топ':'Альбомы',()=>{top=mode;draw()})
      tab.setAttribute('aria-pressed',String(mode===top))
      tabs.append(tab)
    }
    tabs.append(select)
    root.append(tabs)
    status()
    if(!top){displayBatch(group);return}
    displayQueue()
    const tools = element('div',null,'ar-flex')
    const grouped = group
    const byId = new Map(grouped.map(c=>[c.id,c]))
    const visible = order.filter(item=>byId.has(item.id))
    const selected = new Set(order.map(item=>item.id))
    const options = grouped.filter(c=>!selected.has(c.id) && eligible(c) && entriesFor(c,period).length)
      .sort((a,b)=>a.value.localeCompare(b.value,'ru'))
    const add = button('+ Добавить',()=>showEditor(null,options),null,'ar-primary')
    add.disabled = !options.length
    tools.append(element('h3',categories[type][0]),button(editing?'Готово':'Изменить',()=>{editing=!editing;draw()}),add)
    root.append(tools)
    if (!visible.length) root.append(element('p',options.length?'Список пока пуст. Добавьте первый альбом.':'Оцените все треки или отметьте «Я закончил оценивать» внутри альбома.'))
    visible.forEach((item,i)=>root.append(renderRow(byId.get(item.id),item,i,visible)))
    root.append(element('small','В среднем учитываются только выставленные оценки за выбранный период. У каждого года свой список и выбор работы. Топы сохраняются в этом браузере.'))
  }
  window.addEventListener('storage',e=>{
    if (key && (!e.key || e.key===key)) {modal.close();draw()}
  })
  return (owner,category,all,active,scale)=>{
    const next = owner && 'aboba.rankings.v1.'+owner
    if (next!==key || category!==type || active?.id!==album?.id) {
      modal.close()
      if(next!==key)period='all'
      if (next!==key || category!==type) {undo=null;message='';years=false}
      top=false
      editing=false
    }
    key=next
    type=category
    cards=all
    album=active
    max=scale
    draw()
    return period
  }
}
