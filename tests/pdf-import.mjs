import assert from 'node:assert/strict';
import { buildEvent, expandInterludes, monthlyTotals, calculateSalary, personalItems } from '../js/core.js';
import { preparePdfImport, splitBand } from '../js/pdf-import.js';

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

// Заголовок выезда («ВЫЕЗД в ГМЗ ГАТЧИНА») + следующая строка «Спектакль «…»» — единое выездное событие со всеми часами.
const gatchinaParts = splitBand(
  [{ text: 'ВЫЕЗД в ГМЗ ГАТЧИНА', cy: 100 }, { text: 'Спектакль «Петрушка»', cy: 112 }, { text: 'Трунина, Чепиль, Радыгин,', cy: 124 }],
  [{ text: '12:00', cy: 100 }, { text: '14:00', cy: 112 }]
);
assert.equal(gatchinaParts.length, 1);
assert.equal(gatchinaParts[0].timeText, '12:00 14:00');
assert.equal(gatchinaParts[0].title, 'ВЫЕЗД в ГМЗ ГАТЧИНА — Спектакль «Петрушка»');
const gatchinaEv = buildEvent({ id: 'g1', date: '2027-01-02', place: 'Гатчинский дворец', ...gatchinaParts[0] });
assert.equal(gatchinaEv.kind, 'trip');
assert.equal(gatchinaEv.accounting.away, true);
assert.deepEqual(gatchinaEv.times, ['12:00', '14:00']);
const gatchinaTotals = monthlyTotals([{ id: '2027-01-02', start: '2027-01-02', end: '2027-01-10', events: [gatchinaEv] }], 'Трунина', '2027-01');
assert.equal(gatchinaTotals.confirmed.awayShows, 2);
assert.equal(calculateSalary(gatchinaTotals, 10000).bonusPercent, 11);

const suzdalParts = splitBand(
  [{ text: 'ВЫЕЗД в ДК СУЗДАЛЬСКИЙ', cy: 200 }, { text: 'Спектакль «Морозко»', cy: 212 }, { text: 'Чирочкина, Мартюшева, Баранов', cy: 224 }],
  [{ text: '13:00', cy: 200 }]
);
assert.equal(suzdalParts.length, 1);
assert.equal(suzdalParts[0].timeText, '13:00');
const suzdalEv = buildEvent({ id: 's1', date: '2027-01-07', place: 'ДК Суздальский', ...suzdalParts[0] });
assert.equal(suzdalEv.accounting.away, true);
assert.deepEqual(suzdalEv.times, ['13:00']);

const novoselyeParts = splitBand(
  [{ text: 'ВЫЕЗД в п. НОВОСЕЛЬЕ', cy: 300 }, { text: 'Спектакль «Как Снеговик за ёлкой ходил»', cy: 312 }, { text: 'Безносиков, Шаймиев', cy: 324 }],
  [{ text: '12:00', cy: 300 }]
);
assert.equal(novoselyeParts.length, 1);
const novoselyeEv = buildEvent({ id: 'n1', date: '2027-01-06', place: 'Новоселье', ...novoselyeParts[0] });
assert.equal(novoselyeEv.accounting.away, true);
assert.deepEqual(novoselyeEv.times, ['12:00']);

// Два отдельных события в одной ячейке по-прежнему делятся.
const twoShows = splitBand(
  [{ text: 'Спектакль «Морозко»', cy: 100 }, { text: 'Чирочкина', cy: 112 }, { text: 'Спектакль «Умка»', cy: 140 }, { text: 'Самойлов', cy: 152 }],
  [{ text: '11:00', cy: 100 }, { text: '15:00', cy: 140 }]
);
assert.equal(twoShows.length, 2);
assert.equal(twoShows[0].timeText, '11:00');
assert.equal(twoShows[1].timeText, '15:00');
console.log('PASS: multi-line trip headers merge with show title and keep all showtimes; separate events still split');
