const { STORAGE_KEY, CATEGORY_KEY, dateKey, parseDateKey, isValidDateKey, isValidTime, dayDifference,
  isAllowedUrl, loadCategories, loadEvents, eventsOnDate } = CalendarData;
let typeInfo = loadCategories();

const calendarGrid = document.querySelector("#calendar-grid");
const currentMonthLabel = document.querySelector("#current-month");
const monthSelect = document.querySelector("#month-select");
const yearSelect = document.querySelector("#year-select");
const tasksDate = document.querySelector("#tasks-date");
const carryOpen = document.querySelector("#carry-open");
const carryDialog = document.querySelector("#carry-dialog");
const carryList = document.querySelector("#carry-list");
const carryAll = document.querySelector("#carry-all");
const carrySubmit = document.querySelector("#carry-submit");
const eventForm = document.querySelector("#event-form");
const eventDateInput = document.querySelector("#event-date");
const eventEndDateInput = document.querySelector("#event-end-date");
const eventTimeInput = document.querySelector("#event-time");
const eventTimeField = document.querySelector("#event-time-field");
const eventTypeInput = document.querySelector("#event-type");
const eventDialog = document.querySelector("#event-dialog");
const completeButton = eventForm.querySelector(".complete-button");
const itemContext = document.querySelector("#item-context");
const settingsDialog = document.querySelector("#settings-dialog");
const newCategoryForm = document.querySelector("#new-category-form");
const newCategoryMessage = document.querySelector("#new-category-message");
const categoryForm = document.querySelector("#category-form");
const categoryFields = document.querySelector("#category-fields");
const categoryMessage = document.querySelector("#category-message");
const categoryList = document.querySelector("#category-list");
const eventLinks = document.querySelector("#event-links");
const formMessage = document.querySelector("#form-message");
const formHeading = document.querySelector("#form-heading");
const cancelEditButton = document.querySelector("#cancel-edit");
const weeklyGrid = document.querySelector("#weekly-grid");
const weeklyCard = weeklyGrid.closest(".weekly-card");
const weeklyHeading = document.querySelector("#weekly-heading");

const today = startOfDay(new Date());
let viewedMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let selectedDate = today;
let events = loadEvents(typeInfo);
const { ROUTINE_KEY, loadRoutines, routineOn, ruleOn, replaceFutureRules } = CalendarData;
const routines = loadRoutines(typeInfo);
const repeatOptions = document.querySelector("#repeat-options");
const routineKind = document.querySelector("#routine-kind");
const daily = document.querySelector("#repeat-daily");
const manageRoutine = document.querySelector("#manage-routine");
const endRoutine = document.querySelector("#end-routine");
const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
let routineEditor = null;
let editingEventId = null;
let draggedEventId = null;
let draggedFromDate = null;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDate(a, b) {
  return dateKey(a) === dateKey(b);
}

function applyCategoryStyle(element, type) {
  element.style.setProperty("--category-color", typeInfo[type].color);
}

function renderCategoryOptions() {
  const selected = eventTypeInput.value;
  eventTypeInput.replaceChildren(...Object.entries(typeInfo).map(([key, info]) => new Option(info.label, key)));
  if (Object.hasOwn(typeInfo, selected)) eventTypeInput.value = selected;
}

function renderCategoryFields() {
  categoryFields.replaceChildren();
  Object.entries(typeInfo).forEach(([key, info]) => appendCategoryField(key, info));
  categoryMessage.textContent = "";
}

function appendCategoryField(key, info) {
  const row = document.createElement("div");
  row.className = "category-row";
  const label = document.createElement("label");
  label.textContent = "카테고리명";
  const name = document.createElement("input");
  name.type = "text";
  name.maxLength = 20;
  name.required = true;
  name.value = info.label;
  name.dataset.category = key;
  const colorLabel = document.createElement("label");
  colorLabel.textContent = "색상";
  const color = document.createElement("input");
  color.type = "color";
  color.value = info.color;
  color.dataset.categoryColor = key;
  label.append(name);
  colorLabel.append(color);
  row.append(colorLabel, label);
  categoryFields.append(row);
}

function saveCategories(next) {
  localStorage.setItem(CATEGORY_KEY, JSON.stringify(next));
  typeInfo = next;
  renderCategoryOptions();
  renderAll();
}

function hasDuplicateCategoryLabels(labels) {
  return new Set(labels.map((label) => label.toLocaleLowerCase("ko"))).size !== labels.length;
}

function saveEvents() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
}

function formatFullDate(date) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric", month: "long", day: "numeric", weekday: "short",
  }).format(date);
}

function getEventsForDate(date, includeCompleted = true) {
  const key = dateKey(date);
  const occurrences = routines.map(series => routineOn(series, key, typeInfo)).filter(Boolean);
  const local = GoogleCalendar.replacedLegacy() ? events.filter(item => !item.id.startsWith("google:")) : events;
  return eventsOnDate(local.concat(occurrences, GoogleCalendar.on(key)), key, includeCompleted);
}

function findItem(id) {
  if (id?.startsWith("gcal:")) return GoogleCalendar.find(id);
  if (!id?.startsWith("routine:")) return events.find(item => item.id === id);
  const [, seriesId, key] = id.split(":");
  const series = routines.find(entry => entry.id === seriesId);
  return series && routineOn(series, key, typeInfo);
}

