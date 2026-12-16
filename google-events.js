// Google stores recurring series separately from moved and cancelled occurrences.
const GoogleEvents = (() => {
  const { dateKey, parseDateKey, isAllowedUrl } = CalendarData;
  const day = 86400000;
  const formatters = new Map();
  const pad = n => String(n).padStart(2, "0");

  // RRule works in floating wall time. Apply the series time zone per occurrence
  // so a daylight-saving change does not shift the meeting in its own zone.
  function wall(ms, zone) {
    if (!zone) return ms;
    if (!formatters.has(zone)) formatters.set(zone, new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }));
    const parts = Object.fromEntries(formatters.get(zone).formatToParts(ms).map(p => [p.type, p.value]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  }
  function instant(local, zone) {
    let ms = local;
    for (let i = 0; i < 3; i++) {
      const diff = local - wall(ms, zone);
      if (!diff) break;
      ms += diff;
    }
    return ms;
  }
  function stamp(start) {
    if (start.date) return Date.parse(start.date);
    if (start.timeZone && !/(Z|[+-]\d\d:\d\d)$/.test(start.dateTime)) {
      return instant(Date.parse(start.dateTime + "Z"), start.timeZone);
    }
    return Date.parse(start.dateTime);
  }
  function floatingRule(line, zone) {
    return line.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/g,
      (_, y, m, d, h, min, s) => new Date(wall(Date.UTC(y,m-1,d,h,min,s), zone))
        .toISOString().slice(0,19).replace(/[-:]/g, ""));
  }

  function createIndex(calendars, category) {
    const singles = [], series = [], excluded = new Set();
    const key = (cal, id, ms) => JSON.stringify([cal.id, id, ms]);
    for (const cal of calendars) {
      for (const row of cal.rows) {
        if (row.recurringEventId && row.originalStartTime) {
          excluded.add(key(cal, row.recurringEventId, stamp(row.originalStartTime)));
        }
        if (row.status === "cancelled" || !row.start) continue;
        const allDay = Boolean(row.start.date);
        const start = stamp(row.start);
        if (!Number.isFinite(start)) throw new Error("Google 일정의 시작 날짜를 읽지 못했습니다.");
        const duration = Math.max(1, (row.end ? stamp(row.end) : start) - start || (allDay ? day : 1));
        const base = { cal, row, start, duration, allDay };
        if (!row.recurrence?.length) {
          singles.push(base);
          continue;
        }
        const zone = allDay ? null : row.start.timeZone || cal.timeZone || "UTC";
        const lines = row.recurrence.map(line => floatingRule(line, zone)).join("\n");
        // For a multi-line rule set the parser reads DTSTART from the text.
        const dtstart = new Date(wall(start, zone)).toISOString().slice(0,19).replace(/[-:]/g, "");
        const rule = rrule.rrulestr("DTSTART:" + dtstart + "Z\n" + lines, { cache: false });
        series.push({ ...base, zone, rule });
      }
    }

    let cacheMonth, byId = new Map(), byDate = new Map();
    function expand(date) {
      const year = date.getFullYear(), month = date.getMonth();
      const from = new Date(year, month - 1, 1), until = new Date(year, month + 2, 1);
      const items = new Map(), dates = new Map();
      function add({ cal, row, duration, allDay }, ms) {
        if (ms >= +until + day || ms + duration < +from - day || excluded.has(key(cal, row.id, ms))) return;
        const start = new Date(ms), last = new Date(ms + duration - 1);
        const firstKey = allDay ? start.toISOString().slice(0,10) : dateKey(start);
        const lastKey = allDay ? last.toISOString().slice(0,10) : dateKey(last);
        const id = "gcal:" + key(cal, row.id, ms);
        const links = [...new Set([row.htmlLink, row.hangoutLink].filter(isAllowedUrl))];
        const item = { id, google: cal.name, type: category, title: row.summary || "제목 없는 일정",
          date: firstKey, endDate: lastKey, allDay, time: allDay ? "" : pad(start.getHours()) + ":" + pad(start.getMinutes()),
          memo: row.location || "", links, completed: false };
        items.set(id, item);
        const cursor = parseDateKey(firstKey);
        if (cursor < from) cursor.setTime(+from);
        for (; cursor < until && dateKey(cursor) <= lastKey; cursor.setDate(cursor.getDate()+1)) {
          const date = dateKey(cursor);
          if (!dates.has(date)) dates.set(date, []);
          dates.get(date).push(item);
        }
      }
      for (const single of singles) add(single, single.start);
      for (const entry of series) {
        if (entry.start > +until + day) continue;
        const starts = entry.rule.between(new Date(+from - entry.duration - day), new Date(+until + day), true);
        for (const start of starts) add(entry, instant(+start, entry.zone));
      }
      byId = items;
      byDate = dates;
      cacheMonth = dateKey(date).slice(0,7);
    }
    return {
      prepare(date) {
        if (cacheMonth !== dateKey(date).slice(0,7)) expand(date);
      },
      on(key) { return byDate.get(key) || []; },
      find(id) { return byId.get(id); },
    };
  }
  return { createIndex };
})();
