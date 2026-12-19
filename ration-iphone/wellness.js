/* Standalone local journal. No dependencies, network requests or access to the food diary. */
(function (root) {
  'use strict';
  const KEY = 'ration-wellness-v1', FORMAT = 'ration.wellness', MAX = 18000;
  const fields = { kg:['Вес','кг',700], waist:['Талия','см',400], hip:['Бёдра','см',400], chest:['Грудь','см',400], arm:['Плечо','см',160], thigh:['Бедро','см',200] };
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const pad = x => String(x).padStart(2,'0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const dateOK = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= '1900-01-01' && d <= '2199-12-31' && iso(new Date(d+'T12:00:00'))===d;
  const offset = (d,n) => {const t=new Date(d+'T12:00:00');t.setDate(t.getDate()+n);return iso(t);};
  const clean = () => ({ format:FORMAT, version:1, goal:null, entries:[] });
  const inRange = (v, max, integer=false) => typeof v==='number' && Number.isFinite(v) && v>0 && v<=max && (integer ? Number.isInteger(v) : Math.abs(v*10-Math.round(v*10)) < 0.000001);
  function validate(s) {
    if (!s || s.format!==FORMAT || s.version!==1 || !(s.goal===null || inRange(s.goal,20000,true)) || !Array.isArray(s.entries) || s.entries.length>MAX) throw Error('Файл не является резервной копией этого журнала.');
    const ids=new Set(), marks=new Set();
    const entries=s.entries.map(e => {
      if (!e || typeof e.id!=='string' || !/^[\w-]{1,80}$/.test(e.id) || ids.has(e.id) || !dateOK(e.date)) throw Error('В копии есть повреждённая или повторяющаяся запись.');
      ids.add(e.id); const a={id:e.id,date:e.date,kind:e.kind};
      if(e.kind==='water' && inRange(e.ml,20000,true)) return {...a,ml:e.ml};
      if(e.kind==='workout' && typeof e.title==='string' && e.title.trim() && e.title.length<=80 && inRange(e.min,1440,true)) return {...a,title:e.title.trim(),min:e.min};
      if(e.kind==='measure' && own(fields,e.field) && inRange(e.value,fields[e.field][2]) && !marks.has(e.date+':'+e.field)) {marks.add(e.date+':'+e.field);return {...a,field:e.field,value:e.value};}
      throw Error('В копии есть недопустимое значение.');
    });
    return {format:FORMAT,version:1,goal:s.goal,entries};
  }
  function stats(s, end, period=7) {
    if(!dateOK(end)||![7,30].includes(period))throw Error('Неверный период.');
    const days=Array.from({length:period},(_,i)=>({date:offset(end,i-period+1),ml:0,min:0,workouts:0,kg:null,measurements:0})); const ix=new Map(days.map(d=>[d.date,d]));
    for (const e of s.entries) {const d=ix.get(e.date);if(!d) continue;if(e.kind==='water')d.ml+=e.ml;else if(e.kind==='workout'){d.min+=e.min;d.workouts++;}else{d.measurements++;if(e.field==='kg')d.kg=e.value;}}
    const weights=days.filter(d=>d.kg!==null).map(d=>d.kg);
    return {days,water:days.reduce((a,b)=>a+b.ml,0),waterDays:days.filter(d=>d.ml>0).length,minutes:days.reduce((a,b)=>a+b.min,0),workouts:days.reduce((a,b)=>a+b.workouts,0),weights,delta:weights.length>=2?Math.round((weights[weights.length-1]-weights[0])*10)/10:null};
  }
  if(typeof module==='object' && module.exports) module.exports={clean,validate,stats,dateOK,offset};
  if(!root || !root.document) return;
  const doc=root.document, nf=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}), fmt=n=>nf.format(n), frd=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short'}), fd=d=>frd.format(new Date(d+'T12:00:00'));
  const dayFmt=new Intl.DateTimeFormat('ru-RU',{weekday:'short'}), weekday=d=>dayFmt.format(new Date(d+'T12:00:00'));
  const esc=x=>String(x).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const uid=()=>root.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const read=()=>{const text=root.localStorage.getItem(KEY);return text===null?clean():validate(JSON.parse(text));};
  let dialog,tab='water',period=7,nutrition=null,date,who,epoch=0,proposed=null, removal=null,beforeImport=null,readError=false,viewId=0;
  const names={water:'Вода',measure:'Замеры',workout:'Спорт',stats:'Обзор'};
  const symbols={water:'<path d="M12 2C10 5 5 10 5 15a7 7 0 0 0 14 0c0-5-5-10-7-13Z"/><path d="M9 15a3 3 0 0 0 3 3"/>',measure:'<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M7 10a7 7 0 0 1 10 0M12 13l3-4"/>',workout:'<path d="m4 10 6 6m4-8 6 6M2 12l6 6m8-12 6 6m-15 3 8-8"/>',stats:'<path d="M3 19h18M6 15v-4m6 4V5m6 10V8"/>'};
  const icon=t=>`<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[t]}</svg>`;
  const btn=(act,text,cl='')=>`<button type="button" class="rw-btn ${cl}" data-rw="${act}">${text}</button>`;
  const input=(key,label,attrs)=>`<label class="rw-lab">${label}<input required name="${key}" ${attrs}></label>`;
  const number=(max,v='')=>`type="number" inputmode="numeric" min="1" max="${max}" step="1" value="${esc(v)}"`;
  const submit=(text)=>`<button type="submit" class="rw-btn rw-primary">${text}</button>`;
  const empty=t=>`<p class="rw-empty">${t}</p>`;
  function transient(){++epoch;proposed=null;removal=null;beforeImport=null;}
  function message(t){const el=dialog?.querySelector('[data-rw-status]');if(el) el.textContent=t;}
  function write(change,t) {try {const s=read();change(s);const safe=validate(s);root.localStorage.setItem(KEY,JSON.stringify(safe)); transient(); render(t);return true;}catch(e){message('Не сохранено. '+(e.message||'Проверьте свободное место в браузере.'));return false;}}
  function rows(list,title='Записи за день') {return `<section class="rw-card"><h3>${title}</h3>${list.length?`<ul class="rw-list">${list.slice().reverse().map(e=>{const desc=e.kind==='water'?`Вода · ${fmt(e.ml)} мл`:e.kind==='measure'?`${fields[e.field][0]} · ${fmt(e.value)} ${fields[e.field][1]}`:`${esc(e.title)} · ${fmt(e.min)} мин`;return `<li><span>${desc}</span><button type="button" class="rw-del" data-del="${esc(e.id)}" aria-label="Удалить запись: ${desc}">Удалить</button></li>`;}).join('')}</ul>`:empty('За этот день записей нет.')}${removal?`<div class="rw-notice" role="group" aria-label="Подтверждение удаления"><p>Удалить выбранную запись?</p>${btn('undo','Оставить')}${btn('remove','Удалить запись','rw-danger')}</div>`:''}</section>`;}
  function water(s,day){const list=day.filter(e=>e.kind==='water'), total=list.reduce((a,e)=>a+e.ml,0);
    return `<section class="rw-hero rw-aqua"><span class="rw-kicker">${icon('water')} ВОДА ЗА ДЕНЬ</span><strong>${fmt(total)} <small>мл</small></strong><p>${s.goal?`Ваша цель · ${fmt(s.goal)} мл`:'Личная цель пока не задана'}</p>${s.goal?`<progress value="${Math.min(total,s.goal)}" max="${s.goal}" aria-label="Выполнение цели воды"></progress>`:''}</section><section class="rw-card"><h3>Добавить воду</h3><div class="rw-pills">${[150,250,500].map(v=>btn('water'+v,`+${v} мл`)).join('')}</div><form data-form="water" class="rw-form">${input('ml','Свой объём, мл',number(20000))}${submit('Добавить')}</form></section><details class="rw-card"><summary>Личная цель воды</summary><form data-form="goal" class="rw-form">${input('goal','Объём на день, мл',number(20000,s.goal??''))}${submit('Сохранить')}</form>${s.goal?btn('clear-goal','Убрать цель'):''}</details>${rows(list)}`;
  }
  function measure(day){const list=day.filter(e=>e.kind==='measure');return `<section class="rw-hero"><span class="rw-kicker">${icon('measure')} ЗАМЕРЫ</span><h3>Вес и объёмы</h3><p>Одна запись для каждого показателя на выбранную дату. Повторный ввод обновляет её.</p></section><form data-form="measure" class="rw-card"><label class="rw-lab">Показатель<select name="field">${Object.keys(fields).map(k=>`<option value="${k}">${fields[k][0]}, ${fields[k][1]}</option>`).join('')}</select></label><div class="rw-form">${input('v','Значение','type="text" inputmode="decimal" maxlength="8" autocomplete="off" placeholder="Например, 74,5"')}${submit('Сохранить')}</div></form>${rows(list)}`;}
  function workout(day){const list=day.filter(e=>e.kind==='workout');return `<section class="rw-hero rw-peach"><span class="rw-kicker">${icon('workout')} АКТИВНОСТЬ</span><h3>Тренировки</h3><p>Запишите занятие и время. Калории из дневника не вычитаются.</p></section><form data-form="workout" class="rw-card">${input('title','Занятие','type="text" maxlength="80" autocomplete="off" placeholder="Например, прогулка"')}<div class="rw-form">${input('min','Длительность, мин',number(1440))}${submit('Добавить')}</div></form>${rows(list)}`;}
  // Host-provided canonical totals, read-only. Missing days never become zero days.
  function nutritionReport(days,provider){
    const out={count:0,sums:{kcal:0,p:0,f:0,c:0},by:new Map()};if(!provider)return out;
    for(const d of days){let item;try{item=provider(d.date);}catch(_){continue;}if(!item||!Object.keys(out.sums).every(k=>typeof item[k]==='number'&&Number.isFinite(item[k])&&item[k]>=0))continue;out.by.set(d.date,item);out.count++;for(const k of Object.keys(out.sums))out.sums[k]+=item[k];}return out;
  }
  function report(s){const r=stats(s,date,period), food=nutritionReport(r.days,nutrition), last=r.weights.at(-1), delta=r.delta===null?'Нужно два взвешивания':`${r.delta>0?'+':''}${fmt(r.delta)} кг за период`, box=(l,v,h)=>`<div><span>${l}</span><strong>${v}</strong><small>${h}</small></div>`;
    return `<section class="rw-hero"><span class="rw-kicker">${icon('stats')} СВОДКА ЗА ${period} ДНЕЙ</span><h3>${fd(r.days[0].date)} – ${fd(date)}</h3><p>Период заканчивается выбранной датой.</p><div class="rw-pills rw-period" aria-label="Длина периода">${[7,30].map(n=>`<button type="button" data-rw="period${n}" aria-pressed="${period===n}">${n} дней</button>`).join('')}</div></section><section class="rw-grid">${box('Вода',`${fmt(r.water)} мл`,r.waterDays?`Среднее: ${fmt(r.water/r.waterDays)} мл за ${r.waterDays} дн. с записью`:'Дней с записями: 0')}${box('Тренировки',`${fmt(r.minutes)} мин`,`Занятий: ${r.workouts}`)}${box('Последний вес',last!==undefined?`${fmt(last)} кг`:'Нет записи',delta)}</section>${nutrition?`<section class="rw-card"><h3>Питание · среднее за день</h3>${food.count?`<p><b>${fmt(Math.round(food.sums.kcal/food.count))} ккал</b> · Б ${fmt(food.sums.p/food.count)} г · Ж ${fmt(food.sums.f/food.count)} г · У ${fmt(food.sums.c/food.count)} г</p><p>Дней с записями: ${food.count} из ${period}. Пустые дни не учтены.</p>`:empty('За период нет записанных приёмов пищи.')}</section>`:''}<section class="rw-card"><h3>По дням</h3><table class="rw-table"><thead><tr><th>Дата</th><th>Вода, мл</th><th>Спорт, мин</th><th>Вес, кг</th>${nutrition?'<th>ккал</th>':''}</tr></thead><tbody>${r.days.map(d=>`<tr><th>${weekday(d.date)} ${d.date.slice(8)}</th><td>${d.ml?fmt(d.ml):'—'}</td><td>${d.min?fmt(d.min):'—'}</td><td>${d.kg===null?'—':fmt(d.kg)}</td>${nutrition?`<td>${food.by.has(d.date)?fmt(food.by.get(d.date).kcal):'—'}</td>`:''}</tr>`).join('')}</tbody></table></section><div class="rw-pills rw-print-control">${btn('print','Печать / сохранить PDF')}</div><details class="rw-card" ${proposed?'open':''}><summary>Копия журнала</summary><p>Вода, замеры, тренировки и цель хранятся в этом браузере. Журнал еды сохраняется отдельно. Автосинхронизации с часами и напоминаний нет.</p><div class="rw-pills">${btn('export','Скачать JSON')}${btn('import','Открыть копию')}</div><input hidden type="file" accept=".json,application/json" data-file>${proposed?`<div class="rw-notice"><p>В копии: ${proposed.entries.length} записей. В этом браузере: ${s.entries.length}. Заменить только журнал воды, замеров и спорта?</p>${btn('cancel-import','Отмена')}${btn('confirm-import','Заменить журнал','rw-danger')}</div>`:''}</details>`;
  }
  function render(status='') {
    const active=doc.activeElement, key=active && (active.dataset.rw||active.dataset.tab), scroll=dialog.querySelector('.rw-scroll')?.scrollTop||0; let body,prevId=viewId++;
    try {const s=read(), day=s.entries.filter(e=>e.date===date);readError=false;body=tab==='water'?water(s,day):tab==='measure'?measure(day):tab==='workout'?workout(day):report(s);}catch(_){readError=true;body='<section class="rw-notice">Не удалось прочитать локальный журнал. Изменения заблокированы, существующие записи не удалены.</section>';}
    dialog.innerHTML=`<div class="rw-head"><div><span class="rw-kicker">РАЦИОН · ЛИЧНЫЙ ЖУРНАЛ</span><h2 id="rw-title">Журнал и замеры</h2></div><button type="button" class="rw-x" data-rw="close" aria-label="Закрыть журнал">×</button></div><div class="rw-date"><button type="button" data-rw="prev" aria-label="Предыдущий день" ${date==='1900-01-01'?'disabled':''}>‹</button><input type="date" aria-label="Дата журнала" min="1900-01-01" max="2199-12-31" value="${date}"><button type="button" data-rw="next" aria-label="Следующий день" ${date==='2199-12-31'?'disabled':''}>›</button></div><div class="rw-nav" role="group" aria-label="Раздел журнала">${Object.keys(names).map(k=>`<button type="button" data-tab="${k}" aria-pressed="${tab===k}">${icon(k)}${names[k]}</button>`).join('')}</div><div class="rw-scroll" data-rw-view="${prevId}">${body}<div class="rw-status" role="status" aria-live="polite" data-rw-status></div></div>`;
    const panel=dialog.querySelector('.rw-scroll');panel.scrollTop=scroll;if(key) Array.from(dialog.querySelectorAll('[data-rw],[data-tab]')).find(el=>(el.dataset.rw||el.dataset.tab)===key)?.focus({preventScroll:true});if(status)message(status);
  }
  function jump(d){if(!dateOK(d))return;transient();date=d;render();}
  function ensure(){if(dialog) return;dialog=doc.createElement('dialog');dialog.id='ration-wellness';dialog.setAttribute('aria-labelledby','rw-title');doc.body.append(dialog);
    root.addEventListener('afterprint',()=>doc.documentElement.classList.remove('rw-printing'));
    dialog.addEventListener('close',()=>{if(dialog.open)return;doc.documentElement.classList.remove('rw-printing');nutrition=null;transient();who?.isConnected && who.focus({preventScroll:true});who=null;});
    dialog.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b) return;const a=b.dataset.rw;
      if(a==='close'){dialog.close();return;}if(b.dataset.tab && own(names,b.dataset.tab)){tab=b.dataset.tab;transient();render();dialog.querySelector('.rw-scroll').scrollTop=0;return;}if(a==='prev'||a==='next'){jump(offset(date,a==='next'?1:-1));return;}if(readError)return;
      if(b.dataset.del){transient();removal=b.dataset.del;render();const n=dialog.querySelector('.rw-notice');n?.scrollIntoView({block:'nearest'});n?.querySelector('button')?.focus({preventScroll:true});return;}
      if(a==='undo'||a==='cancel-import'){transient();render('Отменено.');return;}
      if(a==='remove' && removal){const id=removal;write(s=>{s.entries=s.entries.filter(e=>e.id!==id);},'Запись удалена.');return;}
      if(a==='clear-goal'){write(s=>s.goal=null,'Личная цель убрана.');return;}
      if(['water150','water250','water500'].includes(a)){const ml=Number(a.slice(5));write(s=>s.entries.push({date,id:uid(),kind:'water',ml}),`Добавлено: ${ml} мл.`);return;}
      if(a==='period7'||a==='period30'){period=Number(a.slice(6));transient();render();dialog.querySelector('.rw-scroll').scrollTop=0;return;}
      if(a==='print' && tab==='stats'){try{doc.documentElement.classList.add('rw-printing');root.print();}catch(_){message('Печать не поддерживается этим браузером.');}return;}
      if(a==='export'){try {const url=URL.createObjectURL(new Blob([JSON.stringify(read(),null,2)],{type:'application/json'})),ln=doc.createElement('a');ln.href=url;ln.download=`ration-wellness-${date}.json`;dialog.append(ln);ln.click();ln.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);message('Подготовлен файл JSON.');}catch(_){message('Не удалось подготовить копию.');}return;}
      if(a==='import'){dialog.querySelector('[data-file]').click();return;}
      if(a==='confirm-import' && proposed){const candidate=proposed,orig=beforeImport;write(s=>{if(JSON.stringify(s)!==orig)throw Error('Журнал изменился. Откройте копию заново.');s.goal=candidate.goal;s.entries=candidate.entries;},'Копия восстановлена.');}
    });
    dialog.addEventListener('change',async ev=>{if(ev.target.type==='date'){jump(ev.target.value);return;}if(!ev.target.hasAttribute('data-file'))return;
      const file=ev.target.files?.[0];transient();if(!file)return;const ticket=epoch;try {if(file.size>5*1024*1024)throw Error('Файл больше 5 МБ.');const content=await file.text();if(ticket!==epoch||!dialog.open)return;const candidate=validate(JSON.parse(content));const original=JSON.stringify(read());proposed=candidate;beforeImport=original;render();dialog.querySelector('[data-rw="cancel-import"]')?.focus();}catch(e){if(ticket===epoch && dialog.open){ev.target.value='';message('Копия не открыта. '+(e instanceof SyntaxError?'Некорректный JSON.':e.message));}}
    });
    dialog.addEventListener('submit',ev=>{const f=ev.target;ev.preventDefault();if(readError || !f.dataset.form || !f.reportValidity())return;
      const get=k=>String(new FormData(f).get(k)??'').trim(),asNum=k=>Number(get(k).replace(',','.')), bad=()=>message('Проверьте значение. Запись не изменена.');
      if(f.dataset.form==='water'){const ml=asNum('ml');if(!inRange(ml,20000,true))return bad();write(s=>s.entries.push({date,id:uid(),kind:'water',ml}),`Добавлено: ${ml} мл.`);}
      else if(f.dataset.form==='goal'){const g=asNum('goal');if(!inRange(g,20000,true))return bad();write(s=>s.goal=g,'Цель сохранена.');}
      else if(f.dataset.form==='workout'){const title=get('title'),min=asNum('min');if(!title||title.length>80||!inRange(min,1440,true))return bad();write(s=>s.entries.push({date,id:uid(),kind:'workout',title,min}),'Тренировка добавлена.');}
      else if(f.dataset.form==='measure'){const field=get('field'),v=asNum('v');if(!own(fields,field)||!/^\d{1,3}([.,]\d)?$/.test(get('v'))||!inRange(v,fields[field][2]))return bad();write(s=>{const found=s.entries.find(e=>e.kind==='measure'&&e.field===field&&e.date===date);if(found)found.value=v;else s.entries.push({date,id:uid(),kind:'measure',field,value:v});},'Замер сохранён.');}
    });
    root.addEventListener('storage',e=>{if(dialog.open && (e.key===KEY||e.key===null)){transient(); render('Журнал обновлён в другой вкладке.');}});
  }
  function open(opts={}){ensure();transient();period=7;nutrition=typeof opts?.nutrition==='function'?opts.nutrition:null;date=dateOK(opts?.date)?opts.date:iso(new Date());tab=own(names,opts?.tab)?opts.tab:'water';if(!dialog.open){who=doc.activeElement;render();dialog.showModal();dialog.querySelector('[data-rw="close"]').focus({preventScroll:true});}else render();dialog.querySelector('.rw-scroll').scrollTop=0;}
  root.RationWellness=Object.freeze({open,close:()=>dialog?.open&&dialog.close(),snapshot:()=>read(),validateSnapshot:validate});
})(typeof window==='undefined'?undefined:window);