function saveRoutines() {
  localStorage.setItem(ROUTINE_KEY, JSON.stringify(routines));
}

function routineRecord(item) {
  const series = routines.find(entry => entry.id === item.routineId);
  return series.records[item.date] ??= {};
}

function routineFields({ title, type, links, memo, time }) {
  return { title, type, links, memo, time };
}

function setTimeField(enabled) {
  eventTimeField.hidden = !enabled;
  eventTimeInput.disabled = !enabled;
  eventTimeInput.required = enabled;
}

routineKind.addEventListener("change", () => setTimeField(eventForm.elements.routineKind.value === "event"));

const weekdays = dayNames.map((name, index) => {
  const label = document.createElement("label");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.value = index;
  check.setAttribute("aria-label", name + "요일");
  check.addEventListener("change", () => {
    daily.checked = weekdays.every(day => day.checked);
  });
  label.append(check, name);
  document.querySelector("#repeat-days").append(label);
  return check;
});
daily.addEventListener("change", () => weekdays.forEach(day => { day.checked = daily.checked; }));

function firstOccurrence(rule) {
  const date = parseDateKey(rule.date);
  for (let offset = 0; offset < 7; offset++) {
    if (rule.endDate && dateKey(date) > rule.endDate) break;
    if (rule.days.includes(date.getDay())) return date;
    date.setDate(date.getDate() + 1);
  }
  return null;
}

function openRoutineEditor(series = null, from = dateKey(selectedDate), origin = null) {
  const rule = series && ruleOn(series, from);
  if (series && !rule) return;
  settingsDialog.close();
  openItemForm({ task: !rule?.time, item: rule, recurring: true });
  routineEditor = { series, from, origin };
  eventDateInput.value = from;
  eventDateInput.readOnly = Boolean(series);
  eventEndDateInput.value = rule?.endDate || "";
  weekdays.forEach((day, i) => { day.checked = !rule || rule.days.includes(i); });
  daily.checked = weekdays.every(day => day.checked);
  endRoutine.hidden = !series;
  formHeading.textContent = series ? "루틴 관리 · 이날부터 수정" : "루틴 등록";
  document.querySelector("#submit-button").textContent = series ? "이날부터 저장" : "등록";
  itemContext.hidden = !series;
  itemContext.textContent = series ? `${from}부터 반복 규칙을 변경합니다. 완료 기록은 유지됩니다.` : "";
  if (series && series.rules.some(entry => entry.date > from)) {
    itemContext.textContent += " 이후에 예약한 규칙도 새 설정으로 바뀝니다.";
    eventEndDateInput.value = series.rules.at(-1).endDate || "";
  }
}

function renderRoutineList() {
  const list = document.querySelector("#routine-list");
  list.replaceChildren();
  const key = dateKey(selectedDate);
  for (const series of routines) {
    const rule = series.rules.find(entry => !entry.endDate || key <= entry.endDate);
    if (!rule) continue;
    const button = document.createElement("button");
    button.type = "button";
    const repeat = rule.days.length === 7 ? "매일" : rule.days.map(i => dayNames[i]).join("·");
    button.textContent = `↻ ${rule.title} · ${rule.time || "할 일"} · ${repeat}${key < rule.date ? " · " + rule.date + "부터" : ""}`;
    button.addEventListener("click", () => openRoutineEditor(series, key < rule.date ? rule.date : key));
    list.append(button);
  }
}

document.querySelector("#register-routine").addEventListener("click", () => openRoutineEditor());
manageRoutine.addEventListener("click", () => {
  const item = findItem(editingEventId);
  openRoutineEditor(routines.find(entry => entry.id === item.routineId), item.date, item.id);
});
endRoutine.addEventListener("click", () => {
  const { series, from } = routineEditor;
  if (!window.confirm(`${from}부터 루틴을 종료할까요? 이전 회차와 완료 기록, 복사한 일정은 유지됩니다.`)) return;
  replaceFutureRules(series, from);
  saveRoutines();
  eventDialog.close();
  renderAll();
});

function itemKind(item) {
  return item.time ? "일정" : "할 일";
}

function renderAll() {
  renderCalendar();
  renderTasks();
  renderWeek();
}

function overdueTasks() {
  const current = dateKey(new Date());
  return events.filter(item => !item.time && !item.completed && item.endDate < current);
}

function updateCarrySelection() {
  const count = carryList.querySelectorAll(":checked").length;
  carryAll.checked = count === carryList.childElementCount;
  carryAll.indeterminate = count > 0 && !carryAll.checked;
  carrySubmit.disabled = !count;
  carrySubmit.textContent = count ? `선택한 ${count}개 오늘로 이월` : "오늘로 이월";
}

