const { STORAGE_KEY, CATEGORY_KEY, dateKey, parseDateKey, isValidDateKey, isValidTime, dayDifference,
  isAllowedUrl, loadCategories, loadEvents, eventsOnDate } = CalendarData;
let typeInfo = loadCategories();

const calendarGrid = document.querySelector("#calendar-grid");
const currentMonthLabel = document.querySelector("#current-month");
const monthSelect = document.querySelector("#month-select");
const yearSelect = document.querySelector("#year-select");
const tasksDate = document.querySelector("#tasks-date");
const eventForm = document.querySelector("#event-form");
const eventDateInput = document.querySelector("#event-date");
const eventEndDateInput = document.querySelector("#event-end-date");
const eventTimeInput = document.querySelector("#event-time");
const eventTimeField = document.querySelector("#event-time-field");
const eventTypeInput = document.querySelector("#event-type");
const eventDialog = document.querySelector("#event-dialog");
const detailDialog = document.querySelector("#detail-dialog");
const detailHeading = document.querySelector("#detail-heading");
const detailContent = document.querySelector("#detail-content");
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
  return eventsOnDate(events, date, includeCompleted);
}

function itemKind(item) {
  return item.time ? "일정" : "할 일";
}

function renderAll() {
  renderCalendar();
  renderTasks();
  renderWeek();
}

function renderTasks() {
  tasksDate.textContent = formatFullDate(selectedDate);
  categoryList.replaceChildren();
  const tasks = getEventsForDate(selectedDate).filter((item) => !item.time);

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
  title.textContent = task.title;
  title.setAttribute("aria-haspopup", "dialog");
  title.addEventListener("click", () => showItemDetails(task.id));
  row.append(check, title);
  return row;
}

