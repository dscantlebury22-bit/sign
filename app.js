(function () {
  const STORAGE_STAFF = "staffTimeTracker_staff";
  const STORAGE_ENTRIES = "staffTimeTracker_entries";
  const STORAGE_ACTIVE = "staffTimeTracker_active";
  const STORAGE_VISITS = "staffTimeTracker_visits";
  const STORAGE_FORMER_STAFF = "staffTimeTracker_formerStaff";

  let staff = [];
  let entries = [];
  let active = {};
  let visits = [];
  let formerStaff = []; // { id, name, company?, in, out?, duration? }
  let logRange = "today";
  let staffToDelete = null;
  let backendAvailable = false;

  const $ = (id) => document.getElementById(id);
  const dateDisplay = $("dateDisplay");
  const activeList = $("activeList");
  const activeEmpty = $("activeEmpty");
  const staffCards = $("staffCards");
  const logList = $("logList");
  const logEmpty = $("logEmpty");
  const addStaffBtn = $("addStaffBtn");
  const modalOverlay = $("modalOverlay");
  const addStaffModal = $("addStaffModal");
  const newStaffName = $("newStaffName");
  const cancelAddBtn = $("cancelAddBtn");
  const confirmAddBtn = $("confirmAddBtn");
  const modalCloseBtn = $("modalCloseBtn");
  const deleteModalOverlay = $("deleteModalOverlay");
  const deleteModal = $("deleteModal");
  const deleteModalMessage = $("deleteModalMessage");
  const deleteConfirmCheckbox = $("deleteConfirmCheckbox");
  const deleteCancelBtn = $("deleteCancelBtn");
  const deleteConfirmBtn = $("deleteConfirmBtn");
  const deleteModalCloseBtn = $("deleteModalCloseBtn");
  const newStaffDepartment = $("newStaffDepartment");
  const todayBtn = $("todayBtn");
  const weekBtn = $("weekBtn");
  const tabStaff = $("tabStaff");
  const tabVisitors = $("tabVisitors");
  const panelStaff = $("panelStaff");
  const panelVisitors = $("panelVisitors");
  const visitorForm = $("visitorForm");
  const visitorName = $("visitorName");
  const visitorCompany = $("visitorCompany");
  const visitorList = $("visitorList");
  const visitorEmpty = $("visitorEmpty");
  const visitorLogList = $("visitorLogList");
  const visitorLogEmpty = $("visitorLogEmpty");
  const exportExcelBtn = $("exportExcelBtn");

  function loadFromLocalStorage() {
    try {
      staff = (JSON.parse(localStorage.getItem(STORAGE_STAFF) || "[]")).map((s) => ({ ...s, department: s.department || "Sound" }));
      entries = JSON.parse(localStorage.getItem(STORAGE_ENTRIES) || "[]");
      active = JSON.parse(localStorage.getItem(STORAGE_ACTIVE) || "{}");
      visits = JSON.parse(localStorage.getItem(STORAGE_VISITS) || "[]");
      formerStaff = JSON.parse(localStorage.getItem(STORAGE_FORMER_STAFF) || "[]");
    } catch (e) {
      staff = [];
      entries = [];
      active = {};
      visits = [];
      formerStaff = [];
    }
  }

  async function load() {
    try {
      const r = await fetch("/api/data");
      if (r.ok) {
        const data = await r.json();
        staff = (data.staff || []).map((s) => ({ ...s, department: s.department || "Sound" }));
        entries = data.entries || [];
        active = data.active || {};
        visits = data.visits || [];
        formerStaff = data.formerStaff || [];
        backendAvailable = true;
        return;
      }
    } catch (e) {}
    backendAvailable = false;
    loadFromLocalStorage();
    staff = staff.map((s) => ({ ...s, department: s.department || "Sound" }));
  }

  function save() {
    localStorage.setItem(STORAGE_STAFF, JSON.stringify(staff));
    localStorage.setItem(STORAGE_ENTRIES, JSON.stringify(entries));
    localStorage.setItem(STORAGE_ACTIVE, JSON.stringify(active));
    localStorage.setItem(STORAGE_VISITS, JSON.stringify(visits));
    localStorage.setItem(STORAGE_FORMER_STAFF, JSON.stringify(formerStaff));
    if (backendAvailable) {
      fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staff, entries, active, visits, formerStaff }),
      }).catch(() => { backendAvailable = false; });
    }
  }

  function formatDate(ts) {
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function formatDateExport(ts) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function formatTimeExport(ts) {
    const d = new Date(ts);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatDuration(ms) {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  function since(ts) {
    const ms = Date.now() - ts;
    return formatDuration(ms);
  }

  function updateDateDisplay() {
    dateDisplay.textContent = formatDate(Date.now());
  }

  function renderActive() {
    const ids = Object.keys(active);
    activeEmpty.hidden = ids.length > 0;
    activeList.querySelectorAll(".chip").forEach((el) => el.remove());
    ids.forEach((staffId) => {
      const s = staff.find((x) => x.id === staffId);
      if (!s) return;
      const inTs = active[staffId].in;
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.innerHTML = `<span>${escapeHtml(s.name)}</span><span class="since">${since(inTs)}</span>`;
      activeList.appendChild(chip);
    });
  }

  function escapeHtml(s) {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function clockIn(staffId) {
    const inTs = Date.now();
    active[staffId] = { in: inTs };
    save();
    renderActive();
    renderStaffCards();
  }

  function clockOut(staffId) {
    const sess = active[staffId];
    if (!sess) return;
    const inTs = sess.in;
    const outTs = Date.now();
    entries.push({
      staffId,
      in: inTs,
      out: outTs,
      duration: outTs - inTs,
    });
    delete active[staffId];
    save();
    renderActive();
    renderStaffCards();
    renderLog();
  }

  function renderStaffCards() {
    staffCards.innerHTML = "";
    if (staff.length === 0) {
      const p = document.createElement("p");
      p.className = "empty-state";
      p.textContent = "Add staff members above to start tracking.";
      staffCards.appendChild(p);
      return;
    }
    staff.forEach((s) => {
      const card = document.createElement("div");
      card.className = "staff-card";
      const isIn = s.id in active;
      if (isIn) card.classList.add("clocked-in");

      const nameEl = document.createElement("p");
      nameEl.className = "name";
      nameEl.textContent = s.name;
      const dept = s.department || "Sound";
      const deptEl = document.createElement("span");
      deptEl.className = "staff-dept";
      deptEl.textContent = dept;

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn-delete";
      deleteBtn.textContent = "Remove";
      deleteBtn.addEventListener("click", () => openDeleteConfirm(s));
      deleteBtn.addEventListener("touchend", (e) => {
        e.preventDefault();
        openDeleteConfirm(s);
      }, { passive: false });

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-clock " + (isIn ? "clock-out" : "clock-in");
      btn.textContent = isIn ? "Clock out" : "Clock in";
      btn.addEventListener("click", () => {
        if (isIn) clockOut(s.id);
        else clockIn(s.id);
      });

      const cardActions = document.createElement("div");
      cardActions.className = "card-actions";
      cardActions.appendChild(deleteBtn);
      cardActions.appendChild(btn);

      card.appendChild(nameEl);
      card.appendChild(deptEl);
      if (isIn) {
        const dur = document.createElement("span");
        dur.className = "duration";
        dur.textContent = since(active[s.id].in);
        card.appendChild(dur);
        setInterval(() => {
          if (s.id in active) dur.textContent = since(active[s.id].in);
        }, 60000);
      }
      card.appendChild(cardActions);
      staffCards.appendChild(card);
    });
  }

  function openDeleteConfirm(s) {
    staffToDelete = s;
    deleteModalMessage.textContent = "Are you sure you want to remove " + s.name + "? Their time log entries will be kept.";
    deleteConfirmCheckbox.checked = false;
    deleteConfirmBtn.disabled = true;
    deleteModalOverlay.classList.add("is-open");
    deleteModalOverlay.setAttribute("aria-hidden", "false");
  }

  function closeDeleteConfirm() {
    staffToDelete = null;
    deleteModalOverlay.classList.remove("is-open");
    deleteModalOverlay.setAttribute("aria-hidden", "true");
  }

  function confirmDelete() {
    if (!staffToDelete || !deleteConfirmCheckbox.checked) return;
    const s = staffToDelete;
    const id = s.id;
    formerStaff.push({ id: s.id, name: s.name, department: s.department || "Sound" });
    staff = staff.filter((x) => x.id !== id);
    delete active[id];
    save();
    closeDeleteConfirm();
    renderActive();
    renderStaffCards();
    renderLog();
  }

  function getFilteredEntries() {
    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(startOfDay);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const dayStart = startOfDay.getTime();
    const weekStart = startOfWeek.getTime();

    return entries
      .filter((e) => (logRange === "today" ? e.out >= dayStart : e.out >= weekStart))
      .sort((a, b) => b.out - a.out);
  }

  function renderLog() {
    if (!logList) return;
    const list = getFilteredEntries();
    if (logEmpty) logEmpty.hidden = list.length > 0;
    logList.querySelectorAll(".log-entry").forEach((el) => el.remove());
    list.forEach((e) => {
      const s = staff.find((x) => x.id === e.staffId);
      const name = s ? s.name : "Unknown";
      const row = document.createElement("div");
      row.className = "log-entry";
      row.innerHTML = `
        <span class="name">${escapeHtml(name)}</span>
        <span class="times">${formatTime(e.in)} – ${formatTime(e.out)}</span>
        <span class="duration">${formatDuration(e.duration)}</span>
      `;
      logList.appendChild(row);
    });
  }

  function openAddStaff() {
    newStaffName.value = "";
    modalOverlay.classList.add("is-open");
    modalOverlay.setAttribute("aria-hidden", "false");
    newStaffName.focus();
  }

  function closeAddStaff() {
    modalOverlay.classList.remove("is-open");
    modalOverlay.setAttribute("aria-hidden", "true");
  }

  function addStaff() {
    const name = newStaffName.value.trim();
    if (!name) return;
    const department = (newStaffDepartment && newStaffDepartment.value) || "Sound";
    staff.push({
      id: "s_" + Date.now() + "_" + Math.random().toString(36).slice(2),
      name,
      department: department,
    });
    save();
    closeAddStaff();
    renderStaffCards();
  }

  function bindClose(el) {
    el.addEventListener("click", closeAddStaff);
    el.addEventListener("touchend", function (e) {
      e.preventDefault();
      closeAddStaff();
    }, { passive: false });
  }

  function switchTab(tabName) {
    const isStaff = tabName === "staff";
    if (tabStaff) {
      tabStaff.classList.toggle("active", isStaff);
      tabStaff.setAttribute("aria-selected", isStaff ? "true" : "false");
    }
    if (tabVisitors) {
      tabVisitors.classList.toggle("active", !isStaff);
      tabVisitors.setAttribute("aria-selected", !isStaff ? "true" : "false");
    }
    if (panelStaff) {
      panelStaff.classList.toggle("active", isStaff);
      panelStaff.hidden = !isStaff;
    }
    if (panelVisitors) {
      panelVisitors.classList.toggle("active", !isStaff);
      panelVisitors.hidden = isStaff;
    }
  }

  if (tabStaff) {
    tabStaff.addEventListener("click", () => switchTab("staff"));
    tabStaff.addEventListener("touchend", (e) => { e.preventDefault(); switchTab("staff"); }, { passive: false });
  }
  if (tabVisitors) {
    tabVisitors.addEventListener("click", () => switchTab("visitors"));
    tabVisitors.addEventListener("touchend", (e) => { e.preventDefault(); switchTab("visitors"); }, { passive: false });
  }

  function getVisitorsPresent() {
    return visits.filter((v) => v.out == null);
  }

  function getTodayVisitorLog() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const dayStart = startOfDay.getTime();
    return visits
      .filter((v) => v.in >= dayStart)
      .sort((a, b) => (b.in || 0) - (a.in || 0));
  }

  function renderVisitorList() {
    if (!visitorList) return;
    const present = getVisitorsPresent();
    if (visitorEmpty) visitorEmpty.hidden = present.length > 0;
    visitorList.querySelectorAll(".visitor-card").forEach((el) => el.remove());
    present.forEach((v) => {
      const card = document.createElement("div");
      card.className = "visitor-card";
      card.innerHTML = `
        <div class="visitor-info">
          <div class="visitor-name">${escapeHtml(v.name)}</div>
          ${v.company ? `<div class="visitor-company">${escapeHtml(v.company)}</div>` : ""}
        </div>
        <button type="button" class="btn-signout" data-visit-id="${escapeHtml(v.id)}">Sign out</button>
      `;
      card.querySelector(".btn-signout").addEventListener("click", () => visitorSignOut(v.id));
      card.querySelector(".btn-signout").addEventListener("touchend", (e) => {
        e.preventDefault();
        visitorSignOut(v.id);
      }, { passive: false });
      visitorList.appendChild(card);
    });
  }

  function renderVisitorLog() {
    if (!visitorLogList) return;
    const list = getTodayVisitorLog();
    if (visitorLogEmpty) visitorLogEmpty.hidden = list.length > 0;
    visitorLogList.querySelectorAll(".log-entry").forEach((el) => el.remove());
    list.forEach((v) => {
      const row = document.createElement("div");
      row.className = "log-entry";
      const inTime = v.in ? formatTime(v.in) : "";
      const outTime = v.out ? formatTime(v.out) : "—";
      const dur = v.duration != null ? formatDuration(v.duration) : "—";
      row.innerHTML = `
        <span class="name">${escapeHtml(v.name)}${v.company ? " <span class=\"company\">(" + escapeHtml(v.company) + ")</span>" : ""}</span>
        <span class="times">${inTime} – ${outTime}</span>
        <span class="duration">${dur}</span>
      `;
      visitorLogList.appendChild(row);
    });
  }

  async function visitorSignIn(name, company) {
    if (backendAvailable) {
      try {
        const r = await fetch("/api/visit/in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), company: (company || "").trim() }),
        });
        if (r.ok) {
          await load();
          renderVisitorList();
          renderVisitorLog();
          return;
        }
      } catch (e) {}
    }
    const id = "v_" + Date.now() + "_" + Math.random().toString(36).slice(2);
    const inTs = Date.now();
    visits.push({ id, name: name.trim(), company: (company || "").trim(), in: inTs, out: null, duration: null });
    save();
    renderVisitorList();
    renderVisitorLog();
  }

  async function visitorSignOut(visitId) {
    if (backendAvailable) {
      try {
        const r = await fetch("/api/visit/out", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visitId }),
        });
        if (r.ok) {
          await load();
          renderVisitorList();
          renderVisitorLog();
          return;
        }
      } catch (e) {}
    }
    const v = visits.find((x) => x.id === visitId);
    if (v && v.out == null) {
      v.out = Date.now();
      v.duration = v.out - v.in;
      save();
      renderVisitorList();
      renderVisitorLog();
    }
  }

  if (visitorForm) {
    visitorForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = visitorName && visitorName.value.trim();
      if (!name) return;
      visitorSignIn(name, visitorCompany ? visitorCompany.value : "");
      if (visitorName) visitorName.value = "";
      if (visitorCompany) visitorCompany.value = "";
      if (visitorName) visitorName.focus();
    });
  }

  addStaffBtn.addEventListener("click", openAddStaff);
  bindClose(cancelAddBtn);
  bindClose(modalCloseBtn);
  confirmAddBtn.addEventListener("click", addStaff);
  confirmAddBtn.addEventListener("touchend", function (e) {
    e.preventDefault();
    addStaff();
  }, { passive: false });
  newStaffName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") addStaff();
    if (e.key === "Escape") closeAddStaff();
  });
  modalOverlay.addEventListener("click", (e) => {
    if (e.target === modalOverlay) closeAddStaff();
  });
  modalOverlay.addEventListener("touchend", (e) => {
    if (e.target === modalOverlay) {
      e.preventDefault();
      closeAddStaff();
    }
  }, { passive: false });
  addStaffModal.addEventListener("click", (e) => e.stopPropagation());
  addStaffModal.addEventListener("touchend", (e) => e.stopPropagation(), { passive: true });

  deleteConfirmCheckbox.addEventListener("change", () => {
    deleteConfirmBtn.disabled = !deleteConfirmCheckbox.checked;
  });

  function bindDeleteClose(el) {
    el.addEventListener("click", closeDeleteConfirm);
    el.addEventListener("touchend", function (e) {
      e.preventDefault();
      closeDeleteConfirm();
    }, { passive: false });
  }
  bindDeleteClose(deleteModalCloseBtn);
  bindDeleteClose(deleteCancelBtn);
  deleteConfirmBtn.addEventListener("click", confirmDelete);
  deleteConfirmBtn.addEventListener("touchend", function (e) {
    e.preventDefault();
    confirmDelete();
  }, { passive: false });
  deleteModalOverlay.addEventListener("click", (e) => {
    if (e.target === deleteModalOverlay) closeDeleteConfirm();
  });
  deleteModalOverlay.addEventListener("touchend", (e) => {
    if (e.target === deleteModalOverlay) {
      e.preventDefault();
      closeDeleteConfirm();
    }
  }, { passive: false });
  deleteModal.addEventListener("click", (e) => e.stopPropagation());
  deleteModal.addEventListener("touchend", (e) => e.stopPropagation(), { passive: true });

  if (todayBtn) {
    todayBtn.addEventListener("click", () => {
      logRange = "today";
      todayBtn.classList.add("btn-primary");
      todayBtn.classList.remove("btn-small");
      if (weekBtn) { weekBtn.classList.remove("btn-primary"); weekBtn.classList.add("btn-small"); }
      renderLog();
    });
    todayBtn.classList.add("btn-primary");
    todayBtn.classList.remove("btn-small");
  }
  if (weekBtn) {
    weekBtn.addEventListener("click", () => {
      logRange = "week";
      weekBtn.classList.add("btn-primary");
      weekBtn.classList.remove("btn-small");
      if (todayBtn) { todayBtn.classList.remove("btn-primary"); todayBtn.classList.add("btn-small"); }
      renderLog();
    });
  }

  function getSelectedMonthParam() {
    const sel = document.getElementById("exportMonth");
    if (!sel || !sel.value) return "";
    return "&month=" + encodeURIComponent(sel.value);
  }

  function downloadExcel() {
    if (backendAvailable) {
      const monthParam = getSelectedMonthParam();
      fetch("/export/excel" + (monthParam ? "?" + monthParam.slice(1) : ""))
        .then((r) => {
          if (!r.ok) throw new Error("Export failed");
          return r.blob();
        })
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          const sel = document.getElementById("exportMonth");
          const monthVal = sel && sel.value ? sel.value : new Date().toISOString().slice(0, 7);
          a.download = "Wages_" + monthVal.replace("-", "_") + ".xlsx";
          a.click();
          URL.revokeObjectURL(url);
        })
        .catch(() => downloadAsCsv());
    } else {
      downloadAsCsv();
    }
  }

  function daysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function downloadAsCsv() {
    const sel = document.getElementById("exportMonth");
    const monthVal = sel && sel.value ? sel.value : new Date().toISOString().slice(0, 7);
    const [year, month] = monthVal.split("-").map(Number);
    const daysInMo = daysInMonth(year, month);
    const staffNames = {};
    staff.forEach((s) => { staffNames[s.id] = s.name; });

    // Hours by (staffId, day) for the selected month
    const hoursByStaffDay = {};
    entries.forEach((e) => {
      if (!e.in || !e.out) return;
      const d = new Date(e.in);
      if (d.getFullYear() !== year || d.getMonth() + 1 !== month) return;
      const day = d.getDate();
      const hours = (e.duration || 0) / 3600000;
      const key = e.staffId + "|" + day;
      hoursByStaffDay[key] = (hoursByStaffDay[key] || 0) + hours;
    });

    const staffIds = [...new Set([...staff.map((s) => s.id), ...entries.map((e) => e.staffId).filter(Boolean)])];

    // Header: Name, 1, 2, ... daysInMo, Total Hours (same as Excel)
    const headerRow = ["Name"];
    for (let d = 1; d <= daysInMo; d++) headerRow.push(String(d));
    headerRow.push("Total Hours");

    const rows = [headerRow];
    staffIds.forEach((sid) => {
      const name = staffNames[sid] || "Unknown";
      const row = [name];
      let total = 0;
      for (let d = 1; d <= daysInMo; d++) {
        const hours = hoursByStaffDay[sid + "|" + d];
        const val = hours != null ? (Math.round(hours * 100) / 100).toFixed(2) : "";
        row.push(val);
        if (hours != null) total += hours;
      }
      row.push((Math.round(total * 100) / 100).toFixed(2));
      rows.push(row);
    });

    const csv = rows.map((row) => row.map((cell) => ("" + cell).includes(",") || ("" + cell).includes('"') ? '"' + ("" + cell).replace(/"/g, '""') + '"' : cell).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Wages_" + monthVal.replace("-", "_") + ".csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (exportExcelBtn) {
    exportExcelBtn.addEventListener("click", downloadExcel);
    exportExcelBtn.addEventListener("touchend", function (e) {
      e.preventDefault();
      downloadExcel();
    }, { passive: false });
  }

  function fillExportMonthSelect() {
    const sel = document.getElementById("exportMonth");
    if (!sel) return;
    const now = new Date();
    const options = [];
    for (let i = -2; i <= 10; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const label = d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
      options.push({ value: y + "-" + m, label: label });
    }
    sel.innerHTML = options.map((o) => "<option value=\"" + o.value + "\">" + o.label + "</option>").join("");
    const current = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
    sel.value = current;
  }

  (async function init() {
    await load();
    fillExportMonthSelect();
    updateDateDisplay();
    renderActive();
    renderStaffCards();
    renderLog();
    renderVisitorList();
    renderVisitorLog();
  })();

  setInterval(renderActive, 60000);
})();