carryOpen.addEventListener("click", () => {
  document.querySelector("#carry-description").textContent =
    `선택한 할 일을 기존 날짜에서 오늘(${dateKey(new Date())})로 옮깁니다.`;
  carryList.replaceChildren();
  overdueTasks().sort((a, b) => b.endDate.localeCompare(a.endDate)).forEach(task => {
    const row = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.name = "task";
    check.value = task.id;
    const text = document.createElement("span");
    const info = document.createElement("small");
    info.textContent = `${task.endDate} · ${typeInfo[task.type].label}`;
    text.append(task.title, info);
    row.append(check, text);
    carryList.append(row);
  });
  updateCarrySelection();
  carryDialog.showModal();
});
document.querySelector("#carry-close").addEventListener("click", () => carryDialog.close());
carryList.addEventListener("change", updateCarrySelection);
carryAll.addEventListener("change", () => {
  carryList.querySelectorAll("input").forEach(check => { check.checked = carryAll.checked; });
  updateCarrySelection();
});
document.querySelector("#carry-form").addEventListener("submit", event => {
  event.preventDefault();
  const ids = new Set(new FormData(event.currentTarget).getAll("task"));
  const now = new Date();
  overdueTasks().filter(task => ids.has(task.id)).forEach(task => {
    shiftDates(task, task.date, dateKey(now));
  });
  saveEvents();
  carryDialog.close();
  selectDate(now);
});

function renderTasks() {
  const overdueCount = overdueTasks().length;
  carryOpen.hidden = !overdueCount;
  carryOpen.textContent = `미완료 할 일 ${overdueCount}개 이월하기 →`;
  tasksDate.textContent = formatFullDate(selectedDate);
  categoryList.replaceChildren();
  const tasks = getEventsForDate(selectedDate).filter((item) => !item.time && !item.allDay);

  Object.entries(typeInfo).forEach(([key, info]) => {
    const category = document.createElement("li");
    category.className = "task-category";
    applyCategoryStyle(category, key);
    const header = document.createElement("div");
    header.className = "task-category-header";
    const name = document.createElement("h3");
    name.textContent = info.label;
    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-task";
    add.textContent = "+";
    add.setAttribute("aria-label", `${info.label} 카테고리에 할 일 추가`);
    add.setAttribute("aria-haspopup", "dialog");
    add.addEventListener("click", () => openItemForm({ task: true, category: key }));
    header.append(name, add);
    category.append(header);

    const list = document.createElement("ul");
    list.className = "task-list";
    tasks.filter((task) => task.type === key).forEach((task) => list.append(createTaskRow(task)));
    if (list.childElementCount) category.append(list);
    categoryList.append(category);
  });
}

function createTaskRow(task) {
  const row = document.createElement("li");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "task-check";
  check.checked = task.completed;
  check.setAttribute("aria-label", `${task.title} 완료`);
  check.addEventListener("change", () => setCompletion(task, check.checked));
  const title = document.createElement("button");
  title.type = "button";
  title.className = "task-title";
  title.draggable = true;
  title.title = "주간 시간표로 드래그해 일정 복사";
  title.dataset.eventId = task.id;
  title.addEventListener("dragstart", handleEventDragStart);
  title.addEventListener("dragend", handleEventDragEnd);
  title.textContent = task.title;
  if (task.routineId) {
    title.classList.add("routine-title");
    title.setAttribute("aria-label", `${task.title} 루틴`);
  }
  title.setAttribute("aria-haspopup", "dialog");
  title.addEventListener("click", () => showItemDetails(task.id));
  row.append(check, title);
  return row;
}

