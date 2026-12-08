import { normName, weekTitle } from './core.js';

// Строка, с которой начинается новое событие («Спектакль «…»», «Репетиция …»).
export const TITLE_START = /^(спектакль|репетиция|ввод|сдача|собрание|прогон|отъезд|выезд|выходной)(?=[\s«:]|$)/i;
// Заголовок выезда без названия спектакля («ВЫЕЗД в ГМЗ ГАТЧИНА») + строка «Спектакль «Петрушка»» — одно событие.
const TRIP_HEADER = /^(выезд|гастроли|фестиваль)(?=[\s«:]|$)/i;
const TRIP_CHILD = /^(спектакль|репетиция|ввод|сдача|прогон|«)/i;

// Иногда в одну ячейку таблицы вписаны два события подряд — делим их,
// а время из колонки «Начало» раздаём по высоте строки.
export function splitBand(evLines, timeLines) {
  const starts = [0];
  evLines.forEach((l, i) => {
    if (i <= 0 || !TITLE_START.test(l.text)) return;
    const prevChunk = evLines.slice(starts[starts.length - 1], i).map((x) => x.text);
    const prevText = prevChunk.join(' ');
    if (TRIP_HEADER.test(prevChunk[0]) && !/«|спектакл/i.test(prevText) && TRIP_CHILD.test(l.text)) return;
    starts.push(i);
  });
  const open = (s) => s.lastIndexOf('«') > s.lastIndexOf('»');
  return starts.map((s, n) => {
    const end = n + 1 < starts.length ? starts[n + 1] : evLines.length;
    const part = evLines.slice(s, end).map((l) => l.text);
    let k = 1;
    let title = part[0] || '';
    while (open(title) && k < part.length) title += ` ${part[k++]}`;
    if (TRIP_HEADER.test(title) && !/«|спектакл/i.test(title)) {
      const childIdx = part.findIndex((line, idx) => idx >= k && TRIP_CHILD.test(line));
      if (childIdx >= k) {
        const prefix = part.slice(0, childIdx).join(' ');
        let restTitle = part[childIdx];
        k = childIdx + 1;
        while (open(restTitle) && k < part.length) restTitle += ` ${part[k++]}`;
        title = `${prefix} — ${restTitle}`;
      }
    }
    const restLines = part.slice(k);
    if (!restLines.length) {
      const inlineIntro = /^(.+?»)\s*[.,;:]?\s*(вводящ[а-яё]*\s*[–—−-].+)$/i.exec(title);
      if (inlineIntro) {
        title = inlineIntro[1].trim();
        restLines.push(inlineIntro[2].trim());
      }
    }
    const top = n === 0 ? -Infinity : evLines[s].cy - 3;
    const bottom = n + 1 < starts.length ? evLines[starts[n + 1]].cy - 3 : Infinity;
    const times = starts.length === 1 ? timeLines : timeLines.filter((t) => t.cy >= top && t.cy < bottom);
    return { title, lines: restLines, timeText: times.map((t) => t.text).join(' ') };
  });
}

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