function renderCalendar() {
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
    const scheduledCount = cellEvents.filter((item) => item.time).length;
    dayButton.setAttribute("aria-label", `${formatFullDate(cellDate)}, 할 일 ${cellEvents.length - scheduledCount}개, 일정 ${scheduledCount}개`);
    if (cellEvents.length) {
      const chips = document.createElement("span");
      chips.className = "event-chips";
      cellEvents.forEach((event) => {
        const chip = document.createElement("span");
        chip.className = "event-chip";
        applyCategoryStyle(chip, event.type);
        chip.draggable = true;
        chip.dataset.eventId = event.id;
        chip.title = `“${event.title}” ${itemKind(event)} · 다른 날짜로 이동`;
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
  draggedFromDate = event.currentTarget.closest(".calendar-day").dataset.date;
  event.currentTarget.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", draggedEventId);
}

function handleEventDragEnd(event) {
  event.currentTarget.classList.remove("dragging");
  draggedEventId = null;
  draggedFromDate = null;
  clearDropTargets();
}

function handleDayDragEnter(event) {
  if (!draggedEventId) return;
  event.preventDefault();
  event.currentTarget.classList.add("drop-target");
}

function handleDayDragOver(event) {
  if (!draggedEventId) return;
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
  calendarGrid.querySelectorAll(".drop-target").forEach((day) => day.classList.remove("drop-target"));
}

function moveEventToDate(eventId, targetDate, sourceDate) {
  const target = events.find((event) => event.id === eventId);
  if (!target || !sourceDate || sourceDate === targetDate) return;

  const offset = dayDifference(sourceDate, targetDate);
  const start = parseDateKey(target.date);
  const end = parseDateKey(target.endDate);
  start.setDate(start.getDate() + offset);
  end.setDate(end.getDate() + offset);
  target.date = dateKey(start);
  target.endDate = dateKey(end);
  selectedDate = parseDateKey(targetDate);
  viewedMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  saveEvents();
  renderAll();
}

function selectDate(date) {
  selectedDate = startOfDay(date);
  viewedMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  renderAll();
}

function showItemDetails(id) {
  const item = events.find((event) => event.id === id);
  if (!item) return;
  detailHeading.textContent = `${itemKind(item)} 상세`;
  detailContent.replaceChildren(createEventItem(item));
  if (!detailDialog.open) detailDialog.showModal();
}

function createEventItem(event) {
  const item = document.createElement("article");
  item.className = "event-item";
  applyCategoryStyle(item, event.type);
  if (event.completed) item.classList.add("completed");

  const head = document.createElement("div");
  head.className = "event-item-head";
  const titleGroup = document.createElement("div");
  const title = document.createElement("h3");
  title.className = "event-title";
  title.textContent = event.title;
  const type = document.createElement("span");
  type.className = "type-label";
  type.textContent = event.completed ? `${typeInfo[event.type].label} · 완료` : typeInfo[event.type].label;
  titleGroup.append(title, type);
  const detail = document.createElement("span");
  detail.className = "event-detail";
  const dates = event.date === event.endDate ? event.date : `${event.date} ~ ${event.endDate}`;
  detail.textContent = event.time ? `${dates} · ${event.time}` : dates;
  titleGroup.append(detail);
  head.append(titleGroup);
  item.append(head);

  if (event.memo) {
    const memo = document.createElement("p");
    memo.className = "event-memo";
    memo.textContent = event.memo;
    item.append(memo);
  }

  if (event.links.length) {
    const links = document.createElement("div");
    links.className = "event-links";
    event.links.forEach((url, index) => {
      const link = document.createElement("a");
      link.className = "link-button";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = event.links.length === 1 ? "관련 페이지 열기 ↗" : `링크 ${index + 1} 열기 ↗`;
      links.append(link);
    });
    item.append(links);
  }

  const actions = document.createElement("div");
  actions.className = "event-actions";
  const completeButton = document.createElement("button");
  completeButton.type = "button";
  completeButton.className = "complete-button";
  completeButton.textContent = event.completed ? "완료 취소" : "완료";
  const completionIcon = document.createElement("img");
  completionIcon.src = event.completed ? "assets/complete.svg" : "assets/incomplete.svg";
  completionIcon.alt = "";
  completeButton.prepend(completionIcon);
  completeButton.addEventListener("click", () => {
    setCompletion(event, !event.completed);
    if (!event.time) renderTasks();
    showItemDetails(event.id);
    detailContent.querySelector(".complete-button").focus();
  });

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "edit-button";
  editButton.textContent = "수정";
  editButton.addEventListener("click", () => openItemForm({ task: !event.time, item: event }));

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "delete-button";
  deleteButton.textContent = "삭제";
  deleteButton.setAttribute("aria-label", `${event.title} ${itemKind(event)} 삭제`);
  deleteButton.addEventListener("click", () => deleteEvent(event.id));
  actions.append(completeButton, editButton, deleteButton);
  item.append(actions);
  return item;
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

function renderWeek() {
  const weekDates = selectedWeekDates();
  const lastDate = weekDates[6];
  const weekNames = ["일", "월", "화", "수", "목", "금", "토"];
  const weekNumber = Math.ceil((lastDate.getDate() +
    new Date(lastDate.getFullYear(), lastDate.getMonth(), 1).getDay()) / 7);
  weeklyHeading.textContent = `${lastDate.getMonth() + 1}월 ${weekNumber}주차`;

  const weekEvents = weekDates.map((date) => getEventsForDate(date).filter((event) => event.time));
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
    column.append(head, timeline);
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

function openItemForm({ task = false, category, item } = {}) {
  if (detailDialog.open) detailDialog.close();
  editingEventId = item?.id ?? null;
  eventForm.reset();
  eventLinks.replaceChildren();
  const links = item?.links.length ? item.links : [""];
  links.forEach(createLinkField);
  eventForm.elements.title.value = item?.title ?? "";
  eventDateInput.value = item?.date ?? dateKey(selectedDate);
  eventEndDateInput.value = item && item.endDate !== item.date ? item.endDate : "";
  eventTimeField.hidden = task;
  eventTimeInput.disabled = task;
  eventTimeInput.required = !task;
  eventTimeInput.value = item?.time ?? "";
  eventTypeInput.value = item?.type ?? category ?? eventTypeInput.options[0].value;
  eventForm.elements.memo.value = item?.memo ?? "";
  formHeading.textContent = `${task ? "할 일" : "일정"} ${item ? "수정" : "추가"}`;
  formMessage.textContent = "";
  eventDialog.showModal();
  eventForm.elements.title.focus();
}

function closeEventDialog() {
  eventDialog.close();
}

function setCompletion(item, completed) {
  item.completed = completed;
  saveEvents();
  renderCalendar();
  if (item.time) renderWeek();
}

function deleteEvent(id) {
  const target = events.find((event) => event.id === id);
  if (!target || !window.confirm(`“${target.title}” 항목을 삭제할까요?`)) return;
  events = events.filter((event) => event.id !== id);
  detailDialog.close();
  saveEvents();
  renderAll();
}

document.querySelector("#add-link").addEventListener("click", () => createLinkField());
document.querySelector("#create-event").addEventListener("click", () => openItemForm());
document.querySelector("#close-event-dialog").addEventListener("click", closeEventDialog);
cancelEditButton.addEventListener("click", closeEventDialog);
document.querySelector("#close-detail-dialog").addEventListener("click", () => detailDialog.close());

function alignSettingsDrawer() {
  const { top, height } = weeklyCard.getBoundingClientRect();
  settingsDialog.style.setProperty("--settings-top", `${top + window.scrollY}px`);
  settingsDialog.style.setProperty("--settings-height", `${height}px`);
}

const settingsSizeObserver = new ResizeObserver(alignSettingsDrawer);
document.querySelector("#open-settings").addEventListener("click", () => {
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

function importGoogleEvents(incoming) {
  const ids = new Set(events.map((item) => item.id));
  const additions = incoming.filter((item) => {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    return true;
  });
  if (!additions.length) return 0;
  const type = googleImportCategory();
  const next = [...events, ...additions.map((item) => ({ ...item, type }))];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  events = next;
  renderAll();
  return additions.length;
}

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
    formMessage.textContent = `${task ? "할 일" : "일정"} 제목을 입력해 주세요.`;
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

  if (editingEventId) {
    const target = events.find((savedEvent) => savedEvent.id === editingEventId);
    if (!target) return;
    Object.assign(target, { title, date, endDate, time, type, links, memo });
  } else {
    events.push({
      id: window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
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
  eventDialog.close();
  renderAll();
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
  if (event.key === STORAGE_KEY || event.key === CATEGORY_KEY) window.location.reload();
});

renderCategoryOptions();
renderAll();
GoogleCalendar.init({ selectedWeekDates, importGoogleEvents });
