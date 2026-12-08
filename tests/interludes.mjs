import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildEvent, expandInterludes, personalItems, monthlyTotals, calculateSalary, buildICS, interludeRate } from '../js/core.js';
import { finalizeWeek } from '../js/publish.js';
const raw = JSON.parse(fs.readFileSync(new URL('./fixtures/interludes.json', import.meta.url)));
const week = events => ({id:'test',start:'2026-12-07',end:'2026-12-20',events});
const byDay = (name, date) => personalItems(raw.filter(e=>e.date===date),name.toLowerCase());
const show = a => a.filter(i=>i.ev.kind==='show');
const inter = a => a.filter(i=>i.ev.kind==='interlude');
assert.equal(show(byDay('Безносиков','2026-12-17')).length,0);
assert.deepEqual(inter(byDay('Безносиков','2026-12-17'))[0].times,['17:00']);
assert.deepEqual(inter(byDay('Лоскутов','2026-12-17'))[0].times,['11:00']);
assert.deepEqual(inter(byDay('Глазецкая','2026-12-17'))[0].times,['11:00']);
assert.deepEqual(inter(byDay('Безносиков','2026-12-18'))[0].times,['11:00','17:00']);
assert.deepEqual(show(byDay('Безносиков','2026-12-13'))[0].times,['11:00','13:00','15:00']);
assert.deepEqual(inter(byDay('Безносиков','2026-12-13'))[0].times,['15:00']);
assert.deepEqual(inter(byDay('Глазецкая','2026-12-13'))[0].times,['15:00']);
assert.equal(show(byDay('Глазецкая','2026-12-13')).length,0);
assert.equal(show(byDay('Чепель','2026-12-13')).length,0);
assert.ok(inter(byDay('Чепель','2026-12-13')).every(i=>i.times.join()==='15:00'));
assert.equal(show(byDay('Безносиков','2026-12-20')).length,0);
assert.deepEqual(inter(byDay('Безносиков','2026-12-20'))[0].times,['11:00','13:00']);
const radygin=inter(byDay('Радыгин','2026-12-20'))[0];
assert.deepEqual(radygin.times,['15:00','17:00']); assert.deepEqual(radygin.roles,['дед мороз']);
const bekanova=inter(byDay('Беканова','2026-12-20')).find(i=>i.ev.title.includes('Звёздочка'));
assert.deepEqual(bekanova.times,['17:00']); assert.deepEqual(bekanova.roles,['снегурочка']);
const owl=inter(byDay('Лоскутова','2026-12-17'))[0];
assert.deepEqual(owl.roles,['сова']); assert.deepEqual(owl.times,['17:00']);
assert.deepEqual(show(byDay('Лоскутова','2026-12-17'))[0].times,['17:00']);
console.log('PASS: PDF examples 13/17/18/20 Dec, per-time casts, wrapped roles, both show and interlude');
const expanded=raw.flatMap(expandInterludes);
assert.deepEqual(expanded.flatMap(expandInterludes),expanded);
const signature=ev=>ev.people.map(p=>[p.name,p.role,p.times || ev.times]);
for(const ev of expanded) {
 const edited=buildEvent(ev);
 assert.deepEqual(signature(edited),signature(ev),`Admin round-trip: ${ev.date} ${ev.title}`);
}
assert.deepEqual(finalizeWeek(week(raw),null).events,expanded);
const a=monthlyTotals([week(raw)],'Безносиков','2026-12');
const b=monthlyTotals([week(expanded)],'Безносиков','2026-12');
assert.equal(a.confirmed.shows,b.confirmed.shows);
assert.equal(a.confirmed.interludeItems.length,7);
assert.deepEqual(a.confirmed.interludeCounts,{regular:4,baby:3,school:0,interactive:0});
const pay=calculateSalary(a,10000,1000);
assert.equal(pay.lines.find(l=>l.key==='interludeRegular').percent,20);
assert.equal(pay.lines.find(l=>l.key==='interludeBaby').percent,9);
assert.equal(pay.interludePending,0);
assert.equal(pay.netAfterAdvance,pay.gross*.87-1000);
const sn=calculateSalary(monthlyTotals([week(raw)],'Глазецкая','2026-12'),10000);
assert.equal(sn.lines.find(l=>l.key==='interludeBaby').count,2);
assert.equal(sn.interludePending,0);
assert.equal(interludeRate('interactive','дед мороз'),5);
assert.equal(interludeRate('baby','сова'),3);
const school=buildEvent({date:'2027-01-05',title:'Школьная интермедия',timeText:'11:00 13:00',lines:['Дед Мороз — Безносиков']});
const jan=monthlyTotals([{id:'jan',start:'2027-01-01',end:'2027-01-07',events:[school]}],'Безносиков','2027-01');
assert.equal(jan.confirmed.shows,0); assert.equal(jan.confirmed.interludeCounts.school,2);
assert.equal(calculateSalary(jan,10000).bonusPercent,14);
assert.equal(calculateSalary(jan,10000).net,9918);
const unsure={...school,people:school.people.map(p=>({...p,uncertain:true}))};
const question=monthlyTotals([{id:'jan',start:'2027-01-01',end:'2027-01-07',events:[unsure],previous:{events:[school]}}],'Безносиков','2027-01');
assert.equal(question.confirmed.interludeItems.length,0); assert.equal(question.possible.interludeItems.length,2);
assert.equal(calculateSalary(question,10000).bonusPercent,0);
const ics=buildICS(byDay('Безносиков','2026-12-17'),'test');
assert.match(ics,/20261217T170000/); assert.doesNotMatch(ics,/20261217T110000/);
assert.match(ics,/дед мороз/);
console.log('PASS: migration/editor round trip, separate norm and pay, unknown and uncertain rates, January, tax, advance and ICS');

