const GoogleCalendar = (() => {
  const clientKey = "connected-calendar-google-client-id";
  const scope = "https://www.googleapis.com/auth/calendar.events.readonly";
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

  function requestToken(oauth, clientId) {
    return new Promise((resolve, reject) => {
      const client = oauth.initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        callback: (response) => {
          if (!response.access_token || !oauth.hasGrantedAllScopes(response, scope)) {
            reject(new Error("Google 계정 연결에 실패했습니다. 클라이언트 ID와 캘린더 읽기 권한을 확인해 주세요."));
            return;
          }
          resolve({
            clientId,
            value: response.access_token,
            expiresAt: Date.now() + Number(response.expires_in) * 1000,
          });
        },
        error_callback: () => reject(new Error("Google 로그인 창이 닫혔거나 열리지 않았습니다.")),
      });
      client.requestAccessToken();
    });
  }

  async function listEvents(token, start, end) {
    const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
    url.search = new URLSearchParams({
      timeMin: start.toISOString(),
      timeMax: end.toISOString(),
      singleEvents: "true",
      maxResults: "250",
      fields: "nextPageToken,items(id,status,start(dateTime),summary,htmlLink)",
    });
    const events = [];
    let page;
    do {
      if (page) url.searchParams.set("pageToken", page);
      const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
      if (response.status === 401) {
        const error = new Error("Google 연결이 만료됐습니다. 다시 가져오기를 눌러 연결해 주세요.");
        error.status = 401;
        throw error;
      }
      if (!response.ok) throw new Error("Google 일정을 불러오지 못했습니다. Calendar API 설정과 접근 권한을 확인해 주세요.");
      const data = await response.json();
      events.push(...(data.items || []));
      page = data.nextPageToken;
    } while (page);
    return events;
  }

  function toCalendarItems(rows, start, end, type) {
    const items = [];
    let untimed = 0;
    for (const row of rows) {
      if (row.status === "cancelled" || !row.id) continue;
      if (!row.start?.dateTime) {
        untimed += 1;
        continue;
      }
      const date = new Date(row.start.dateTime);
      if (!Number.isFinite(date.getTime()) || date < start || date >= end) continue;
      const key = CalendarData.dateKey(date);
      const time = [date.getHours(), date.getMinutes()].map((value) => String(value).padStart(2, "0")).join(":");
      items.push({
        id: "google:" + row.id,
        title: (row.summary || "제목 없는 일정").slice(0, 60),
        date: key,
        endDate: key,
        time,
        type,
        links: CalendarData.isAllowedUrl(row.htmlLink) ? [row.htmlLink] : [],
        memo: "",
        completed: false,
      });
    }
    return { items, untimed };
  }

  function init({ selectedWeekDates, importGoogleEvents }) {
    const section = document.querySelector("#google-calendar-settings");
    const form = document.querySelector("#google-calendar-form");
    const clientInput = document.querySelector("#google-client-id");
    const category = document.querySelector("#google-category");
    const importButton = document.querySelector("#import-google");
    const disconnect = document.querySelector("#disconnect-google");
    const message = document.querySelector("#google-calendar-message");
    let oauth;
    let token;

    try {
      clientInput.value = localStorage.getItem(clientKey) || "";
    } catch {
      // The client ID can still be entered for this visit.
    }

    async function prepareLogin() {
      importButton.disabled = true;
      try {
        oauth = await loadLibrary();
        message.textContent = "";
      } catch (error) {
        message.textContent = error.message + " 다시 가져오기를 눌러 재시도해 주세요.";
      } finally {
        importButton.disabled = false;
      }
    }

    section.addEventListener("toggle", () => {
      if (section.open && !oauth && !importButton.disabled) prepareLogin();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (importButton.disabled) return;
      if (!oauth) {
        await prepareLogin();
        if (oauth) message.textContent = "Google 로그인 준비가 됐습니다. 다시 가져오기를 눌러 연결해 주세요.";
        return;
      }
      const clientId = clientInput.value.trim();
      if (!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(clientId)) {
        message.textContent = "유효한 웹 OAuth 클라이언트 ID를 입력해 주세요.";
        clientInput.focus();
        return;
      }

      const week = selectedWeekDates();
      const start = week[0];
      const end = new Date(week[6]);
      end.setDate(end.getDate() + 1);
      const categoryKey = category.value;
      importButton.disabled = disconnect.disabled = true;
      message.textContent = "Google 캘린더에서 일정을 가져오는 중입니다.";
      try {
        if (token?.clientId !== clientId || token.expiresAt <= Date.now() + 1000) {
          token = await requestToken(oauth, clientId);
          localStorage.setItem(clientKey, clientId);
        }
        const rows = await listEvents(token.value, start, end);
        const { items, untimed } = toCalendarItems(rows, start, end, categoryKey);
        const added = importGoogleEvents(items);
        const notes = ["일정 " + added + "개를 가져왔습니다."];
        if (items.length > added) notes.push("이미 가져온 일정 " + (items.length - added) + "개를 건너뛰었습니다.");
        if (untimed) notes.push("종일 일정 " + untimed + "개를 제외했습니다.");
        message.textContent = notes.join(" ");
      } catch (error) {
        if (error.status === 401) token = null;
        message.textContent = error instanceof TypeError ? "네트워크 연결을 확인하고 다시 시도해 주세요." : error.message;
      } finally {
        disconnect.hidden = !token;
        importButton.disabled = disconnect.disabled = false;
      }
    });

    disconnect.addEventListener("click", () => {
      if (!token) return;
      const accessToken = token.value;
      token = null;
      disconnect.hidden = true;
      message.textContent = "이 화면에서 Google 연결을 해제했습니다.";
      oauth.revoke(accessToken, () => {});
    });
  }

  return { init };
})();
