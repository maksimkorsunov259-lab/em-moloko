import {imapSteps,recipeSource} from './recipes.js';
import {KEY,clone,initialData,localDate,emptyDaily,targets,routeBlock,hasSymptoms,evaluateProgress,validateRecordInput,validDate,pieceFractions} from './core.js';
import {load,save,initialCollection,activeDiary,addPatient,removePatient,parseArchive,restorePauses} from './storage.js';
const VERSION='1.2.20',BUILD='4b84c7a8c883';
const root=document.getElementById('em-demo'),el=id=>root.querySelector('#em-'+id),all=q=>[...root.querySelectorAll(q)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unit=r=>({piece:'шт.',g:'г',ml:'мл'}[r.unit]);
const dateLabel=d=>validDate(d)?new Date(d+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'не указан';
const names={pending:'Наблюдение продолжается',none:'Наблюдение завершено без симптомов',skin:'Сыпь / зуд / отёк',gut:'Желудочно-кишечные симптомы',other:'Другие симптомы',danger:'Опасные признаки'};
const diagnoses={nonige:'Лёгкая / среднетяжёлая не-IgE АБКМ',ige:'IgE-опосредованная АБКМ',fpies:'FPIES',severe:'Другая тяжёлая не-IgE форма',unknown:'Диагноз ещё не уточнён'};
const protocols={imap:'Молочная лестница iMAP (6 ступеней)',individual:'Индивидуальное ведение в клинике'};
const assets={icon:'./assets/family-512.png',photo:'./assets/author.png',qr:'./assets/taplink-qr.png'};
all('[data-em-author]').forEach(host=>host.append(el('author-template').content.cloneNode(true)));
all('[data-em-asset]').forEach(img=>img.src=assets[img.dataset.emAsset]);
let collection,data,readOnly=false,busy=false,importSequence=0,dirty=false,view='today',editing=null,selectedStep=0,selectedDay=localDate(),recipeIndex=0,recipeReturn='recipes',guideReturn='today',beforeAbout='today',pendingImport=null,deferredInstall=null,registration=null,updateRequested=false;
try{collection=load(localStorage);data=activeDiary(collection);}catch{collection=initialCollection();data=activeDiary(collection);readOnly=true;storageError('Не удалось прочитать сохранённый дневник. Данные не перезаписаны. Откройте «Данные и установка», сохраните исходную копию и восстановите исправную резервную копию.');}
selectedStep=data.plan.current;
function notice(text){el('status').textContent=text;el('status').hidden=!text;}
function storageError(text){el('storage-error').textContent=text;el('storage-error').hidden=!text;FamilyData.syncStorage?.();}
async function commitCollection(change){
 if(readOnly){storageError('Сохранение отключено, чтобы не перезаписать непрочитанные дневники. Сохраните исходную копию в разделе «Данные и установка».');return false;}
 if(busy){notice('Дождитесь завершения сохранения.');return false;}
 busy=true;el('patient-select').disabled=true;
 try{
  const previous=collection,next=clone(collection);change(next);
  const run=()=>{collection=save(localStorage,previous,next);data=activeDiary(collection);};
  if(navigator.locks)await navigator.locks.request(KEY,run);else run();
  storageError('');return true;
 }catch(e){storageError(e.message||'Не удалось сохранить данные.');return false;}
 finally{busy=false;renderHeader();access();}
}
async function commit(change){
 const id=collection.activeId;
 return commitCollection(next=>{const diary=next.patients.find(p=>p.id===id).diary;change(diary);diary.revision++;diary.updatedAt=new Date().toISOString();});
}
function patientLabel(patient,index){
 const {profile,records}=patient.diary;
 if(profile.name.trim())return profile.name;
 return records.length||profile.dob ? `Пациент ${index+1}` : 'Новый пациент';
}
function currentPatientName(){return patientLabel(collection.patients.find(p=>p.id===collection.activeId),collection.patients.findIndex(p=>p.id===collection.activeId));}
function clearImport(){pendingImport=null;importSequence++;el('import-preview').hidden=true;el('import-file').value='';}
function activatePatient(){
 editing=null;selectedStep=data.plan.current;selectedDay=localDate();recipeIndex=data.plan.current;recipeReturn='recipes';guideReturn='today';beforeAbout='today';dirty=false;clearImport();
 el('read-guide').checked=false;el('guide-done').disabled=true;
 el('new-patient-name').value='';el('new-patient-dob').value='';
 renderDiary();show(data.guideRead?'today':'profile',{force:true});
}
function canLeavePatient(){return !busy&&(!dirty||confirm('Есть несохранённые изменения. Сменить пациента без сохранения этих изменений?'));}
let patientDialogOrigin='today';
const patientsDialog=FamilyPatients.create({
  accent:'#895122',
  getPatients:()=>collection.patients.map((p,i)=>({id:p.id,name:patientLabel(p,i),details:[p.diary.profile.dob?'Дата рождения: '+FamilyCalendar.birthDate(p.diary.profile.dob):'Дата рождения не указана','Записей: '+p.diary.records.length],active:p.id===collection.activeId})),
  onChoose:async id=>{if(readOnly||busy)return false;await selectPatient(id);return collection.activeId===id;},
  onEdit:async id=>{if(readOnly||busy)return false;if(collection.activeId===id&&view==='profile')return true;await selectPatient(id,'profile');return collection.activeId===id&&view==='profile';},
  onDelete:id=>deletePatient(id,'modal'),
  onAdd:()=>{if(readOnly||busy)return false;if(view!=='newPatient')show('newPatient');return view==='newPatient';},
});
async function selectPatient(id,next=null){
 if(id===collection.activeId){if(next&&!busy&&!readOnly)show(next);return;}
 if(!canLeavePatient()){renderHeader();return;}
 if(await commitCollection(next=>{if(!next.patients.some(p=>p.id===id))throw Error('Пациент не найден. Обновите страницу.');next.activeId=id;})){activatePatient();if(next)show(next,{force:true});else notice('Выбран пациент: '+currentPatientName()+'.');}
}
const block=()=>routeBlock(data.plan);
const hold=()=>block()||(data.paused?'Маршрут на паузе. Возобновление согласуйте с врачом.':'');
const progress=()=>evaluateProgress(data);
function todayDaily(){return data.daily.date===localDate()?data.daily:emptyDaily();}
function access(){all('[data-view="record"]').forEach(b=>b.disabled=Boolean(block())||readOnly);el('save-record').disabled=Boolean(block())||readOnly;all('[data-view="symptom"]').forEach(b=>b.disabled=readOnly);el('save-event').disabled=readOnly;el('save-questions').disabled=readOnly;}
function renderHeader(){
 root.querySelector('[data-family-empty]').hidden=readOnly||data.records.length>0;
 el('profile-button').textContent='Изменить профиль';
 el('patient-select').innerHTML=collection.patients.map((patient,index)=>`<option value="${esc(patient.id)}">${esc(patientLabel(patient,index))}${patient.diary.profile.dob?', '+FamilyCalendar.birthDate(patient.diary.profile.dob):''}</option>`).join('');
 el('patient-select').value=collection.activeId;el('patient-select').disabled=readOnly||busy;
 el('add-patient').disabled=readOnly||busy;el('delete-patient').disabled=readOnly||busy;
 el('export-patient').disabled=readOnly||busy;FamilyData.refresh(collection.patients.length,currentPatientName(),collection.patients.map((p,i)=>({id:p.id,label:patientLabel(p,i)+(p.diary.profile.dob?', '+FamilyCalendar.birthDate(p.diary.profile.dob):'')})),collection.activeId);FamilyData.syncStorage?.();
}
function renderDaily(){const d=todayDaily();const labels={well:'Ребёнок здоров; кожа, живот и стул без обострения',asthma:'Нет признаков обострения астмы / бронхообструкции',changes:'Нет новых изменений, требующих обсуждения с врачом',prepared:'Продукт, порция, время наблюдения и план помощи подготовлены'};el('daily-checks').innerHTML=Object.entries(labels).map(([k,v])=>`<label class="em-check"><input type="checkbox" data-daily="${k}" ${d[k]?'checked':''}><span>${v}</span></label>`).join('');el('daily-result').textContent=Object.keys(labels).every(k=>d[k])?'Чек-лист заполнен. Дальнейшие действия — по плану врача.':'Если пункт не выполнен или есть сомнение, отложите приём / повышение дозы и уточните действия.';}
function renderHome(){
 el('today-label').textContent=new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',weekday:'long'});
 const s=imapSteps[data.plan.current],h=hold();el('home-hold').textContent=h;el('home-hold').hidden=!h;el('current-step').textContent=h?'Домашний маршрут не активен':`Ступень ${data.plan.current+1} из 6`;el('current-name').textContent=h?'Нужна консультация аллерголога':s.name;el('current-protocol').textContent=protocols[data.plan.protocol];el('current-dose').hidden=Boolean(h);el('current-dose').textContent='Цель: '+s.portion;el('current-recipe').hidden=Boolean(block());const art=el('current-art');art.hidden=Boolean(h);el('current-body').classList.toggle('em-current-no-art',Boolean(h));art.dataset.step=String(data.plan.current);art.setAttribute('aria-label',s.name);art.style.backgroundPosition=[['0%','0%'],['50%','0%'],['100%','0%'],['0%','100%'],['50%','100%'],['100%','100%']][data.plan.current].join(' ');renderDaily();
 const dates=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return localDate(d);});
 el('week').innerHTML=dates.map(d=>{const rr=data.records.filter(r=>!r.voided&&r.date===d),status=rr.some(hasSymptoms)?'symptom':rr.some(r=>r.kind==='intake'&&(r.symptom==='pending'||Date.parse(r.at)+r.observeHours*3600000>Date.now()))?'pending':rr.some(r=>r.kind==='intake')?'ok':rr.length?'skip':'empty';const label={symptom:'симптомы',pending:'наблюдение',ok:'завершено без симптомов',skip:'пропуск',empty:'нет записи'}[status];return FamilyCalendar.dayButton(d, selectedDay, status, label);}).join('');
 renderDayDetail();
}
function renderDayDetail(){
 const rr=data.records.filter(r=>!r.voided&&r.date===selectedDay);el('day-detail').textContent=FamilyCalendar.detailDate(selectedDay)+': '+(rr.length?rr.map(r=>r.kind==='skip'?'пропуск':r.kind==='symptom'?'симптом: '+names[r.symptom]:r.amount+' '+unit(r)+', '+names[r.symptom]).join('; '):'нет записи');
}
function renderLadder(){el('ladder-caption').textContent='Молочная лестница iMAP для коровьего молока (6 ступеней)';el('ladder-hold').textContent=hold();el('ladder-hold').hidden=!hold();el('ladder-list').innerHTML=block()?'':imapSteps.map((s,i)=>`<button type="button" data-step="${i}" class="em-step" aria-pressed="${selectedStep===i}"><span class="em-step-num">${i+1}</span><span><strong>${s.name}</strong><small>${s.portion}${i===data.plan.current?' (текущая ступень)':''}</small></span><span aria-hidden="true">›</span></button>`).join('');const s=imapSteps[selectedStep];el('step-detail').innerHTML=block()?'<h3>Домашняя лестница отключена</h3><p>Обсудите обследование и условия введения с аллергологом-иммунологом.</p>':`<p class="em-eyebrow">Ступень ${selectedStep+1}</p><h3>${s.name}</h3><p><strong>Целевая порция: ${s.portion}</strong></p><p class="em-note">${s.note}</p><button type="button" data-recipe="${selectedStep}" class="em-link">Продукт и приготовление</button><p class="em-small">Просмотр карточки не меняет текущую ступень.</p>`;}
function renderProgress(){const p=progress();el('progress-status').textContent=p.title;el('progress-status').className='em-notice '+(p.ready?'em-success':'');el('progress-count').hidden=Boolean(block());el('progress-count').innerHTML=`<h3>${p.count} из 3</h3><p class="em-note">Полная порция: ${imapSteps[data.plan.current].portion}. Завершённые наблюдения в текущем периоде.</p>`;el('progress-list').innerHTML=p.rows.map(r=>`<p class="em-note">${r.ok?'✓':'○'} ${esc(r.text)}</p>`).join('');el('review').textContent=data.question?'Вопрос добавлен в отчёт':'Добавить вопрос о переходе в отчёт';}
function renderRecipes(){el('recipe-list').innerHTML=imapSteps.map((s,i)=>`<button type="button" data-recipe="${i}" class="em-step"><span class="em-step-num">${i+1}</span><span><strong>${s.name}</strong><small>${s.portion}</small></span><span aria-hidden="true">›</span></button>`).join('');}
function renderRecipe(){const s=imapSteps[recipeIndex];el('recipe-content').innerHTML=`<p class="em-eyebrow">Молочная лестница iMAP, ступень ${recipeIndex+1}</p><h2>${s.name}</h2><div class="em-notice">Целевая порция: ${s.portion}</div>${s.ingredients?`<div class="em-card"><h3>Состав</h3><p>${s.ingredients}</p><h3>Приготовление</h3><p>${s.method}</p></div><p class="em-note">Содержит коровье молоко и пшеницу. Проверьте переносимость остальных ингредиентов. Перед приготовлением сверьте полную карточку источника; варианты замен самостоятельно не выбирайте.</p><a href="${recipeSource}#page=${s.page}" target="_blank" rel="noopener noreferrer">Полная карточка Allergy UK (стр. ${s.page})</a>`:''}<p class="em-note">${s.note}</p><p class="em-small">Карточка носит справочный характер. Начало и увеличение порции согласуйте с врачом.</p>`;}
function entry(r,print=false){if(r.kind==='symptom')return `<article class="em-entry ${r.voided?'em-voided':''}"><div class="em-row"><strong>${dateLabel(r.date)} ${esc(r.time)}</strong><span class="em-pill">Симптом</span></div><p>${names[r.symptom]}</p><p class="em-small">${r.voided?'Исключена как ошибочная. ':''}Без привязки к конкретному приёму. Причина симптома не установлена дневником.</p>${r.treatment?'<p>Помощь: '+esc(r.treatment)+'</p>':''}${r.note?'<p>'+esc(r.note)+'</p>':''}${!print?`<div class="em-actions"><button type="button" data-edit="${esc(r.id)}" class="em-link" ${readOnly?'disabled':''}>Дополнить запись</button><button type="button" data-void="${esc(r.id)}" class="em-link" ${readOnly?'disabled':''}>${r.voided?'Вернуть в историю':'Исключить ошибочную запись'}</button></div>`:''}</article>`;return `<article class="em-entry ${r.voided?'em-voided':''}"><div class="em-row"><strong>${dateLabel(r.date)} ${esc(r.time)}</strong><span class="em-pill">${r.kind==='skip'?'Пропуск':r.amount+' '+unit(r)}</span></div><p>${imapSteps[r.step].name}, ступень ${r.step+1}</p><p class="em-small">Период ${r.revision}${r.revision!==data.plan.revision?', прежние условия':''}, ${r.kind==='skip'?'Пропуск':r.phase==='buildup'?'Наращивание — не входит в счётчик':'Полная порция после наращивания'}</p><p>${r.voided?'Исключена из подсчёта. ':''}${r.kind==='skip'?esc(r.reason):names[r.symptom]}</p>${r.kind==='intake'?`<p class="em-small">Наблюдение: ${r.observeHours} ч, цель ${r.target} ${unit(r)}${r.recipeMatch?'':', рецепт / продукт отличался'}</p>`:''}${r.onset?'<p>Начало симптомов: '+esc(r.onset)+'</p>':''}${r.treatment?'<p>Помощь: '+esc(r.treatment)+'</p>':''}${r.note?'<p>'+esc(r.note)+'</p>':''}${!print?`<div class="em-actions"><button type="button" data-edit="${esc(r.id)}" class="em-link" ${block()||readOnly?'disabled':''}>Дополнить запись</button><button type="button" data-void="${esc(r.id)}" class="em-link">${r.voided?'Вернуть в подсчёт':'Исключить ошибочную запись'}</button></div>`:''}</article>`;}
function renderDiary(){const sorted=[...data.records].sort((a,b)=>b.at.localeCompare(a.at));el('entries').innerHTML=(block()?`<div class="em-notice em-alert">${esc(block())} История доступна для просмотра.</div>`:'')+(sorted.length?sorted.map(r=>entry(r)).join(''):'<p class="em-empty">Записей пока нет. Можно отметить приём или пропуск либо сохранить отдельное наблюдение о симптомах.</p>');el('report-log').innerHTML=sorted.map(r=>entry(r,true)).join('');el('counts').innerHTML=[['Приёмы',data.records.filter(r=>!r.voided&&r.kind==='intake').length],['С симптомами',data.records.filter(r=>!r.voided&&hasSymptoms(r)).length],['Пропуски',data.records.filter(r=>!r.voided&&r.kind==='skip').length]].map(([t,n])=>`<div><b>${n}</b><span>${t}</span></div>`).join('');const p=progress();el('report-body').innerHTML=`<h3>Отчёт для врача (ЕмМолоко)</h3><p>Ребёнок: ${esc(currentPatientName())}${data.profile.dob?', дата рождения '+FamilyCalendar.birthDate(data.profile.dob):''}</p><p class="em-small">Сформирован ${new Date().toLocaleString('ru-RU')}. Записи приведены по местному времени приёма.</p><p>${diagnoses[data.plan.phenotype]}, ${protocols[data.plan.protocol]}</p><p>${esc(hold()||'Пауза не отмечена')}</p><p>Связь: ${esc(data.plan.contact||'не указана')}</p><p>Контроль: ${dateLabel(data.plan.followup)}</p>${block()?'':`<p>Ступень ${data.plan.current+1}: ${imapSteps[data.plan.current].portion}. Засчитано ${p.count} из 3.</p><p>${esc(p.title)}</p>`}${data.question?'<div class="em-notice">Вопрос врачу: можно ли менять порцию или ступень?</div>':''}<h3>Вопросы врачу</h3><p class="em-report-questions">${esc(data.questions||'Не добавлены')}</p><p class="em-small">Самоотчёт родителей. Приложение не устанавливает причинную связь симптомов с продуктом и не подтверждает переносимость.</p>`;}
const fields={protocol:'protocol',phenotype:'phenotype','plan-step':'current','observe-hours':'observeHours',anaphylaxis:'anaphylaxis',traces:'traces','baked-reaction':'bakedReaction',asthma:'asthma',settled:'settled'};
function readPlan(){const p={...data.plan};for(const [id,key] of Object.entries(fields)){const n=el(id);p[key]=n.type==='checkbox'?n.checked:['current','observeHours'].includes(key)?Number(n.value):n.value.trim();}return p;}
function fillPlan(){const hours=el('observe-hours');hours.replaceChildren(new Option('Выберите длительность',''),...[[2,'2 часа'],[6,'6 часов'],[24,'24 часа'],[48,'48 часов'],[72,'72 часа']].map(([value,label])=>new Option(label,String(value))));if(data.plan.observeHours&&![2,6,24,48,72].includes(data.plan.observeHours))hours.add(new Option(data.plan.observeHours+' ч. (ранее назначено)',String(data.plan.observeHours)));el('plan-step').innerHTML=imapSteps.map((s,i)=>`<option value="${i}">${i+1}. ${s.name}</option>`).join('');for(const [id,key] of Object.entries(fields)){const n=el(id);if(n.type==='checkbox')n.checked=data.plan[key];else n.value=key==='observeHours'&&!data.plan[key]?'':data.plan[key];}el('plan-error').hidden=true;el('resume-area').hidden=!data.paused;el('resume-confirm').checked=false;planMessage();}
function planMessage(){const p=readPlan(),b=routeBlock(p),s=imapSteps[p.current];el('plan-message').textContent=b||'По выбранным условиям доступна молочная лестница iMAP. Начало и дальнейшие действия согласуются с аллергологом.';el('plan-message').className='em-notice '+(b?'em-alert':'');el('home-plan-fields').hidden=Boolean(routeBlock({...p,observeHours:p.observeHours||1}));el('plan-portion').textContent='Целевая порция: '+s.portion;el('plan-recipe-info').textContent=p.current<3?'Рецепт Allergy UK 2025 закреплён за ступенью.':'Продукт и порция молочной лестницы iMAP. '+s.note;}
function recordContext(){return data.records.find(r=>r.id===editing)||{...targets(data.plan),step:data.plan.current};}
function openRecord(r){editing=r?.id||null;el('record-title').textContent=r?'Дополнить запись':'Записать приём';const c=r||{step:data.plan.current,...targets(data.plan)};el('record-context').textContent=`${currentPatientName()}, ${imapSteps[c.step].name}, ступень ${c.step+1}, период ${c.revision}`;el('kind').value=r?.kind||'intake';el('date').value=r?.date||localDate();el('date').max=localDate();el('time').value=r?.time||new Date().toTimeString().slice(0,5);el('amount').value=r?.kind==='skip'?'':r?.amount??'';el('amount-label').textContent='Фактически съедено, '+unit(c);el('phase').value=r?.phase||'buildup';el('symptom').value=r?.symptom||'pending';el('recipe-match').checked=r?.recipeMatch??true;el('onset').value=r?.onset||'';el('treatment').value=r?.treatment||'';el('note').value=r?.note||'';el('skip-reason').value=r?.reason||'Согласованная пауза';el('record-error').hidden=true;updateRecord();}
function renderPortions(){const c=recordContext();el('portion-presets').hidden=c.unit!=='piece';if(c.unit!=='piece')return;el('portion-caption').textContent='Доля одного '+['печенья','маффина','блина'][c.step];el('portion-buttons').innerHTML=pieceFractions.map(f=>`<button type="button" data-portion="${f.label}" aria-pressed="${Number(el('amount').value)===f.amount}" aria-label="${f.label} изделия: ${f.approximate?'примерно ':''}${f.amount.toLocaleString('ru-RU',{maximumFractionDigits:6})} штуки">${f.label}<small>${f.approximate?'≈ ':''}${f.amount.toLocaleString('ru-RU',{maximumFractionDigits:6})} шт.</small></button>`).join('');}
function inputAt(){const old=data.records.find(r=>r.id===editing);if(old&&el('date').value===old.date&&el('time').value===old.time)return old.at;const d=new Date(el('date').value+'T'+el('time').value+':00');return Number.isFinite(+d)?d.toISOString():'';}
function updateRecord(){renderPortions();const skip=el('kind').value==='skip',s=el('symptom').value,c=recordContext();el('intake-fields').hidden=skip;el('skip-label').hidden=!skip;el('symptom-detail').hidden=skip||['pending','none'].includes(s);el('reaction-warning').hidden=skip||['pending','none'].includes(s);el('reaction-warning').innerHTML=s==='danger'?'<strong>Сначала помощь, потом запись.</strong> Вызывайте <a href="tel:112">112</a> / <a href="tel:103">103</a> и выполняйте план помощи. <button type="button" data-view="help" class="em-wide">Действия при реакции</button>':'Прекратите текущую пробу, выполните план помощи и свяжитесь с врачом. Повышение порции и переход откладываются.';const t=Date.parse(inputAt());el('observe-until').textContent=Number.isFinite(t)?`${c.observeHours} ч. наблюдения, до ${new Date(t+c.observeHours*3600000).toLocaleString('ru-RU')}. Окончание времени не заменяет отметку о симптомах.`:'';}
function openSymptom(r){
 editing=r?.id||null;el('event-title').textContent=r?'Дополнить симптом':'Новый симптом';
 el('event-date').value=r?.date||localDate();el('event-date').max=localDate();el('event-time').value=r?.time||new Date().toTimeString().slice(0,5);
 el('event-symptom').value=r?.symptom||'';el('event-treatment').value=r?.treatment||'';el('event-note').value=r?.note||'';el('event-error').hidden=true;updateSymptomWarning();
}
function updateSymptomWarning(){
 const value=el('event-symptom').value;el('event-warning').hidden=!value;
 el('event-warning').innerHTML=value==='danger'?'<strong>Сначала помощь, потом запись.</strong> Вызывайте <a href="tel:112">112</a> / <a href="tel:103">103</a> и выполняйте индивидуальный план помощи.':'При новых симптомах отложите пробу и повышение порции, действуйте по плану помощи и свяжитесь с врачом. При ухудшении не ждите сохранения записи.';
}
function renderSettings(){FamilyData.refresh(collection.patients.length,currentPatientName(),collection.patients.map((p,i)=>({id:p.id,label:patientLabel(p,i)+(p.diary.profile.dob?', '+FamilyCalendar.birthDate(p.diary.profile.dob):'')})),collection.activeId);FamilyData.syncStorage?.();el('version').textContent=VERSION;}
function paint(){renderHeader();if(view==='today')renderHome();if(view==='ladder')renderLadder();if(view==='progress')renderProgress();if(view==='diary'||view==='report')renderDiary();if(view==='report'){el('report-questions').value=data.questions||'';el('questions-status').textContent='';}if(view==='recipes')renderRecipes();if(view==='recipe')renderRecipe();if(view==='settings')renderSettings();if(view==='newPatient')el('new-patient-dob').max=localDate();access();}
const returnPageNames={today:'Сегодня',diary:'Дневник',report:'Отчёт для врача',symptom:'Новый симптом',record:'Запись',plan:'План врача',guide:'Что важно перед началом',more:'Памятка',recipes:'Рецепты и продукты',recipe:'Рецепт',ladder:'Лестница',progress:'Наблюдение и переход',profile:'Профиль',patients:'Пациенты',newPatient:'Добавить пациента',settings:'Данные и установка',rules:'Порции, наблюдение и переход'};
let backPath=[],backPatient=null;
function trackBack(next,returning=false){if(backPatient!==collection.activeId){backPath=[];backPatient=collection.activeId;}if(backPath.at(-1)===next)return;if(returning&&backPath.at(-2)===next)backPath.pop();else{backPath.push(next);if(backPath.length>64)backPath.shift();}}
function updateBackButtons(){for(const button of root.querySelectorAll('[data-panel="'+view+'"] [data-return]')){const target=backPath.length>1?backPath.at(-2):button.dataset.return;button.dataset.view=target;button.textContent='← '+(returnPageNames[target]||'Сегодня');}}
function returnLabel(dialog){const previous=[...root.querySelectorAll('dialog[open]')].filter(node=>node!==dialog).at(-1);return '← '+(previous?.querySelector('.family-about-bar h2')?.textContent||returnPageNames[view]||'Сегодня');}
const aboutOverlay=FamilyAbout.create({root,returnLabel,trigger:'[data-view="about"]',build(){return FamilyAbout.layout({"name":"ЕмМолоко","tagline":"Дневник молочной лестницы iMAP при не-IgE АБКМ","icon":"./assets/family-192.png","description":"<p>Помогает родителям ребёнка с лёгкой или среднетяжёлой аллергией к белкам коровьего молока, не связанной с IgE, вести дневник назначенной врачом молочной лестницы iMAP: отмечать продукты и порции, приёмы и пропуски, сохранять наблюдения о симптомах и готовить сводку к консультации.</p>","details":"<p class=\"family-about-note\">Маршрут, рецепты, порции, условия перехода и действия при реакции определяет лечащий врач. Приложение не диагностирует аллергию, не назначает лечение, не подтверждает безопасность пробы для ребёнка и не заменяет индивидуальный план помощи.</p>","dataDetails":"<p class=\"family-about-note\">Регулярно сохраняйте резервную копию: очистка браузера, удаление приложения или смена адреса сайта могут привести к потере доступа к дневнику.</p>","actions":"<button type=\"button\" data-view=\"settings\">Данные и установка</button>",author:root.querySelector('[data-em-author] .em-author')});},navigate:next=>show(next)});
const helpOverlay=FamilyAbout.create({root,returnLabel,id:'family-help',title:'Если появилась реакция',trigger:'[data-view="help"]',build(){const body=document.createElement('div');body.innerHTML=root.querySelector('[data-panel="help"]').innerHTML;body.querySelector('h2')?.remove();const author=root.querySelector('[data-em-author] .em-author');if(author)body.append(author.cloneNode(true));return body;},navigate(next){if(next===view){helpOverlay.close();return;}show(next);}});
function show(next,{force=false,retain=false,returning=false}={}){if(next==='patients'){if(!patientsDialog.isOpen())patientDialogOrigin=view;patientsDialog.open();return;}if(next==='patients-return'){show(patientDialogOrigin);if(view===patientDialogOrigin)patientsDialog.open();return;}if(next==='help'){helpOverlay.open();return;}if(next==='about'){aboutOverlay.open();return;}if(dirty&&!force&&next!=='help'&&!confirm('Есть несохранённые изменения. Перейти без сохранения?'))return;if(!all('[data-panel]').some(p=>p.dataset.panel===next))next='today';if(next==='record'&&block())next='plan';if(next==='guide'&&view!=='guide')guideReturn=view;if(next==='recipe'&&view!=='recipe')recipeReturn=view;aboutOverlay.close(false);if(next!==view)helpOverlay.close(false);trackBack(next,returning);view=next;dirty=false;all('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==view);all('.em-nav [data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===(['report','symptom','record'].includes(view)?'diary':view)));notice('');if(view==='plan'&&!retain)fillPlan();if(view==='record'&&!retain)openRecord();if(view==='symptom'&&!retain)openSymptom();if(view==='guide'){const back=guideReturn==='today'?'today':'more';el('guide-back').dataset.view=back;el('guide-back').textContent=back==='today'?'← Сегодня':'← Памятка';}if(view==='recipe'){el('recipe-back').dataset.view=recipeReturn;el('recipe-back').textContent=recipeReturn==='today'?'← Сегодня':recipeReturn==='ladder'?'← Лестница':'← Рецепты';}if(view==='profile'){el('child-name').value=data.profile.name;el('child-dob').value=data.profile.dob;el('child-dob').max=localDate();}if(view==='rules')el('rules-portions').innerHTML=imapSteps.map((s,i)=>`<p>${i+1}. ${s.portion}</p>`).join('');paint();updateBackButtons();window.scrollTo({top:0,behavior:'instant'});}
root.addEventListener('input',e=>{if(['plan','profile','record','newPatient','symptom','report'].includes(view)&&!['em-resume-confirm','em-patient-select'].includes(e.target.id)&&e.target.matches('input,select,textarea'))dirty=true;});
root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.patient){await selectPatient(b.dataset.patient);return;}if(b.dataset.portion&&view==='record'&&recordContext().unit==='piece'){const f=pieceFractions.find(x=>x.label===b.dataset.portion);if(f){el('amount').value=f.amount;dirty=true;renderPortions();}return;}if(b.dataset.view)show(b.dataset.view,{returning:b.hasAttribute('data-return')});if(b.dataset.step!==undefined){selectedStep=Number(b.dataset.step);renderLadder();}if(b.dataset.recipe!==undefined){recipeIndex=Number(b.dataset.recipe);show('recipe');}if(b.dataset.day){selectedDay=b.dataset.day;for(const cell of el('week').querySelectorAll('[data-day]'))cell.setAttribute('aria-pressed',String(cell===b));renderDayDetail();}if(b.dataset.edit){const r=data.records.find(r=>r.id===b.dataset.edit);if(r&&!readOnly&&(r.kind==='symptom'||!block())){show(r.kind==='symptom'?'symptom':'record',{force:true,retain:true});if(r.kind==='symptom')openSymptom(r);else openRecord(r);}}if(b.dataset.void&&!readOnly){const r=data.records.find(r=>r.id===b.dataset.void);if(!confirm(r.kind==='symptom'?(r.voided?'Вернуть запись симптома в историю?':'Исключить ошибочную запись симптома? Она останется в истории.'):(r.voided?'Вернуть запись в подсчёт?':'Исключить ошибочную запись из подсчёта? Она останется в истории.')))return;if(await commit(d=>{const x=d.records.find(x=>x.id===r.id);x.voided=!x.voided;x.updatedAt=new Date().toISOString();if(!x.voided&&hasSymptoms(x)){d.paused=true;d.pausedAt=x.updatedAt;}}))renderDiary();}});
root.addEventListener('change',async e=>{const k=e.target.dataset.daily;if(k){const checked=e.target.checked;if(await commit(d=>{if(d.daily.date!==localDate())d.daily=emptyDaily();d.daily[k]=checked;}))renderDaily();else e.target.checked=!checked;}});
const eligibility=new Set(['protocol','phenotype','anaphylaxis','traces','baked-reaction','asthma','settled']);
Object.keys(fields).forEach(id=>el(id).addEventListener('change',async()=>{if(eligibility.has(id)){const key=fields[id],p=readPlan();if(p[key]!==data.plan[key]){if(!await commit(d=>{d.plan[key]=p[key];d.plan.revision++;d.daily=emptyDaily();})){fillPlan();return;}}access();}planMessage();}));
el('save-plan').addEventListener('click',async()=>{const p=readPlan();if(!routeBlock({...p,observeHours:1})&&(!Number.isInteger(p.observeHours)||p.observeHours<1||p.observeHours>168)){el('plan-error').textContent='Выберите согласованную с врачом длительность наблюдения.';el('plan-error').hidden=false;return;}const changed=['current','observeHours'].some(k=>p[k]!==data.plan[k]);if(changed&&data.records.length&&!confirm('Изменение ступени или наблюдения начнёт новый подсчёт. Прежние записи сохранятся. Изменение согласовано с врачом?'))return;if(await commit(d=>{p.revision=d.plan.revision+(changed?1:0);d.plan=p;if(changed)d.daily=emptyDaily();})){selectedStep=p.current;show('today',{force:true});notice('План сохранён.');}});
el('save-profile').addEventListener('click',async()=>{const name=el('child-name').value.trim(),dob=el('child-dob').value;if(dob&&(!validDate(dob)||dob>localDate())){notice('Проверьте дату рождения.');return;}if(data.records.length&&(name!==data.profile.name||dob!==data.profile.dob)&&!confirm('Изменить имя или дату рождения выбранного пациента? Его записи останутся в этом профиле. Для другого пациента используйте «Добавить пациента».'))return;if(await commit(d=>{d.profile={name,dob};})){show(data.guideRead?'today':'guide',{force:true});notice('Профиль сохранён.');}});
el('read-guide').addEventListener('change',()=>el('guide-done').disabled=!el('read-guide').checked);el('guide-done').addEventListener('click',async()=>{if(await commit(d=>d.guideRead=true))show('plan',{force:true});});
el('current-recipe').addEventListener('click',()=>{recipeIndex=data.plan.current;show('recipe');});el('about-back').addEventListener('click',()=>show(beforeAbout));
['kind','symptom','date','time'].forEach(id=>el(id).addEventListener('change',updateRecord));
el('amount').addEventListener('input',renderPortions);
el('save-record').addEventListener('click',async()=>{if(block()){show('plan',{force:true});return;}const old=data.records.find(r=>r.id===editing),p=targets(data.plan),kind=el('kind').value,now=new Date().toISOString();const context=old||{id:crypto.randomUUID(),revision:p.revision,step:p.current,recipe:p.recipeKey,unit:p.unit,target:p.target,observeHours:p.observeHours,voided:false,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'local'};const r={...context,date:el('date').value,time:el('time').value,at:inputAt(),kind,amount:kind==='skip'?0:Number(el('amount').value),phase:el('phase').value,symptom:kind==='skip'?null:el('symptom').value,recipeMatch:el('recipe-match').checked,onset:kind==='intake'&&!['none','pending'].includes(el('symptom').value)?el('onset').value:'',treatment:kind==='intake'?el('treatment').value.trim():'',note:el('note').value.trim(),reason:kind==='skip'?el('skip-reason').value:'',updatedAt:now};try{validateRecordInput(r);}catch(e){el('record-error').textContent=e.message;el('record-error').hidden=false;return;}if(await commit(d=>{const i=d.records.findIndex(x=>x.id===r.id);if(i<0)d.records.push(r);else d.records[i]=r;if(hasSymptoms(r)){d.paused=true;d.pausedAt=now;}})){editing=null;show('diary',{force:true});notice(hasSymptoms(r)?'Запись сохранена. Маршрут на паузе до решения врача.':'Запись сохранена на устройстве.');}});
el('event-symptom').addEventListener('change',updateSymptomWarning);
el('save-event').addEventListener('click',async()=>{
 const old=data.records.find(r=>r.id===editing),p=targets(data.plan),date=el('event-date').value,time=el('event-time').value,parsed=new Date(date+'T'+time+':00'),now=new Date().toISOString();
 const r={...(old||{id:crypto.randomUUID(),revision:p.revision,step:p.current,recipe:p.recipeKey,unit:p.unit,target:p.target,observeHours:p.observeHours,voided:false,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'local'}),date,time,at:old&&date===old.date&&time===old.time?old.at:Number.isFinite(+parsed)?parsed.toISOString():'',kind:'symptom',amount:0,phase:'buildup',recipeMatch:false,symptom:el('event-symptom').value,onset:'Дата и время появления указаны в записи',treatment:el('event-treatment').value.trim(),note:el('event-note').value.trim(),reason:'',updatedAt:now};
 try{validateRecordInput(r);}catch(e){el('event-error').textContent=e.message;el('event-error').hidden=false;return;}
 if(await commit(d=>{const i=d.records.findIndex(x=>x.id===r.id);if(i<0)d.records.push(r);else d.records[i]=r;if(!r.voided){d.paused=true;d.pausedAt=now;}})){editing=null;show('diary',{force:true});notice('Симптом сохранён. Дальнейшее введение и возобновление согласуйте с врачом.');}
});
el('pause').addEventListener('click',async()=>{if(await commit(d=>{d.paused=true;d.pausedAt=new Date().toISOString();})){show('today',{force:true});notice('Пауза сохранена. Возобновление — после согласования с врачом.');}});
el('resume').addEventListener('click',async()=>{if(!el('resume-confirm').checked){notice('Подтвердите, что возобновление согласовано с врачом.');return;}if(dirty){notice('Сначала сохраните изменённый план, затем подтвердите возобновление.');return;}if(block()){notice(block());return;}if(await commit(d=>{d.paused=false;d.pausedAt='';d.plan.revision++;d.daily=emptyDaily();})){show('today',{force:true});notice('Начат новый период наблюдения. Старые записи сохранены.');}});
el('review').addEventListener('click',async()=>{if(await commit(d=>d.question=true)){renderProgress();notice('Вопрос добавлен в отчёт. Врачу ничего не отправлено.');}});