for (const role of ['дед мороз', 'снегурочка', 'сова', 'коза', null]) {
  for (const [type, rate] of Object.entries({regular:5,interactive:5,school:7,baby:3})) assert.equal(interludeRate(type,role),rate);
}
for (const [title,rate] of [['Детская интермедия',5],['Обычная интермедия',5],['НГ интерактив',5],['Детский интерактив',5],['Школьный интерактив',7],['Школьная ёлка',7],['Школьная елка',7],['Бэби интермедия',3]]) {
  const e=buildEvent({date:'2027-01-05',title,timeText:'11:00 13:00',lines:['Дед Мороз — Безносиков; Снегурочка — Глазецкая; Сова — Трунина; Коза — Лоскутова; Чепель']});
  for(const name of ['Безносиков','Глазецкая','Трунина','Лоскутова','Чепель']) {
    const t=monthlyTotals([{id:'jan',start:'2027-01-01',end:'2027-01-07',events:[e]}],name,'2027-01');
    const c=calculateSalary(t,10000,1000);
    assert.equal(t.confirmed.shows,0); assert.equal(c.bonusPercent,2*rate); assert.equal(c.interludePending,0);
    assert.equal(c.netAfterAdvance,(10000+200*rate)*.87-1000);
  }
}
console.log('PASS: all roles and unnamed actors share program rates; school tree aliases, tax and advance');

// Stage rules: Старая сцена -> interactive (unless school); Новая сцена -> regular or baby (never interactive).
const dec20Old = expandInterludes(buildEvent({
  id: 'dec20-old', date: '2026-12-20', timeText: '11:00 13:00 15:00 17:00',
  title: 'Спектакль «Солнышко и снежные человечки»', place: 'Старая сцена',
  lines: [
    'Галустянц, Разуваева, Кожев (11:00 и 13:00), Шаймиев (15:00 и 17:00) Лоскутова',
    'Дед Мороз – Лоскутов; Снегурочка – Беканова (11:00 и 13:00), Глазецкая (15:00 и 17:00); Чепель, Мартюшева',
  ],
}));
assert.equal(dec20Old[1].title, 'Интерактив «Солнышко и снежные человечки»');
assert.equal(dec20Old[1].accounting.interludeType, 'interactive');
const loskutov20 = monthlyTotals([week(dec20Old)], 'Лоскутов', '2026-12');
assert.deepEqual(loskutov20.confirmed.interludeCounts, { regular: 0, baby: 0, school: 0, interactive: 4 });
const loskutov20Calc = calculateSalary(loskutov20, 10000);
assert.equal(loskutov20Calc.lines.find((l) => l.key === 'interludeInteractive').percent, 20);
assert.equal(loskutov20Calc.lines.find((l) => l.key === 'interludeRegular').percent, 0);
const chepel20 = monthlyTotals([week(dec20Old)], 'Чепель', '2026-12');
assert.deepEqual(chepel20.confirmed.interludeCounts, { regular: 0, baby: 0, school: 0, interactive: 4 });
assert.equal(calculateSalary(chepel20, 10000).interludeFixedPay, 6000);

const dec20New = expandInterludes(buildEvent({
  id: 'dec20-new', date: '2026-12-20', timeText: '11:00 13:00 15:00 17:00',
  title: 'Спектакль «Звёздочка»', place: 'Новая сцена',
  lines: [
    'Алексеева, Чирочкина, Носов, Заяшников, Трунина',
    'Дед Мороз – Безносиков (11:00 и 13:00); Радыгин (15:00 и 17:00) Снегурочка – Миронова (11:00, 13:00 и 15:00); Беканова (17:00)',
  ],
}));
assert.equal(dec20New[1].title, 'Обычная интермедия «Звёздочка»');
assert.equal(dec20New[1].accounting.interludeType, 'regular');
const mironova20 = monthlyTotals([week(dec20New)], 'Миронова', '2026-12');
assert.deepEqual(mironova20.confirmed.interludeCounts, { regular: 3, baby: 0, school: 0, interactive: 0 });
assert.equal(calculateSalary(mironova20, 10000).lines.find((l) => l.key === 'interludeRegular').percent, 15);

