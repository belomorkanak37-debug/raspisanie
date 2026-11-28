import { normName, weekTitle } from './core.js';

const signature = e => [e.date, e.timeText, e.title, e.place, e.tech, e.lines.join('/'), e.scope].join('|');
const normalized = text => normName(text).replace(/[^а-яa-z0-9]+/g, ' ').trim();
const titleKey = e => normalized(/«([^»]+)»/.exec(e.title)?.[1] || e.title);
const placeKey = text => normalized(text).replace(/^(?:дк|дворец культуры)\s+/, '');
const sameEvent = (a, b) => a.date === b.date && a.kind === b.kind && a.scope === b.scope
  && titleKey(a) === titleKey(b)
  && (!a.place || !b.place || placeKey(a.place) === placeKey(b.place));

// PDF может содержать отдельную запись на каждый показ, а ручная запись — несколько времён.
// Заменяем только полностью покрытые события. Частичное совпадение оставляем для проверки.
export function preparePdfImport(pdfWeek, previousWeeks, replaceManual = false) {
  const week = structuredClone(pdfWeek);
  const manualEvents = previousWeeks.flatMap(w => w.events.filter(e => e.manual));
  const signatures = new Map(week.events.map((e, i) => [signature(e), i]));
  const report = { replaced: 0, preserved: 0, conflicts: [], partial: [] };
  for (const original of manualEvents) {
    const ev = structuredClone(original);
    const candidates = pdfWeek.events.filter(p => sameEvent(ev, p)
      && JSON.stringify(ev.range) === JSON.stringify(p.range));
    const covered = new Set(candidates.flatMap(p => p.times));
    const overlap = ev.times.some(t => covered.has(t)) || (!ev.times.length && candidates.some(p => !p.times.length));
    const complete = overlap && ev.times.every(t => covered.has(t));
    if (replaceManual && complete) { report.replaced++; continue; }
    if (overlap) (replaceManual ? report.partial : report.conflicts).push(ev);
    if (signatures.has(signature(ev))) {
      const i = signatures.get(signature(ev));
      week.events[i] = { ...week.events[i], id: ev.id, manual: true };
    } else {
      signatures.set(signature(ev), week.events.length);
      week.events.push(ev);
    }
    report.preserved++;
  }
  week.days = [...new Set([...week.days, ...week.events.map(e => e.date).filter(Boolean)])].sort();
  week.start = week.days[0];
  week.end = week.days[week.days.length - 1];
  week.title = weekTitle(week.start, week.end);
  return { week, report };
}
