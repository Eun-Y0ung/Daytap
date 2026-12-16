const GoogleCalendar = (() => {
  const clientId = "59373068501-onpbg37kgmg9bt71lfm5dv7v6hppgc74.apps.googleusercontent.com";
  const scopes = ["calendar.events.readonly", "calendar.calendarlist.readonly"]
    .map(name => "https://www.googleapis.com/auth/" + name);
  let library;

  function loadLibrary() {
    if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
    if (!library) {
      library = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.onload = () => {
          const oauth = window.google?.accounts?.oauth2;
          if (oauth) resolve(oauth);
          else reject(new Error("Google 로그인 모듈을 준비하지 못했습니다."));
        };
        script.onerror = () => {
          script.remove();
          reject(new Error("Google 로그인 모듈을 불러오지 못했습니다."));
        };
        document.head.append(script);
      }).catch((error) => {
        library = null;
        throw error;
      });
    }
    return library;
  }

  function requestToken(oauth) {
    return new Promise((resolve, reject) => {
      const client = oauth.initTokenClient({
        client_id: clientId,
        scope: scopes.join(" "),
        include_granted_scopes: false,
        callback: (response) => {
          if (!response.access_token || !oauth.hasGrantedAllScopes(response, ...scopes)) {
            reject(new Error("Google 계정 연결에 실패했습니다. 캘린더 읽기 권한을 확인해 주세요."));
            return;
          }
          resolve({
            value: response.access_token,
            expiresAt: Date.now() + Number(response.expires_in) * 1000,
          });
        },
        error_callback: () => reject(new Error("Google 로그인 창이 닫혔거나 열리지 않았습니다.")),
      });
      client.requestAccessToken();
    });
  }

  async function pages(token, path, params) {
    const url = new URL("https://www.googleapis.com/calendar/v3/" + path);
    url.search = new URLSearchParams(params);
    const rows = [];
    let data;
    do {
      if (data) url.searchParams.set("pageToken", data.nextPageToken);
      const response = await fetch(url, { headers: { Authorization: "Bearer " + token.value } });
      if (!response.ok) {
        const error = new Error(response.status === 401 ? "Google 로그인이 만료됐습니다. 다시 연결해 주세요."
          : "Google 캘린더를 읽지 못했습니다. 접근 권한을 확인하고 다시 시도해 주세요.");
        error.status = response.status;
        throw error;
      }
      data = await response.json();
      rows.push(...(data.items || []));
    } while (data.nextPageToken);
    return { rows, cursor: data.nextSyncToken };
  }

  async function readCalendar(token, cal, previous) {
    const path = "calendars/" + encodeURIComponent(cal.id) + "/events";
    const params = {
      maxResults: "2500", singleEvents: "false",
      fields: "nextPageToken,nextSyncToken,items(id,status,summary,start,end,recurrence,recurringEventId,originalStartTime,htmlLink,hangoutLink,location)",
    };
    if (previous?.cursor) params.syncToken = previous.cursor;
    let result;
    try {
      result = await pages(token, path, params);
    } catch (error) {
      if (error.status === 410 && params.syncToken) return readCalendar(token, cal);
      throw error;
    }
    const rows = new Map(params.syncToken ? previous.rows.map(row => [row.id, row]) : []);
    for (const row of result.rows) {
      // A cancelled occurrence is an exception, not a deletion of the series.
      if (row.status === "cancelled" && !row.recurringEventId) rows.delete(row.id);
      else rows.set(row.id, row);
    }
    return { ...cal, rows: [...rows.values()], cursor: result.cursor };
  }

  // Commit the selected calendars, rows and cursors in one transaction.
  function snapshot(value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("daytab-google", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("sync");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("sync", value ? "readwrite" : "readonly");
        const store = tx.objectStore("sync");
        const op = value ? store.put(value, "current") : store.get("current");
        tx.oncomplete = () => { db.close(); resolve(op.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }

  let index, replacedLegacy = false;
  function init({ category, render, currentDate }) {
    const connect = document.querySelector("#import-google");
    const refresh = document.querySelector("#refresh-google");
    const apply = document.querySelector("#apply-google");
    const picker = document.querySelector("#google-picker");
    const choices = document.querySelector("#google-choices");
    const message = document.querySelector("#google-calendar-message");
    const last = document.querySelector("#google-last");
    let oauth, token, state, account, available = [], busy = false;
    function display(next, prepared) {
      state = next;
      replacedLegacy = Boolean(next.replacedLegacy);
      index = prepared;
      last.textContent = "마지막 동기화 " + new Date(state.updated).toLocaleString("ko-KR") +
        " · 캘린더 " + state.calendars.length + "개";
      refresh.hidden = false;
      connect.textContent = "캘린더 선택";
      render();
    }

    function controls(locked) {
      busy = locked;
      for (const button of [connect, refresh, apply, choices]) button.disabled = locked;
    }
    const ready = snapshot().then(saved => {
      if (saved) display(saved, GoogleEvents.createIndex(saved.calendars, category()));
    }).catch(() => { message.textContent = "이 브라우저의 Google 일정 저장소를 확인해 주세요."; });

    function showChoices() {
      choices.replaceChildren();
      for (const cal of available) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = cal.id;
        input.checked = state?.account === account
          ? state.calendars.some(old => old.id === cal.id) : cal.primary;
        label.append(input, cal.name);
        choices.append(label);
      }
      picker.hidden = false;
      refresh.hidden = true;
      connect.textContent = "선택 취소";
      message.textContent = "선택한 캘린더의 전체 기간을 동기화합니다. 선택 해제한 캘린더는 데이탭에서만 사라집니다.";
    }
    function hideChoices() {
      picker.hidden = true;
      refresh.hidden = !state;
      connect.textContent = state ? "캘린더 선택" : "Google 캘린더 연동";
    }
    const valid = () => token && token.expiresAt > Date.now() + 30000;
    async function run(action) {
      if (busy) return;
      controls(true);
      try {
        if (!valid()) {
          if (action === "auto") return;
          message.textContent = "Google 계정 연결 중…";
          token = await requestToken(oauth);
        }
        message.textContent = "캘린더 목록을 확인하는 중…";
        const { rows } = await pages(token, "users/me/calendarList", {
          minAccessRole: "reader", showHidden: "true",
          fields: "nextPageToken,items(id,summary,summaryOverride,primary,timeZone)",
        });
        const owner = rows.find(row => row.primary)?.id;
        if (!owner) throw new Error("기본 Google 캘린더를 확인할 수 없습니다.");
        const changed = account && account !== owner;
        account = owner;
        available = rows.map(row => ({ id: row.id, primary: Boolean(row.primary),
          name: row.summaryOverride || row.summary || row.id, timeZone: row.timeZone }));
        if (action === "pick" || changed || (action !== "apply" && state?.account !== owner)) {
          showChoices();
          return;
        }
        const ids = action === "apply" ? [...choices.querySelectorAll(":checked")].map(box => box.value)
          : state.calendars.map(cal => cal.id);
        if (!ids.length) throw new Error("캘린더를 하나 이상 선택해 주세요.");
        const selected = available.filter(cal => ids.includes(cal.id));
        if (selected.length !== ids.length) {
          showChoices();
          message.textContent = "접근 가능한 캘린더가 변경됐습니다. 목록을 다시 확인해 주세요.";
          return;
        }
        if (state && state.account !== owner &&
            !window.confirm("이 브라우저에 동기화한 Google 일정을 새 계정의 일정으로 교체할까요?")) return;
        const calendars = [];
        for (const cal of selected) {
          message.textContent = `동기화 중 (${calendars.length + 1}/${selected.length}) · ${cal.name}`;
          const old = state?.account === account && state.calendars.find(entry => entry.id === cal.id);
          calendars.push(await readCalendar(token, cal, old));
        }
        const next = { account, updated: Date.now(), calendars,
          replacedLegacy: replacedLegacy || calendars.some(cal => cal.primary) };
        const prepared = GoogleEvents.createIndex(calendars, category());
        prepared.prepare(currentDate());
        await snapshot(next);
        display(next, prepared);
        hideChoices();
        message.textContent = "동기화 완료 · Google에서 변경한 일정은 다음 동기화 때 반영됩니다.";
      } catch (error) {
        if (error.status === 401) token = null;
        message.textContent = error.name === "QuotaExceededError" ? "브라우저 저장 공간이 부족합니다."
          : error instanceof TypeError ? "동기화하지 못했습니다. 연결을 확인하고 다시 시도해 주세요." : error.message;
      } finally {
        controls(false);
      }
    }

    async function prepare() {
      controls(true);
      await ready;
      try {
        oauth = await loadLibrary();
        message.textContent = "Google → 데이탭 · 읽기 전용";
      } catch (error) {
        message.textContent = error.message + " 버튼을 눌러 다시 준비해 주세요.";
      } finally { controls(false); }
    }
    document.querySelector("#open-settings").addEventListener("click", () => {
      if (!oauth && !busy) prepare();
    });
    connect.addEventListener("click", () => {
      if (!picker.hidden) {
        hideChoices();
        message.textContent = "캘린더 선택을 취소했습니다.";
      } else if (oauth) run("pick");
      else prepare();
    });
    apply.addEventListener("click", () => run("apply"));
    refresh.addEventListener("click", () => oauth ? run("refresh") : prepare());
    function checkUpdates() {
      if (!document.hidden && state && picker.hidden && valid() && state.account === account &&
          Date.now() - state.updated >= 10 * 60 * 1000) run("auto");
    }
    setInterval(checkUpdates, 60000);
    document.addEventListener("visibilitychange", checkUpdates);
  }

  return { init, prepare: date => index?.prepare(date), on: key => index?.on(key) || [],
    find: id => index?.find(id), replacedLegacy: () => replacedLegacy };
})();