function download(content,type,name){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function saveQuestions(){
 const questions=el('report-questions').value.trim();
 if(questions!==(data.questions||'')&&!await commit(d=>d.questions=questions))return false;
 dirty=false;renderDiary();el('questions-status').textContent='Вопросы сохранены на устройстве.';return true;
}
el('save-questions').addEventListener('click',saveQuestions);
el('print-report').addEventListener('click',async()=>{if(!await saveQuestions())return;const title=document.title;document.title='ЕмМолоко — отчёт для врача';try{window.print();}finally{document.title=title;}});
el('patient-select').addEventListener('change',e=>selectPatient(e.target.value));
el('add-patient').addEventListener('click',async()=>{
 const name=el('new-patient-name').value.trim(),dob=el('new-patient-dob').value;
 if(!name||name.length>80){notice('Укажите имя или псевдоним нового пациента.');return;}
 if(dob&&(!validDate(dob)||dob>localDate())){notice('Проверьте дату рождения нового пациента.');return;}
 const diary=initialData();diary.profile={name,dob};
 if(await commitCollection(next=>addPatient(next,diary))){activatePatient();show('guide',{force:true});notice('Создан отдельный дневник: '+currentPatientName()+'. Заполните его план врача.');}
});
async function deletePatient(id,returnTo){
 if(readOnly||busy)return;
 const index=collection.patients.findIndex(p=>p.id===id);if(index<0)return;
 if(!confirm(`Удалить пациента «${patientLabel(collection.patients[index],index)}», его план и все записи? Отменить это действие нельзя. Другие пациенты останутся. Сначала сохраните резервную копию.${dirty&&collection.activeId===id?' Несохранённые изменения этого профиля тоже будут потеряны.':''}`))return;
 const previousActive=collection.activeId;
 if(!await commitCollection(next=>removePatient(next,id)))return false;
 if(collection.activeId!==previousActive)activatePatient();else if(returnTo==='settings')clearImport();
 if(returnTo==='settings')show('settings',{force:true});notice('Дневник выбранного пациента удалён.');return true;
}
el('delete-patient').addEventListener('click',()=>deletePatient(FamilyData.selectedPatient(),'settings'));
el('export').addEventListener('click',()=>{let raw;try{raw=readOnly?localStorage.getItem(KEY):JSON.stringify(collection,null,2);}catch{notice('Браузер не даёт прочитать сохранённые данные.');return;}if(!raw){notice('Сохранённых данных для копии нет.');return;}download(raw,'application/json',`em-moloko-all-patients-${localDate()}.json`);notice('Копия всех пациентов подготовлена. Убедитесь, что файл сохранился в загрузках.');});
el('export-patient').addEventListener('click',()=>{
 if(readOnly||busy)return;
 download(JSON.stringify(data,null,2),'application/json',`em-moloko-patient-${collection.activeId}-${localDate()}.json`);notice('Копия выбранного пациента подготовлена: '+currentPatientName()+'.');
});
el('import-file').addEventListener('change',async()=>{
 const file=el('import-file').files[0];clearImport();if(!file)return;const sequence=importSequence;
 try{
  if(file.size>30_000_000)throw Error('Размер файла превышает 30 МБ.');
  const incoming=parseArchive(await file.text());if(sequence!==importSequence)return;pendingImport=incoming;
  const value=incoming.value;
  el('import-details').textContent=incoming.kind==='patient'?`ЕмМолоко. Пациентов: 1. Пациент: ${value.profile.name||'имя не указано'}. Записей: ${value.records.length}.`:`ЕмМолоко. Пациентов: ${value.patients.length}. Записей: ${value.patients.reduce((n,p)=>n+p.diary.records.length,0)}. Профили: ${value.patients.map(patientLabel).join(', ')}.`;
  el('import-preview').hidden=false;

 }catch(e){if(sequence!==importSequence)return;clearImport();notice(e.message);}
});
el('import-cancel').addEventListener('click',clearImport);
async function restoreArchive(add){
 if(!pendingImport||busy)return;
 const incoming=clone(pendingImport),diaries=incoming.kind==='patient'?[incoming.value]:incoming.value.patients.map(p=>p.diary);
 if(!confirm(add?'Добавить пациентов из копии отдельными дневниками?':'Заменить ВСЕ данные выбранной копией? Сначала скачайте текущую резервную копию.'))return;
 if(readOnly){notice('Сначала сохраните исходную копию. Для восстановления откройте исправную копию в браузере с доступным хранилищем.');return;}
 if(await commitCollection(next=>{
  if(add){if(next.patients.length+diaries.length>100)throw Error('Можно хранить до 100 пациентов.');diaries.forEach(d=>addPatient(next,d));}
  else if(incoming.kind==='patient'){const fresh=initialCollection(incoming.value);next.patients=fresh.patients;next.activeId=fresh.activeId;}
  else{next.patients=incoming.value.patients;next.activeId=incoming.value.activeId;}
  restorePauses(next);
 })){activatePatient();show('settings',{force:true});notice(add?'Пациенты добавлены из копии.':'Дневники восстановлены из копии.');}
}
el('import-add').addEventListener('click',()=>restoreArchive(true));el('import-apply').addEventListener('click',()=>restoreArchive(false));
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
window.addEventListener('storage',e=>{
 if(e.key!==KEY&&e.key!==null)return;
 if(dirty||busy){readOnly=true;access();renderHeader();storageError('Дневники изменились в другой вкладке. Обновите страницу перед сохранением. Несохранённые поля пока оставлены на экране.');return;}
 try{collection=load(localStorage);data=activeDiary(collection);readOnly=false;storageError('');activatePatient();notice('Дневники обновлены из другой вкладки. Выбран: '+currentPatientName()+'.');}
 catch{readOnly=true;access();renderHeader();storageError('Не удалось прочитать обновление из другой вкладки.');}
});
window.addEventListener('pageshow',()=>{if(!dirty)paint();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!dirty)paint();});
setInterval(()=>{if(!dirty&&['today','progress'].includes(view))paint();},60000);
FamilyData.watchStorage('#em-storage-error');
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;el('install').hidden=FamilyData.standalone();});
el('install').addEventListener('click',async()=>{
 if(!deferredInstall||FamilyData.standalone())return;
 const prompt=deferredInstall;deferredInstall=null;el('install').hidden=true;
 try{await prompt.prompt();const choice=await prompt.userChoice;el('install-status').textContent=choice.outcome==='accepted'?'Запрос передан браузеру. Дождитесь завершения установки.':'Установка отменена. Дневником можно пользоваться в браузере.';}
 catch{el('install-status').textContent='Не удалось запустить установку. Попробуйте меню браузера; дневник остаётся доступен по этой ссылке.';}
});
window.addEventListener('appinstalled',()=>{deferredInstall=null;el('install').hidden=true;el('install-status').textContent='Браузер сообщил об установке. Откройте приложение с главного экрана.';});
let updateChecking=false,reloadReady=false;
const updateButtons=[el('update'),el('update-settings')];
function offerUpdate(){const ready=!!registration?.waiting||reloadReady;el('update-bar').hidden=!ready;updateButtons.forEach(b=>{b.hidden=!ready;b.disabled=updateRequested;});}
async function checkUpdate(){if(updateChecking)return;updateChecking=true;el('check-update').disabled=true;el('update-check-status').textContent='Проверяем обновления…';try{if(!navigator.onLine)throw Error('Нет подключения к интернету. Повторите проверку после подключения.');if(!registration)throw Error('Обновления пока недоступны. Повторите открытие с интернетом.');const ready=await AppUpdates.check(registration);el('update-check-status').textContent=ready||reloadReady?'Обновление готово. Нажмите «Обновить приложение».':'Проверка завершена. Готовых обновлений нет.';}catch(e){el('update-check-status').textContent=e.message;}finally{updateChecking=false;el('check-update').disabled=false;offerUpdate();}}
el('check-update').addEventListener('click',checkUpdate);
async function activateUpdate(){if(updateRequested||!registration?.waiting&&!reloadReady)return;if(dirty||busy||readOnly||!el('storage-error').hidden){el('update-message').textContent='Сначала сохраните изменения. При ошибке сохранения скачайте резервную копию.';return;}if(!confirm('Обновить приложение? Сохранённые дневники останутся на устройстве.'))return;updateRequested=true;offerUpdate();el('update-message').textContent='Обновляем приложение…';if(reloadReady)location.reload();else registration.waiting.postMessage({type:'ACTIVATE'});}
updateButtons.forEach(b=>b.addEventListener('click',activateUpdate));
if('serviceWorker' in navigator&&window.isSecureContext){let previousController=navigator.serviceWorker.controller,reloading=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(updateRequested&&!reloading){reloading=true;location.reload();}else if(previousController){reloadReady=true;offerUpdate();}previousController=navigator.serviceWorker.controller;});navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async reg=>{registration=reg;const watch=()=>{reg.installing?.addEventListener('statechange',offerUpdate);offerUpdate();};reg.addEventListener('updatefound',watch);watch();await AppUpdates.waitForInstall(reg);el('offline-status').textContent=reg.active?'Приложение подготовлено для работы без интернета.':'Подготовка работы без интернета…';}).catch(()=>{el('offline-status').textContent='Не удалось подготовить работу без интернета. Повторите открытие с подключением к сети.';});}else el('offline-status').textContent='Этот браузер не поддерживает работу приложения без интернета.';
show(data.guideRead?'today':'profile',{force:true});