function renderCalendar() {
  GoogleCalendar.prepare(selectedDate);
  const year = viewedMonth.getFullYear();
  const month = viewedMonth.getMonth();
  currentMonthLabel.textContent = `${year}년 ${month + 1}월`;
  monthSelect.value = month;
  if (!Array.from(yearSelect.options).some((option) => Number(option.value) === year)) {
    yearSelect.replaceChildren();
    for (let optionYear = year - 10; optionYear <= year + 10; optionYear += 1) {
      yearSelect.add(new Option(`${optionYear}년`, optionYear));
    }
  }
  yearSelect.value = year;
  calendarGrid.replaceChildren();

  const firstVisibleDate = new Date(year, month, 1 - new Date(year, month, 1).getDay());
  const visibleDays = Math.ceil((new Date(year, month, 1).getDay() + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  for (let index = 0; index < visibleDays; index += 1) {
    const cellDate = new Date(firstVisibleDate);
    cellDate.setDate(firstVisibleDate.getDate() + index);
    const dayButton = document.createElement("button");
    dayButton.type = "button";
    dayButton.className = "calendar-day";
    dayButton.dataset.date = dateKey(cellDate);

    if (cellDate.getMonth() !== month) dayButton.classList.add("outside");
    if (sameDate(cellDate, today)) dayButton.classList.add("today");
    if (sameDate(cellDate, selectedDate)) dayButton.classList.add("selected");
    dayButton.setAttribute("aria-pressed", String(sameDate(cellDate, selectedDate)));

    const number = document.createElement("span");
    number.className = "day-number";
    number.textContent = cellDate.getDate();
    dayButton.append(number);

    const cellEvents = getEventsForDate(cellDate, false);
    const scheduledCount = cellEvents.filter((item) => item.time || item.allDay).length;
    dayButton.setAttribute("aria-label", `${formatFullDate(cellDate)}, 할 일 ${cellEvents.length - scheduledCount}개, 일정 ${scheduledCount}개`);
    if (cellEvents.length) {
      const chips = document.createElement("span");
      chips.className = "event-chips";
      cellEvents.forEach((event) => {
        const chip = document.createElement("span");
        chip.className = "event-chip";
        applyCategoryStyle(chip, event.type);
        chip.draggable = !event.google && !(event.routineId && event.time);
        chip.dataset.eventId = event.id;
        chip.title = event.routineId ? `↻ ${event.title} · ${event.time || "시간표에 복사"}` : `“${event.title}” ${itemKind(event)} · 다른 날짜로 이동`;
        if (event.google) chip.title = `${event.title} · ${event.time || "종일"} · ${event.google}`;
        chip.addEventListener("dragstart", handleEventDragStart);
        chip.addEventListener("dragend", handleEventDragEnd);
        chips.append(chip);
      });
      dayButton.append(chips);
    }

    dayButton.addEventListener("dragenter", handleDayDragEnter);
    dayButton.addEventListener("dragover", handleDayDragOver);
    dayButton.addEventListener("dragleave", handleDayDragLeave);
    dayButton.addEventListener("drop", handleDayDrop);
    dayButton.addEventListener("click", () => {
      selectDate(cellDate);
      calendarGrid.querySelector(".selected")?.focus();
    });
    calendarGrid.append(dayButton);
  }
}

function handleEventDragStart(event) {
  draggedEventId = event.currentTarget.dataset.eventId;
  draggedFromDate = event.currentTarget.closest(".calendar-day")?.dataset.date ?? dateKey(selectedDate);
  event.currentTarget.classList.add("dragging");
  event.dataTransfer.effectAllowed = "copyMove";
  event.dataTransfer.setData("text/plain", draggedEventId);
}

function handleEventDragEnd(event) {
  event.currentTarget.classList.remove("dragging");
  draggedEventId = null;
  draggedFromDate = null;
  clearDropTargets();
}

function handleDayDragEnter(event) {
  if (!draggedEventId || draggedEventId.startsWith("routine:")) return;
  event.preventDefault();
  event.currentTarget.classList.add("drop-target");
}

function handleDayDragOver(event) {
  if (!draggedEventId || draggedEventId.startsWith("routine:")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  event.currentTarget.classList.add("drop-target");
}

function handleDayDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) {
    event.currentTarget.classList.remove("drop-target");
  }
}

function handleDayDrop(event) {
  event.preventDefault();
  const eventId = draggedEventId;
  const sourceDate = draggedFromDate;
  draggedEventId = null;
  draggedFromDate = null;
  if (eventId) moveEventToDate(eventId, event.currentTarget.dataset.date, sourceDate);
  clearDropTargets();
}

function clearDropTargets() {
  weeklyGrid.querySelectorAll("[data-drop-time]").forEach(clearTimePreview);
  calendarGrid.querySelectorAll(".drop-target").forEach((day) => day.classList.remove("drop-target"));
}

function shiftDates(target, sourceDate, targetDate) {
  const offset = dayDifference(sourceDate, targetDate);
  const start = parseDateKey(target.date);
  const end = parseDateKey(target.endDate);
  start.setDate(start.getDate() + offset);
  end.setDate(end.getDate() + offset);
  target.date = dateKey(start);
  target.endDate = dateKey(end);
}

function moveEventToDate(eventId, targetDate, sourceDate) {
  const target = events.find((event) => event.id === eventId);
  if (!target || !sourceDate || sourceDate === targetDate) return;
  shiftDates(target, sourceDate, targetDate);
  saveEvents();
  selectDate(parseDateKey(targetDate));
}

function selectDate(date) {
  selectedDate = startOfDay(date);
  viewedMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  renderAll();
}

function showItemDetails(id) {
  const item = findItem(id);
  if (item) openItemForm({ task: !item.time && !item.allDay, item, viewing: true });
}

function renderDetailLinks(event) {
  const container = document.querySelector("#detail-links");
  container.replaceChildren();
  if (event.links.length) {
    const links = document.createElement("div");
    links.className = "event-links";
    event.links.forEach((url, index) => {
      const link = document.createElement("a");
      link.className = "link-button";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${index + 1}. ${url} ↗`;
      links.append(link);
    });
    if (event.links.length > 1) {
      const start = document.createElement("button");
      start.type = "button";
      start.className = "link-button start-work";
      start.textContent = `작업 시작 · 링크 ${event.links.length}개 모두 열기 ↗`;
      const hint = document.createElement("p");
      hint.className = "event-detail";
      hint.setAttribute("role", "status");
      start.addEventListener("click", () => {
        links.querySelectorAll("a").forEach(link => link.click());
        hint.textContent = "일부 탭이 열리지 않았다면 이 사이트의 팝업을 허용하거나 아래 링크를 개별로 열어 주세요.";
      });
      container.append(start, hint);
    }
    container.append(links);
  } else {
    container.textContent = "등록된 링크 없음";
  }
}

function newEventId() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}

function selectedWeekDates() {
  const firstDate = new Date(selectedDate);
  firstDate.setDate(firstDate.getDate() - firstDate.getDay());
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(firstDate);
    date.setDate(date.getDate() + index);
    return date;
  });
}

function clearTimePreview(timeline) {
  delete timeline.dataset.dropTime;
  timeline.style.removeProperty("--drop-offset");
}

function enableTaskDrop(timeline, date, firstHour) {
  function slotAt(event) {
    const bounds = timeline.getBoundingClientRect();
    const hourHeight = parseFloat(getComputedStyle(timeline).getPropertyValue("--hour-height"));
    const offset = Math.max(0, Math.floor((event.clientY - bounds.top) / hourHeight * 2)) / 2;
    const hour = firstHour + offset;
    if (hour >= 24) return null;
    return { offset, time: String(Math.floor(hour)).padStart(2, "0") + (hour % 1 ? ":30" : ":00") };
  }
  function draggedTask() {
    const item = draggedEventId && findItem(draggedEventId);
    return item && !item.time ? item : null;
  }
  timeline.addEventListener("dragover", event => {
    if (!draggedTask()) return;
    const slot = slotAt(event);
    if (!slot) return clearTimePreview(timeline);
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    timeline.dataset.dropTime = slot.time;
    timeline.style.setProperty("--drop-offset", slot.offset);
  });
  timeline.addEventListener("dragleave", event => {
    if (!timeline.contains(event.relatedTarget)) clearTimePreview(timeline);
  });
  timeline.addEventListener("drop", event => {
    event.preventDefault();
    const task = draggedTask();
    const slot = slotAt(event);
    if (!task || !slot) return;
    const copy = { ...task, id: newEventId(), links: [...task.links], time: slot.time };
    delete copy.routineId;
    shiftDates(copy, draggedFromDate, dateKey(date));
    events.push(copy);
    draggedEventId = draggedFromDate = null;
    clearDropTargets();
    saveEvents();
    renderCalendar();
    renderWeek();
  });
}

function renderWeek() {
  const weekDates = selectedWeekDates();
  const lastDate = weekDates[6];
  const weekNames = ["일", "월", "화", "수", "목", "금", "토"];
  const weekNumber = Math.ceil((lastDate.getDate() +
    new Date(lastDate.getFullYear(), lastDate.getMonth(), 1).getDay()) / 7);
  weeklyHeading.textContent = `${lastDate.getMonth() + 1}월 ${weekNumber}주차`;

  const days = weekDates.map(date => getEventsForDate(date));
  const weekEvents = days.map(items => items.filter(event => event.time));
  const hasAllDay = days.some(items => items.some(item => item.allDay));
  weeklyGrid.classList.toggle("has-all-day", hasAllDay);
  const times = weekEvents.flat().map((event) => timeInMinutes(event.time));
  const firstHour = Math.min(8, Math.floor(Math.min(...times) / 60));
  const lastHour = Math.max(21, Math.ceil((Math.max(...times) + 60) / 60));
  const hourCount = lastHour - firstHour;
  weeklyGrid.replaceChildren();
  weeklyGrid.style.setProperty("--hour-count", hourCount);

  const gutter = document.createElement("div");
  gutter.className = "time-gutter";
  gutter.setAttribute("aria-hidden", "true");
  const ticks = document.createElement("div");
  ticks.className = "time-ticks";
  for (let hour = firstHour; hour < lastHour; hour += 1) {
    const tick = document.createElement("span");
    if (hour < 24) tick.textContent = `${String(hour).padStart(2, '0')}:00`;
    ticks.append(tick);
  }
  if (hasAllDay) {
    const label = document.createElement("span");
    label.className = "all-day-label";
    label.textContent = "종일";
    gutter.append(label);
  }
  gutter.append(ticks);
  weeklyGrid.append(gutter);

  const columnWidths = [];
  weekDates.forEach((date, index) => {
    const column = document.createElement("article");
    column.className = "week-day";
    const isToday = sameDate(date, today);
    const isSelected = sameDate(date, selectedDate);

    const head = document.createElement("button");
    head.type = "button";
    head.className = "week-day-head";
    head.dataset.date = dateKey(date);
    head.setAttribute("aria-pressed", String(isSelected));
    head.setAttribute("aria-label", formatFullDate(date));
    if (isToday) head.setAttribute("aria-current", "date");
    head.addEventListener("click", () => {
      selectDate(date);
      weeklyGrid.querySelector(".week-day-head[aria-pressed='true']").focus({ preventScroll: true });
    });
    const name = document.createElement("span");
    name.className = "week-name";
    name.textContent = weekNames[index];
    const dateLabel = document.createElement("span");
    dateLabel.className = "week-date";
    dateLabel.textContent = String(date.getDate()).padStart(2, "0");
    head.append(name, dateLabel);

    const timeline = document.createElement("div");
    timeline.className = "timeline";
    enableTaskDrop(timeline, date, firstHour);
    const laneEnds = [];
    weekEvents[index].forEach((event) => {
      const card = createWeekEvent(event);

      // Each start time gets a one-hour display slot. Simultaneous cards get separate lanes.
      const minutes = timeInMinutes(event.time);
      const freeLane = laneEnds.findIndex((end) => end <= minutes);
      const lane = freeLane === -1 ? laneEnds.length : freeLane;
      laneEnds[lane] = minutes + 60;
      card.style.setProperty("--hour-offset", minutes / 60 - firstHour);
      card.style.setProperty("--lane", lane);
      timeline.append(card);
    });
    const lanes = Math.max(1, laneEnds.length);
    timeline.style.setProperty("--lanes", lanes);
    columnWidths.push(`minmax(${100 * lanes}px, ${lanes}fr)`);
    column.append(head);
    if (hasAllDay) {
      const strip = document.createElement("div");
      strip.className = "all-day-strip";
      for (const item of days[index].filter(event => event.allDay)) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = item.title;
        button.title = item.title;
        applyCategoryStyle(button, item.type);
        button.addEventListener("click", () => showItemDetails(item.id));
        strip.append(button);
      }
      column.append(strip);
    }
    column.append(timeline);
    weeklyGrid.append(column);
  });
  weeklyGrid.style.setProperty("--week-columns", columnWidths.join(" "));
  const scrollArea = weeklyGrid.parentElement;
  const selected = weeklyGrid.querySelector(".week-day-head[aria-pressed='true']").getBoundingClientRect();
  const scrollBounds = scrollArea.getBoundingClientRect();
  const gutterWidth = gutter.offsetWidth;
  if (selected.left < scrollBounds.left + gutterWidth || selected.right > scrollBounds.right) {
    scrollArea.scrollLeft += selected.left - scrollBounds.left - gutterWidth - 3;
  }
}

function timeInMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function createWeekEvent(event) {
  const item = document.createElement("article");
  item.className = "week-event";
  item.classList.toggle("completed", event.completed);
  applyCategoryStyle(item, event.type);
  const title = document.createElement("button");
  title.type = "button";
  title.className = "week-event-title";
  if (event.routineId) {
    title.classList.add("routine-title");
    title.setAttribute("aria-label", `${event.title} 일정 루틴`);
  }
  title.textContent = event.title;
  title.title = event.title;
  title.setAttribute("aria-haspopup", "dialog");
  title.addEventListener("click", () => showItemDetails(event.id));
  item.append(title);
  const detail = document.createElement("span");
  detail.className = "week-event-detail";
  detail.textContent = event.completed ? `${event.time} · 완료` : event.time;
  item.append(detail);
  if (event.links.length) {
    const link = document.createElement("a");
    link.href = event.links[0];
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "↗";
    link.setAttribute("aria-label", `${event.title} 관련 페이지 열기${event.links.length > 1 ? ' (첫 번째 링크)' : ''}`);
    item.append(link);
  }
  return item;
}

function createLinkField(value = "") {
  const row = document.createElement("div");
  row.className = "link-field-row";
  const input = document.createElement("input");
  input.type = "url";
  input.name = "links";
  input.inputMode = "url";
  input.placeholder = "https://example.com";
  input.value = value;
  input.setAttribute("aria-label", "관련 링크");
  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "remove-link-button";
  removeButton.textContent = "삭제";
  removeButton.addEventListener("click", () => {
    if (eventLinks.children.length === 1) input.value = "";
    else row.remove();
  });
  row.append(input, removeButton);
  eventLinks.append(row);
}

function openItemForm({ task = false, category, item, viewing = false, recurring = false } = {}) {
  eventForm.classList.toggle("google-view", Boolean(item?.google));
  routineEditor = null;
  repeatOptions.hidden = !recurring;
  routineKind.hidden = routineKind.disabled = !recurring;
  endRoutine.hidden = true;
  eventDateInput.readOnly = false;
  document.querySelector("#submit-button").textContent = "저장";
  const series = item?.routineId && routines.find(entry => entry.id === item.routineId);
  manageRoutine.hidden = !viewing || !series || !ruleOn(series, item.date);
  eventForm.querySelector(".edit-button").textContent = series ? "이번만 수정" : "수정";
  const remove = eventForm.querySelector(".delete-button");
  remove.textContent = series ? "이번만 건너뛰기" : "삭제";
  remove.hidden = Boolean(series && item.completed);
  eventForm.classList.toggle("viewing", viewing);
  itemContext.hidden = !item || (!task && !series && !item.completed);
  if (item) {
    const dates = item.date === item.endDate ? item.date : `${item.date} ~ ${item.endDate}`;
    itemContext.textContent = [task && typeInfo[item.type].label, (task || series) && dates, item.completed && "완료"]
      .filter(Boolean).join(" · ");
  }
  editingEventId = item?.id ?? null;
  eventForm.reset();
  if (recurring) eventForm.elements.routineKind.value = task ? "task" : "event";
  document.querySelector("#event-title-label").textContent = recurring || series ? "루틴 이름" : task ? "할 일 이름" : "제목";
  eventDateInput.closest(".field-row").hidden = !recurring && Boolean(task || series);
  eventTypeInput.closest(".field-row").hidden = task && !recurring;
  eventLinks.replaceChildren();
  const links = item?.links.length ? item.links : [""];
  links.forEach(createLinkField);
  eventForm.elements.title.value = item?.title ?? "";
  eventDateInput.value = item?.date ?? dateKey(selectedDate);
  eventEndDateInput.value = item && item.endDate !== item.date ? item.endDate : "";
  setTimeField(!task);
  eventTimeInput.value = item?.time ?? "";
  eventTypeInput.value = item?.type ?? category ?? eventTypeInput.options[0].value;
  eventForm.elements.memo.value = item?.memo ?? "";
  formHeading.textContent = `${task ? "할 일" : "일정"} ${viewing ? "상세" : item ? "수정" : "추가"}`;
  if (series) {
    formHeading.textContent = viewing ? "루틴 상세" : "루틴 · 이번만 수정";
    const rule = ruleOn(series, item.date);
    if (rule) itemContext.textContent += " · " + (rule.days.length === 7 ? "매일" : rule.days.map(i => dayNames[i]).join("·"));
  }
  formMessage.textContent = "";
  if (viewing) {
    if (item.google) {
      itemContext.hidden = false;
      itemContext.textContent = `Google 캘린더 · ${item.google} · 읽기 전용`;
      formHeading.textContent = item.allDay ? "종일 일정 상세" : "일정 상세";
    }
    for (const control of eventForm.querySelectorAll(".field > :is(input, select, textarea)")) {
      const label = control.labels[0];
      let value = label.querySelector(".field-value");
      if (!value) {
        value = document.createElement("span");
        value.className = "field-value detail-only";
        label.append(value);
      }
      value.textContent = control === eventTypeInput ? typeInfo[item.type].label : control.value || "없음";
      if (item.allDay && control === eventTimeInput) value.textContent = "종일";
    }
    renderDetailLinks(item);
    completeButton.querySelector("span").textContent = item.completed ? "완료 취소" : "완료";
    completeButton.querySelector("img").src = item.completed ? "assets/complete.svg" : "assets/incomplete.svg";
  }
  if (!eventDialog.open) eventDialog.showModal();
  if (item?.google) document.querySelector("#close-event-dialog").focus({ preventScroll: true });
  else if (viewing) eventForm.querySelector(".edit-button").focus({ preventScroll: true });
  else eventForm.elements.title.focus();
}

function closeEventDialog() {
  eventDialog.close();
}

function setCompletion(item, completed) {
  if (item.routineId) {
    const record = routineRecord(item);
    if (completed) record.completed = routineFields(item);
    else delete record.completed;
    saveRoutines();
    renderAll();
    return;
  } else {
    item.completed = completed;
    saveEvents();
  }
  renderCalendar();
  if (item.time) renderWeek();
  else renderTasks();
}

function deleteEvent(id) {
  const target = events.find((event) => event.id === id);
  if (!target || !window.confirm(`“${target.title}” 항목을 삭제할까요?`)) return;
  events = events.filter((event) => event.id !== id);
  eventDialog.close();
  saveEvents();
  renderAll();
}

document.querySelector("#add-link").addEventListener("click", () => createLinkField());
document.querySelector("#create-event").addEventListener("click", () => openItemForm());
document.querySelector("#close-event-dialog").addEventListener("click", closeEventDialog);
cancelEditButton.addEventListener("click", () => {
  if (routineEditor?.origin) showItemDetails(routineEditor.origin);
  else if (editingEventId) showItemDetails(editingEventId);
  else closeEventDialog();
});
completeButton.addEventListener("click", () => {
  const item = findItem(editingEventId);
  if (!item) return;
  setCompletion(item, !item.completed);
  if (!findItem(item.id)) return closeEventDialog();
  showItemDetails(item.id);
  completeButton.focus();
});
eventForm.querySelector(".edit-button").addEventListener("click", () => {
  const item = findItem(editingEventId);
  if (item) openItemForm({ task: !item.time, item });
});
eventForm.querySelector(".delete-button").addEventListener("click", () => {
  const item = findItem(editingEventId);
  if (!item?.routineId) return deleteEvent(editingEventId);
  if (!window.confirm(`${item.date} 회차만 건너뛸까요?`)) return;
  routineRecord(item).skipped = true;
  saveRoutines();
  closeEventDialog();
  renderAll();
});

function alignSettingsDrawer() {
  const { top, height } = weeklyCard.getBoundingClientRect();
  settingsDialog.style.setProperty("--settings-top", `${top + window.scrollY}px`);
  settingsDialog.style.setProperty("--settings-height", `${height}px`);
}

const settingsSizeObserver = new ResizeObserver(alignSettingsDrawer);
document.querySelector("#open-settings").addEventListener("click", () => {
  renderRoutineList();
  renderCategoryFields();
  alignSettingsDrawer();
  settingsDialog.showModal();
  settingsSizeObserver.observe(weeklyCard);
});
document.querySelector("#close-settings").addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("close", () => settingsSizeObserver.disconnect());
newCategoryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const labelInput = newCategoryForm.elements.label;
  const label = labelInput.value.trim();
  if (!label || label.length > 20) {
    newCategoryMessage.textContent = "카테고리 이름을 1~20자로 입력하세요.";
    labelInput.focus();
    return;
  }
  if (hasDuplicateCategoryLabels([...Object.values(typeInfo).map((category) => category.label), label])) {
    newCategoryMessage.textContent = "이미 사용 중인 이름입니다.";
    labelInput.focus();
    return;
  }
  const key = `category-${window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
  const category = { label, color: newCategoryForm.elements.color.value };
  saveCategories({ ...typeInfo, [key]: category });
  appendCategoryField(key, category);
  newCategoryForm.reset();
  newCategoryMessage.textContent = `‘${label}’ 카테고리를 추가했습니다.`;
});
categoryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const names = [...categoryFields.querySelectorAll("input[data-category]")];
  const labels = names.map((input) => input.value.trim());
  if (labels.some((label) => !label || label.length > 20)) {
    categoryMessage.textContent = "카테고리 이름을 1~20자로 입력하세요.";
    return;
  }
  if (hasDuplicateCategoryLabels(labels)) {
    categoryMessage.textContent = "카테고리명은 각각 다르게 입력하세요.";
    return;
  }
  const next = Object.fromEntries(names.map((input, index) => {
    const key = input.dataset.category;
    return [key, {
      label: labels[index],
      color: categoryFields.querySelector(`[data-category-color="${key}"]`).value,
    }];
  }));
  saveCategories(next);
  categoryMessage.textContent = "변경사항을 저장했습니다.";
});

function googleImportCategory() {
  const key = "category-google-calendar";
  const label = "Google 캘린더";
  if (Object.hasOwn(typeInfo, key)) return key;
  const existing = Object.keys(typeInfo).find((type) => typeInfo[type].label.toLocaleLowerCase("ko") === label.toLocaleLowerCase("ko"));
  if (existing) return existing;
  const category = { label, color: "#778384" };
  saveCategories({ ...typeInfo, [key]: category });
  appendCategoryField(key, category);
  return key;
}

eventForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (eventForm.classList.contains("viewing")) return;
  const formData = new FormData(eventForm);
  const title = formData.get("title").trim();
  const date = formData.get("date");
  const endDate = formData.get("endDate") || date;
  const time = formData.get("time") || "";
  const task = eventTimeInput.disabled;
  const type = formData.get("type");
  const linkInputs = [...eventLinks.querySelectorAll("input")];
  const invalidLinkInput = linkInputs.find((input) => input.value.trim() && !isAllowedUrl(input.value.trim()));
  const links = linkInputs.map((input) => input.value.trim()).filter(Boolean);
  const memo = formData.get("memo").trim();

  if (!title) {
    formMessage.textContent = routineEditor || editingEventId?.startsWith("routine:") ? "루틴 이름을 입력해 주세요."
      : task ? "할 일 이름을 입력해 주세요." : "일정 제목을 입력해 주세요.";
    document.querySelector("#event-title").focus();
    return;
  }
  if (!isValidDateKey(date)) {
    formMessage.textContent = "날짜를 선택해 주세요.";
    eventDateInput.focus();
    return;
  }
  if (!isValidDateKey(endDate) || endDate < date) {
    formMessage.textContent = "종료 날짜는 시작 날짜 이후여야 합니다.";
    eventEndDateInput.focus();
    return;
  }
  if (!task && !isValidTime(time)) {
    formMessage.textContent = "시작 시간을 입력해 주세요.";
    eventTimeInput.focus();
    return;
  }
  if (!typeInfo[type]) {
    formMessage.textContent = "카테고리를 선택해 주세요.";
    return;
  }
  if (invalidLinkInput) {
    formMessage.textContent = "모든 링크는 http:// 또는 https://로 시작해야 합니다.";
    invalidLinkInput.focus();
    return;
  }

  if (routineEditor) {
    const days = weekdays.filter(day => day.checked).map(day => Number(day.value));
    const rule = { title, type, links, memo, time, date, endDate: formData.get("endDate"), days };
    const first = firstOccurrence(rule);
    if (!first) {
      formMessage.textContent = days.length ? "선택한 기간에 반복 요일이 없습니다." : "반복 요일을 하나 이상 선택해 주세요.";
      weekdays[0].focus();
      return;
    }
    const { series, from } = routineEditor;
    if (series) replaceFutureRules(series, from, rule);
    else routines.push({ id: newEventId(), rules: [rule], records: {} });
    saveRoutines();
    closeEventDialog();
    selectDate(first);
    return;
  }
  if (editingEventId) {
    const target = findItem(editingEventId);
    if (!target) return;
    if (target.routineId) {
      const record = routineRecord(target);
      record.override = { title, type, links, memo };
      if (time) record.override.time = time;
      if (record.completed) record.completed = { ...record.override, time };
      saveRoutines();
      renderAll();
      showItemDetails(target.id);
      return;
    }
    Object.assign(target, { title, date, endDate, time, type, links, memo });
  } else {
    events.push({
      id: newEventId(),
      title,
      date,
      endDate,
      time,
      type,
      links,
      memo,
      completed: false,
    });
  }

  saveEvents();
  selectedDate = parseDateKey(date);
  viewedMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  renderAll();
  if (editingEventId) showItemDetails(editingEventId);
  else closeEventDialog();
});

