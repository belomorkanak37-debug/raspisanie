import assert from 'node:assert/strict';
import { buildEvent, expandInterludes, monthlyTotals, calculateSalary, personalItems } from '../js/core.js';
import { preparePdfImport } from '../js/pdf-import.js';

// Строки из PDF «21 декабря по 27 декабря», включая перенос состава на следующую строку.
const raw = [
  { date: '2026-12-23', timeText: '11:00', title: 'Спектакль «Снегурочка» + школьная интермедия', lines: [
    'Кожев, Глазецкая, Беканова, Безносиков',
    'Дед Мороз – Лоскутов; Снегурочка – Беканова; Коза – Трунина; Лошадка - Мартюшева',
  ] },
  { date: '2026-12-24', timeText: '17:00', title: 'Спектакль «Умка» + НГ интерактив.', lines: [
    'Трунина, Разуваева, Самойлов, Галустянц',
    'Дед Мороз – Кожев; Снегурочка – Глазецкая; Носов, Чепель',
  ] },
  { date: '2026-12-26', timeText: '11:00 13:00 15:00 17:00', title: 'Спектакль «Солнышко и снежные человечки» + НГ интерактив', lines: [
    'Носов, Разуваева, Кожев, Лоскутова',
    'Дед Мороз – Лоскутов; Снегурочка – Глазецкая (11:00) Беканова (13:00, 15:00, 17:00); Чепель,',
    'Трунина',
  ] },
];
const events = raw.flatMap((r, i) => expandInterludes(buildEvent({ id: `e${i}`, ...r })));
const week = { id: '2026-12-21', start: '2026-12-21', end: '2026-12-27', days: ['2026-12-21','2026-12-27'], events };
for (const [name, date, role, times, rate] of [
  ['Мартюшева','2026-12-23','лошадка',['11:00'],7],
  ['Трунина','2026-12-23','коза',['11:00'],7],
  ['Носов','2026-12-24',null,['17:00'],5],
  ['Чепель','2026-12-24',null,['17:00'],5],
  ['Трунина','2026-12-26',null,['11:00','13:00','15:00','17:00'],5],
  ['Чепель','2026-12-26',null,['11:00','13:00','15:00','17:00'],5],
  ['Глазецкая','2026-12-26','снегурочка',['11:00'],5],
  ['Беканова','2026-12-26','снегурочка',['13:00','15:00','17:00'],5],
]) {
  const dayEvents = events.filter(e => e.date === date);
  const items = personalItems(dayEvents, name.toLowerCase());
  assert.equal(items.length,1,`${name} ${date}: only the interlude`);
  assert.equal(items[0].ev.kind,'interlude');
  assert.deepEqual(items[0].times,times);
  assert.deepEqual(items[0].roles,role ? [role] : []);
  const totals = monthlyTotals([{ ...week, events: dayEvents }], name, '2026-12');
  assert.equal(totals.confirmed.shows,0);
  assert.equal(calculateSalary(totals,10000).bonusPercent,times.length * rate);
}
for (const e of events) {
  const cast = ev => ev.people.map(p => ({...p,times:p.times || ev.times}));
  assert.deepEqual(cast(buildEvent(e)), cast(e), 'Editing keeps all roles and personal times');
  if (e.kind === 'show') assert.doesNotMatch(e.title,/интермедия|интерактив/i);
}
for (const suffix of ['школьный интерактив','детская интермедия','школьная интермедия (2 кл)','Бэби-интермедия']) {
  const pair=expandInterludes(buildEvent({id:'title',date:'2026-12-25',timeText:'12:00',title:`Спектакль «Морозко» + ${suffix}`,lines:['Мартюшева','Дед Мороз — Безносиков']}));
  assert.equal(pair[0].title,'Спектакль «Морозко»');
}
console.log('PASS: actual PDF cast lines, horse/goat, unnamed and wrapped participants, per-person times and pay');

const event = (id, timeText, title, names, place = '') => buildEvent({id,date:'2026-12-25',timeText,title,lines:[names],place});
const pdf = {...week,events:[event('p1','12:00','Спектакль «Морозко»','Мартюшева','Новая сцена'),event('p2','17:00','Спектакль «Морозко»','Мартюшева','Новая сцена')]};
const manual = {...event('m','12:00, 17:00','Спектакль «Морозко»','Глазецкая (12:00), Мартюшева'),manual:true};
const separate = {...event('s','18:30','Детская студия','Безносиков'),manual:true};
const previous = [{...week,events:[manual,separate]}];
const before = JSON.stringify([pdf,previous]);
const keep=preparePdfImport(pdf,previous);
assert.equal(keep.report.conflicts.length,1);assert.equal(keep.week.events.length,4);
const replace=preparePdfImport(pdf,previous,true);
assert.equal(replace.report.replaced,1);assert.equal(replace.report.preserved,1);
assert.equal(replace.week.events.length,3);assert.ok(replace.week.events.some(e=>e.id==='s'));
assert.equal(monthlyTotals([replace.week],'Мартюшева','2026-12').confirmed.shows,2);
assert.equal(monthlyTotals([replace.week],'Глазецкая','2026-12').confirmed.shows,0,'PDF cast supersedes obsolete manual participation');
assert.equal(JSON.stringify([pdf,previous]),before,'Switching mode does not mutate original PDF or published week');
const partial=preparePdfImport({...pdf,events:[pdf.events[0]]},previous,true);
assert.equal(partial.report.partial.length,1);assert.ok(partial.week.events.some(e=>e.id==='m'));
const otherStage=preparePdfImport(pdf,[{...week,events:[{...manual,place:'Старая сцена'}]}],true);
assert.equal(otherStage.report.replaced,0,'Different stages must not be conflated');
const otherKind=preparePdfImport(pdf,[{...week,events:[{...event('i','12:00','Обычная интермедия «Морозко»','Безносиков'),manual:true}]}],true);
assert.equal(otherKind.report.replaced,0,'A show cannot replace an interlude');
const trip=event('trip','13:00','ВЫЕЗД СПЕКТАКЛЯ «МОРОЗКО»','Глазецкая','ДК Выборгская сторона');
const tripManual={...event('tm','13:00','Выезд спектакля «Морозко»','Глазецкая','Выборгская сторона'),manual:true};
assert.equal(preparePdfImport({...week,events:[trip]},[{...week,events:[tripManual]}],true).report.replaced,1);
const exact=preparePdfImport(pdf,[{...week,events:[{...pdf.events[0],manual:true}]}]);
assert.equal(exact.week.events.length,2,'Exact duplicates are still collapsed in preserve mode');
console.log('PASS: preserve/replace, conflicts, split showtimes, partial matches, distinct places/kinds and immutable input');
