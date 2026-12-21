import {afterEach,expect,test} from 'vitest'
import {lang,put,setLang,t} from './i18n.js'

afterEach(()=>{setLang('fi');localStorage.removeItem('yoajo.lang')})

test('Finnish is the default and t fills parameters in order',()=>{
  expect(lang).toBe('fi')
  expect(t('teleport','Keskustie',120)).toBe('Siirry: Keskustie • 120 m')
  setLang('en')
  expect(t('teleport','Keskustie',120)).toBe('Teleport to Keskustie • 120 m')
  expect(t('newBestDiff','1:02.00','−0.40 s')).toBe('New best! −0.40 s')
})

test('switching language re-renders marked text, titles and runtime text with its parameters',()=>{
  document.body.insertAdjacentHTML('beforeend','<button id="t-season" data-i18n="winter" data-i18n-title="garageTitle" data-i18n-aria="garage"></button><span id="t-best"></span>')
  const best=document.getElementById('t-best')!,season=document.getElementById('t-season')!
  put(best,'best','1:23.45')
  expect(best.textContent).toBe('Ennätys 1:23.45')
  setLang('en')
  expect([best.textContent,season.textContent,season.title,season.getAttribute('aria-label')]).toEqual(['Best 1:23.45','Winter','Garage (G)','Garage'])
  expect(document.documentElement.lang).toBe('en')
  expect(localStorage.getItem('yoajo.lang')).toBe('en')
  setLang('fi')
  expect([best.textContent,season.textContent]).toEqual(['Ennätys 1:23.45','Talvi'])
  best.remove();season.remove()
})