function changeMonth(offset) {
  selectDate(new Date(viewedMonth.getFullYear(), viewedMonth.getMonth() + offset, 1));
}

function changeWeek(offset) {
  const date = new Date(selectedDate);
  date.setDate(date.getDate() + offset * 7);
  selectDate(date);
}

for (let month = 0; month < 12; month += 1) {
  monthSelect.add(new Option(`${month + 1}월`, month));
}
function selectMonth() {
  selectDate(new Date(Number(yearSelect.value), Number(monthSelect.value), 1));
}
monthSelect.addEventListener("change", selectMonth);
yearSelect.addEventListener("change", selectMonth);
document.querySelector("#prev-month").addEventListener("click", () => changeMonth(-1));
document.querySelector("#next-month").addEventListener("click", () => changeMonth(1));
document.querySelector("#prev-week").addEventListener("click", () => changeWeek(-1));
document.querySelector("#next-week").addEventListener("click", () => changeWeek(1));
document.querySelector("#go-today").addEventListener("click", () => selectDate(today));

window.addEventListener("storage", (event) => {
  if ([STORAGE_KEY, CATEGORY_KEY, ROUTINE_KEY].includes(event.key)) window.location.reload();
});

renderCategoryOptions();
renderAll();
GoogleCalendar.init({ category: googleImportCategory, render: renderAll, currentDate: () => selectedDate });
