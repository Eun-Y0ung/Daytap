const CalendarData = (() => {
  const STORAGE_KEY = "connected-calendar-events-v1";
  const CATEGORY_KEY = "connected-calendar-categories-v1";
  const defaultCategories = {
    assignment: { label: "과제", color: "#db7f8e" },
    appointment: { label: "약속", color: "#778384" },
    personal: { label: "개인", color: "#a68491" },
    other: { label: "기타", color: "#604d53" },
  };

  function dateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseDateKey(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function isValidDateKey(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      dateKey(parseDateKey(value)) === value;
  }

  function dayDifference(from, to) {
    const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
    const [toYear, toMonth, toDay] = to.split("-").map(Number);
    return (Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) / 86400000;
  }

  function isValidTime(value) {
    return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function isAllowedUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }

  function loadCategories() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(CATEGORY_KEY)) || {};
    } catch (error) {
      console.warn("저장된 카테고리를 불러오지 못했습니다.", error);
    }
    const categories = Object.fromEntries(Object.entries(defaultCategories).map(([key, fallback]) => {
      const entry = saved[key] || {};
      return [key, {
        label: typeof entry.label === "string" && entry.label.trim() ? entry.label.trim() : fallback.label,
        color: typeof entry.color === "string" && /^#[0-9a-fA-F]{6}$/.test(entry.color) ? entry.color : fallback.color,
      }];
    }));
    for (const [key, entry] of Object.entries(saved)) {
      if (!/^category-[a-z\d-]+$/.test(key) || !entry || typeof entry.label !== "string" ||
          !entry.label.trim() || !/^#[\da-f]{6}$/i.test(entry.color)) continue;
      categories[key] = { label: entry.label.trim(), color: entry.color };
    }
    return categories;
  }

  function normalizeEvent(event, categories) {
    if (!event || typeof event.id !== "string" || typeof event.title !== "string" ||
        !isValidDateKey(event.date) || typeof event.type !== "string" || !Object.hasOwn(categories, event.type)) return null;
    const rawLinks = Array.isArray(event.links) ? event.links : [event.link];
    return {
      id: event.id,
      title: event.title,
      date: event.date,
      endDate: isValidDateKey(event.endDate) && event.endDate >= event.date ? event.endDate : event.date,
      time: isValidTime(event.time) ? event.time : "",
      type: event.type,
      links: rawLinks.filter((link) => typeof link === "string" && link.trim() && isAllowedUrl(link.trim()))
        .map((link) => link.trim()),
      memo: typeof event.memo === "string" ? event.memo : "",
      completed: event.completed === true,
    };
  }

  function loadEvents(categories) {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(stored) ? stored.map((event) => normalizeEvent(event, categories)).filter(Boolean) : [];
    } catch (error) {
      console.warn("저장된 일정을 불러오지 못했습니다.", error);
      return [];
    }
  }

  function eventsOnDate(events, date, includeCompleted = true) {
    const key = typeof date === "string" ? date : dateKey(date);
    return events.filter((event) => event.date <= key && event.endDate >= key &&
      (includeCompleted || !event.completed))
      .sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title, "ko"));
  }

  const ROUTINE_KEY = "daytab-routines-v1";
  function loadRoutines(categories) {
    try {
      const saved = JSON.parse(localStorage.getItem(ROUTINE_KEY) || "[]");
      return saved.filter(series => typeof series?.id === "string" && series.records &&
        Array.isArray(series.rules) && series.rules.every(rule =>
          isValidDateKey(rule.date) && (!rule.endDate || isValidDateKey(rule.endDate)) &&
          Array.isArray(rule.days) && Object.hasOwn(categories, rule.type)));
    } catch (error) {
      console.warn("루틴을 불러오지 못했습니다.", error);
      return [];
    }
  }

  function ruleOn(series, key) {
    return series.rules.find(rule => rule.date <= key && (!rule.endDate || key <= rule.endDate));
  }

  function routineOn(series, key, categories) {
    const record = series.records[key];
    if (record?.skipped) return null;
    const rule = ruleOn(series, key);
    if (!record?.completed && !rule?.days.includes(parseDateKey(key).getDay())) return null;
    const fields = record?.completed || { ...rule, ...record?.override };
    const time = record?.completed ? fields.time : rule.time && fields.time;
    const item = normalizeEvent({ ...fields, id: `routine:${series.id}:${key}`,
      date: key, endDate: key, time, completed: Boolean(record?.completed) }, categories);
    return item && { ...item, routineId: series.id };
  }

  // Completed occurrences retain their original fields even when their rule changes.
  function replaceFutureRules(series, from, replacement) {
    const previous = parseDateKey(from);
    previous.setDate(previous.getDate() - 1);
    series.rules = series.rules.filter(rule => rule.date < from);
    const last = series.rules.at(-1);
    if (last && (!last.endDate || last.endDate >= from)) last.endDate = dateKey(previous);
    if (replacement) series.rules.push(replacement);
    for (const key of Object.keys(series.records)) {
      if (key < from || series.records[key].completed) continue;
      if (!replacement || key === from) delete series.records[key];
    }
  }

  return { ROUTINE_KEY, loadRoutines, ruleOn, routineOn, replaceFutureRules,
    STORAGE_KEY, CATEGORY_KEY, dateKey, parseDateKey, isValidDateKey, isValidTime, dayDifference,
    isAllowedUrl, loadCategories, loadEvents, eventsOnDate };
})();
