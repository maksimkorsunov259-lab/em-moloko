'use strict';
window.FamilyPatients=(()=>{
 const make=(tag,cls,text)=>{
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
 };
 const button=(label,cls,action)=>{
  const b=make('button',cls,label);b.type='button';b.addEventListener('click',action);return b;
 };
 const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 function create(cfg){
  const dialog=make('dialog','family-patients-dialog');
  dialog.setAttribute('aria-labelledby','family-patients-title');
  if(cfg.accent)dialog.style.setProperty('--family-patients-accent',cfg.accent);
  const header=make('header','family-patients-head'), heading=make('h2','','Пациенты');
  heading.id='family-patients-title';
  const back=button('← Вернуться','family-patients-back',()=>close());back.autofocus=true;
  header.append(heading,back);
  const body=make('div','family-patients-body');
  const list=make('div','family-patients-list');
  const actions=make('div','family-patients-footer');
  const status=make('p','family-patients-status');status.setAttribute('role','status');
  body.append(list,status,actions);dialog.append(header,body);document.body.append(dialog);
  let busy=false,opener=null;
  function close(returnFocus=true){
   if(busy||!dialog.open)return;
   dialog.close();document.body.classList.remove('family-patients-open');
   if(returnFocus&&opener?.isConnected)opener.focus({preventScroll:true});
  }
  function start(event){event.stopPropagation();}
  for(const type of ['click','submit','change','input'])dialog.addEventListener(type,start);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>{if(!dialog.open)document.body.classList.remove('family-patients-open');});
  async function navigate(action,...args){
   if(busy||typeof action!=='function')return;
   status.textContent='';setBusy(true);let result=false;
   try{result=await action(...args);}
   catch(e){status.textContent=e?.message||'Не удалось открыть выбранный экран.';}
   finally{setBusy(false);}
   if(result!==false)close(false);
  }
  function setBusy(next){
   busy=next;back.disabled=next;
   list.inert=next;actions.inert=next;dialog.setAttribute('aria-busy',String(next));
  }
  async function remove(id){
   if(busy||typeof cfg.onDelete!=='function')return;
   status.textContent='';setBusy(true);
   let result=false;
   try{result=await cfg.onDelete(id);}
   catch(e){status.textContent=e?.message||'Не удалось удалить профиль.';}
   finally{setBusy(false);}
   if(result===true){refresh();status.textContent='Профиль удалён.';back.focus({preventScroll:true});}
  }
  function addForm(){
   if(busy)return;
   if(cfg.addMode!=='inline'){navigate(cfg.onAdd);return;}
   const form=make('form','family-patients-add-form');
   const caption=make('h3','','Добавить пациента');
   const nameLabel=make('label','','Имя или удобное обращение');
   const name=make('input');name.name='name';name.required=true;name.maxLength=80;name.autocomplete='off';nameLabel.append(name);
   const dobLabel=make('label','','Дата рождения (необязательно)');
   const dob=make('input');dob.name='dob';dob.type='date';dob.min='1900-01-01';dob.max=localToday();dobLabel.append(dob);
   const createButton=make('button','family-patients-primary','Создать профиль');createButton.type='submit';
   form.append(caption,nameLabel,dobLabel,createButton,button('Отмена','family-patients-back',()=>{refresh();actions.firstElementChild.focus();}));
   actions.replaceChildren();list.replaceChildren(form);list.scrollTop=0;name.focus();
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const values={name:name.value.trim(),dob:dob.value};
    if(!values.name){name.focus();return;}
    status.textContent='';setBusy(true);let result=false;
    try{result=await cfg.onAdd(values);}
    catch(err){status.textContent=err?.message||'Не удалось создать профиль.';}
    finally{setBusy(false);}
    if(result===true){refresh();status.textContent='Профиль создан.';back.focus({preventScroll:true});}
   });
  }
  function refresh(){
   if(!dialog.open)return;
   const rows=cfg.getPatients()||[];
   list.replaceChildren();actions.replaceChildren();
   if(!rows.length)list.append(make('p','','Пока нет пациентов.'));
   for(const row of rows){
    const card=make('article','family-patients-card');card.dataset.patientId=row.id;
    card.append(make('h3','',row.name||'Имя не указано'));
    const details=Array.isArray(row.details)?row.details:[row.details].filter(Boolean);
    if(details.length)card.append(make('p','family-patients-details',details.join('\n')));
    const tools=make('div','family-patients-actions');
    const choose=button(row.active?'Выбран':'Выбрать','family-patients-back',()=>navigate(cfg.onChoose,row.id));
    choose.dataset.patient=row.id;choose.disabled=!!row.active;
    const edit=button('Изменить профиль','family-patients-outline',()=>navigate(cfg.onEdit,row.id));edit.dataset.editPatient=row.id;
    const del=button('Удалить профиль','family-patients-danger',()=>remove(row.id));del.dataset.deletePatient=row.id;del.dataset.patientDelete=row.id;
    tools.append(choose,edit,del);card.append(tools);list.append(card);
   }
   if(typeof cfg.onAdd==='function')actions.append(button('Добавить пациента','family-patients-primary',addForm));
  }
  function open(){
   if(dialog.open)return;
   opener=document.activeElement;status.textContent='';dialog.showModal();document.body.classList.add('family-patients-open');refresh();list.scrollTop=0;
  }
  return {open,close,refresh,isOpen:()=>dialog.open};
 }
 return {create};
})();
