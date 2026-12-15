"""Reaction help remains available without discarding an unfinished diary form."""
import os, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
APP=Path(__file__).resolve().parents[1].name
URL=os.environ.get('APP_URL','http://127.0.0.1:8040/'+APP+'/')
with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
 c=pw.chromium.launch_persistent_context(tmp,executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'],viewport={'width':390,'height':844},is_mobile=True,has_touch=True,locale='ru-RU')
 p=c.new_page(); errors=[]; prompts=[]; accept=[False]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def answer(d):
  prompts.append(d.type)
  d.accept() if accept[0] else d.dismiss()
 p.on('dialog',answer);p.goto(URL);p.wait_for_selector('#family-help',state='attached');p.evaluate('navigator.serviceWorker.ready')
 if APP=='em-moloko':
  p.locator('#em-profile-button').click();field=p.locator('#em-child-name');trigger=p.locator('[data-view=help]').first
 elif APP=='em-yaytso':
  p.wait_for_function('!loading');p.evaluate("render('profile')");field=p.locator('[name=patientName]');trigger=p.locator('[data-go=help]').first
 else:
  p.wait_for_function('!loading&&!pendingWrites');p.evaluate("render('profile')");field=p.locator('[name=name]');trigger=p.locator('[data-go=help]').first
 field.fill('Не сохранено');field.evaluate('(e)=>e.dataset.sentinel="keep"');dialog=p.locator('#family-help')
 for width in [320,390,1440]:
  p.set_viewport_size({'width':width,'height':900});trigger.scroll_into_view_if_needed();position=p.evaluate('scrollY');trigger.click();expect(dialog).to_be_visible()
  assert dialog.evaluate('(d)=>d.matches(":modal")');assert not prompts,prompts
  assert field.input_value()=='Не сохранено' and field.get_attribute('data-sentinel')=='keep'
  expect(dialog.locator('#family-help-title')).to_have_text('Если появилась реакция')
  plan=dialog.locator('.family-reaction')
  emergency=plan.locator('.reaction-emergency')
  assert emergency.locator('ul li').count()==5 and emergency.locator('ol li').count()==4
  expect(emergency).to_have_css('background-color','rgb(255, 240, 237)')
  expect(emergency.locator('ul li').first).to_have_css('font-size','16px')
  expect(emergency.locator('ol li').last).to_contain_text('Если нормального дыхания нет')
  expect(emergency.locator('ol li').last).to_contain_text('сердечно-лёгочную реанимацию')
  for number in ['112','103']:
   link=emergency.locator('a[href="tel:'+number+'"]')
   expect(link).to_have_text(number)
   expect(link).to_have_css('font-size','34px')
   assert link.bounding_box()['height']>=44
  expect(plan).to_contain_text(('молочной' if APP=='em-moloko' else 'яичной')+' лестницы')
  assert plan.locator('details').count()==2
  assert dialog.locator('a[href*="taplink.cc"]').count()>0
  assert not dialog.evaluate('(d)=>d.scrollWidth>d.clientWidth'),width
  p.keyboard.press('Escape');expect(dialog).not_to_be_visible();expect(trigger).to_be_focused()
  assert abs(p.evaluate('scrollY')-position)<3
  trigger.click();dialog.locator('[data-family-about-close]').click();expect(dialog).not_to_be_visible();expect(trigger).to_be_focused()
  assert field.input_value()=='Не сохранено'
 trigger.click();destination=dialog.locator('[data-go=diary],[data-view=diary]').first;destination.click();expect(dialog).to_be_visible()
 assert prompts==['confirm'] and field.input_value()=='Не сохранено'
 accept[0]=True;destination.click();expect(dialog).not_to_be_visible();assert prompts==['confirm','confirm']
 # Use the diary's existing symptom form, including when revisiting a draft.
 p.set_viewport_size({'width':390,'height':844})
 record=dialog.get_by_role('button',name='Записать симптомы',exact=True)
 trigger.click();record.click();expect(dialog).to_be_hidden()
 if APP=='em-moloko':
  p.locator('#em-event-symptom').select_option('skin')
  note=p.locator('#em-event-note')
  save=p.locator('#em-save-event')
 else:
  expect(p.locator('#kind')).to_have_value('observation')
  expect(p.locator('#entry-form [name=symptom]')).to_have_value('symptom')
  expect(p.locator('#intake-fields')).to_be_hidden()
  p.locator('#entry-form [name=onset]').fill('Через час')
  note=p.locator('#entry-form [name=note]')
  save=p.locator('#entry-form [type=submit]')
 note.fill('Тестовая запись из окна помощи')
 trigger.click();record.click();expect(dialog).to_be_hidden()
 expect(note).to_have_value('Тестовая запись из окна помощи')
 assert prompts==['confirm','confirm']
 save.click()
 if APP=='em-moloko':
  expect(p.locator('[data-panel=diary]')).to_be_visible()
  diary=p.evaluate("JSON.parse(localStorage.getItem('em-moloko.diary.v1')).patients[0].diary")
  assert diary['paused'] and len(diary['records'])==1 and diary['records'][0]['kind']=='symptom'
 else:
  p.wait_for_function("view==='diary'&&!pendingWrites")
  assert p.evaluate("!storageFailed&&state.paused&&state.records.length===1&&state.records[0].kind==='observation'")
 # Fresh offline launch still exposes the emergency instructions.
 p.reload();p.wait_for_selector('#family-help',state='attached');p.evaluate('navigator.serviceWorker.ready');c.set_offline(True);p.reload();p.wait_for_selector('#family-help',state='attached')
 p.locator('[data-view=help],[data-go=help]').first.click();expect(dialog).to_be_visible();assert dialog.locator('a[href="tel:112"]').count()>0
 p.set_viewport_size({'width':320,'height':640})
 p.evaluate("document.documentElement.style.setProperty('-webkit-text-size-adjust','200%','important')")
 expect(dialog.locator('.reaction-emergency li').first).to_have_css('font-size','32px')
 for i,term in enumerate(['1–4 часа','не всегда означает аллергию']):
  detail=dialog.locator('.family-reaction details').nth(i)
  detail.locator('summary').click()
  expect(detail.locator('p').first).to_be_visible()
  expect(detail).to_contain_text(term)
  assert not dialog.evaluate('(d)=>d.scrollWidth>d.clientWidth')
 assert dialog.locator('.reaction-phones a').evaluate_all("links => links.length===2 && links.every(a=>a.scrollWidth<=a.clientWidth)")
 dialog.locator('[data-family-about-close]').click();expect(dialog).not_to_be_visible();p.wait_for_function('document.documentElement.style.overflow!=="hidden"')
 assert not errors,errors;c.close()
print('PASS:',APP,'reaction overlay, emergency links, draft identity, responsive widths, return/focus/scroll, navigation guards and offline help.')