// Old cached JSON with «Обычная интермедия» on Старая сцена is upgraded on the fly.
const staleOldStage = { ...dec20Old[1], title: 'Обычная интермедия «Солнышко и снежные человечки»', accounting: { ...dec20Old[1].accounting, interludeType: 'regular' } };
const normalizedStale = expandInterludes(staleOldStage)[0];
assert.equal(normalizedStale.title, 'Интерактив «Солнышко и снежные человечки»');
assert.equal(normalizedStale.accounting.interludeType, 'interactive');
assert.deepEqual(monthlyTotals([week([staleOldStage])], 'Лоскутов', '2026-12').confirmed.interludeCounts, { regular: 0, baby: 0, school: 0, interactive: 4 });

// School interactive on Старая сцена keeps school (7%); unmarked baby show on Новая сцена becomes baby (3%).
const schoolOld = expandInterludes(buildEvent({
  id: 'sch-old', date: '2026-12-22', timeText: '11:30',
  title: 'Спектакль «Серебряное копытце» + школьный интерактив', place: 'Старая сцена',
  lines: ['Шаймиев', 'Дед Мороз – Кожев; Снегурочка – Глазецкая'],
}));
assert.equal(schoolOld[1].accounting.interludeType, 'school');
assert.equal(calculateSalary(monthlyTotals([week(schoolOld)], 'Кожев', '2026-12'), 10000).lines.find((l) => l.key === 'interludeSchool').percent, 7);

const babyUnmarked = expandInterludes(buildEvent({
  id: 'baby-new', date: '2026-12-29', timeText: '11:00',
  title: 'Спектакль «Первый снег малыша»', place: 'Новая сцена',
  lines: ['Трунина, Шаймиев, Носов', 'Дед Мороз – Лоскутов; Снегурочка – Беканова; Сова - Трунина'],
}));
assert.equal(babyUnmarked[1].accounting.interludeType, 'baby');
assert.equal(babyUnmarked[1].title, 'Бэби-интермедия «Первый снег малыша»');

// Intro role without a dash («вводящие Беканова») still parses as mentor (3%).
const introNoDash = buildEvent({
  id: 'intro-nodash', date: '2026-12-09', timeText: '12:00',
  title: 'Ввод в спектакль «Приключения пингвинят»', place: 'Старая сцена',
  lines: ['Вводящиеся – Радыгин, Сигитова; вводящие Беканова', 'Кожев, Носов, Заяшников'],
});
const bekIntro = monthlyTotals([week([introNoDash])], 'Беканова', '2026-12');
assert.deepEqual(bekIntro.confirmed.introDays, { mentor: 1, newcomer: 0, actor: 0 });

// January follows the exact same rules: named characters get program %, unnamed participants on Старая сцена get 1500 ₽.
const janOld = expandInterludes(buildEvent({
  id: 'jan2-old', date: '2027-01-02', timeText: '11:00 13:00',
  title: 'Спектакль «Умка» + НГ интерактив', place: 'Старая сцена',
  lines: ['Галустянц, Разуваева', 'Дед Мороз – Лоскутов; Снегурочка – Глазецкая; Носов, Мартюшева'],
}));
const janWeek = { id: '2027-01-02', start: '2027-01-02', end: '2027-01-10', events: janOld };
const nosovJan = calculateSalary(monthlyTotals([janWeek], 'Носов', '2027-01'), 50000);
assert.equal(nosovJan.interludeFixedCount, 2);
assert.equal(nosovJan.interludeFixedPay, 3000);
assert.equal(nosovJan.bonusPercent, 0);
const martJan = calculateSalary(monthlyTotals([janWeek], 'Мартюшева', '2027-01'), 50000);
assert.equal(martJan.interludeFixedCount, 2);
assert.equal(martJan.interludeFixedPay, 3000);
const loskJan = calculateSalary(monthlyTotals([janWeek], 'Лоскутов', '2027-01'), 50000);
assert.equal(loskJan.interludeFixedPay, 0);
assert.equal(loskJan.lines.find((l) => l.key === 'interludeInteractive').percent, 10);
const janSchool = buildEvent({
  id: 'jan-sch', date: '2027-01-05', timeText: '11:00',
  title: 'Школьная интермедия «Снегурочка»', place: 'Новая сцена',
  lines: ['Дед Мороз – Лоскутов; Снегурочка – Беканова; Коза – Трунина; Лошадка – Мартюшева'],
});
for (const name of ['Лоскутов', 'Беканова', 'Трунина', 'Мартюшева']) {
  const c = calculateSalary(monthlyTotals([{ ...janWeek, events: [janSchool] }], name, '2027-01'), 50000);
  assert.equal(c.lines.find((l) => l.key === 'interludeSchool').percent, 7);
  assert.equal(c.interludeFixedPay, 0);
}
console.log('PASS: stage-based interactive/interlude/baby rules, stale cache normalization, January 1500 ₽ participant fee, and dashless intro role');
