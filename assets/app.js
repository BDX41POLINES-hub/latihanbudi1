const STORAGE_KEY = "pln-up3-monitoring-v1";
const ULP_LIST = ["Kudus Kota", "Juwana", "Jepara", "Pati"];
const STATUS_LIST = ["Belum dikerjakan", "Dalam proses", "Selesai"];
const EMPTY_STATE = { jobs: [], settings: { adminName: "ADMIN PLN" } };
let state;
let toastTimer;
let dialogOpener;

function showToast(message, type) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className = "toast is-visible " + (type || "success");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(function() {
    toast.classList.remove("is-visible");
  }, 3500);
}

function isValidJob(job) {
  if (!job || typeof job.id !== "string" || !job.id ||
      typeof job.name !== "string" || !job.name.trim() || job.name.length > 120 ||
      !ULP_LIST.includes(job.ulp) || typeof job.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(job.date) || !STATUS_LIST.includes(job.status)) {
    return false;
  }
  const parts = job.date.split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 &&
    date.getDate() === parts[2];
}

function readState() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return { jobs: [], settings: { adminName: EMPTY_STATE.settings.adminName } };
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.jobs) ||
      parsed.jobs.some(function(job) { return !isValidJob(job); }) ||
      new Set(parsed.jobs.map(function(job) { return job.id; })).size !== parsed.jobs.length ||
      !parsed.settings || typeof parsed.settings.adminName !== "string" ||
      !parsed.settings.adminName.trim() || parsed.settings.adminName.length > 40) {
    throw new Error("Format data penyimpanan tidak sesuai.");
  }
  return parsed;
}

function persist(nextState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    state = nextState;
    return true;
  } catch (error) {
    console.error("Gagal menyimpan data aplikasi:", error);
    showToast("Data gagal disimpan. Periksa ruang dan izin penyimpanan browser.", "error");
    return false;
  }
}

function formatDate(value) {
  if (!value) return "-";
  const parts = value.split("-");
  if (parts.length !== 3) return value;
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
    .toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function todayString() {
  const now = new Date();
  return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") +
    "-" + String(now.getDate()).padStart(2, "0");
}

function monthStartString() {
  return todayString().slice(0, 8) + "01";
}

function statusClass(status) {
  if (status === "Selesai") return "done";
  if (status === "Dalam proses") return "process";
  return "pending";
}

function makeCell(value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  return cell;
}

function makeStatus(status) {
  const badge = document.createElement("span");
  badge.className = "status " + statusClass(status);
  badge.textContent = status;
  return badge;
}

function makeEmptyRow(columnCount, message) {
  const row = document.createElement("tr");
  row.className = "empty-state";
  const cell = makeCell(message);
  cell.colSpan = columnCount;
  row.appendChild(cell);
  return row;
}

function matchesFilters(job, filters) {
  const query = (filters.query || "").trim().toLowerCase();
  return (!query || (job.name + " " + job.ulp + " " + job.status).toLowerCase().includes(query)) &&
    (!filters.ulp || job.ulp === filters.ulp) &&
    (!filters.status || job.status === filters.status) &&
    (!filters.start || job.date >= filters.start) &&
    (!filters.end || job.date <= filters.end);
}

function sortedJobs(jobs) {
  return jobs.slice().sort(function(a, b) {
    return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  });
}

function renderJobTable(tableBody, jobs, options) {
  if (!tableBody) return;
  tableBody.replaceChildren();
  if (!jobs.length) {
    tableBody.appendChild(makeEmptyRow(options.actions ? 6 : 5, options.emptyMessage));
    return;
  }
  sortedJobs(jobs).forEach(function(job, index) {
    const row = document.createElement("tr");
    row.appendChild(makeCell(String(index + 1)));
    row.appendChild(makeCell(job.name));
    row.appendChild(makeCell(job.ulp));
    row.appendChild(makeCell(formatDate(job.date)));
    const statusCell = document.createElement("td");
    statusCell.appendChild(makeStatus(job.status));
    row.appendChild(statusCell);
    if (options.actions) {
      const actions = document.createElement("td");
      actions.className = "row-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button button-small button-outline";
      edit.textContent = "Edit";
      edit.addEventListener("click", function() { openJobDialog(job); });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button button-small button-danger";
      remove.textContent = "Hapus";
      remove.addEventListener("click", function() { deleteJob(job.id); });
      actions.append(edit, remove);
      row.appendChild(actions);
    }
    tableBody.appendChild(row);
  });
}

function populateSelect(select, values, firstLabel) {
  if (!select) return;
  const currentValue = select.value;
  select.replaceChildren();
  const first = document.createElement("option");
  first.value = "";
  first.textContent = firstLabel;
  select.appendChild(first);
  values.forEach(function(value) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  });
  if (values.includes(currentValue)) select.value = currentValue;
}

function renderDashboard() {
  const jobs = state.jobs;
  const completed = jobs.filter(function(job) { return job.status === "Selesai"; }).length;
  const inProgress = jobs.filter(function(job) { return job.status === "Dalam proses"; }).length;
  const pending = jobs.length - completed - inProgress;
  const values = { total: jobs.length, done: completed, process: inProgress, pending: pending };
  Object.keys(values).forEach(function(key) {
    const element = document.querySelector('[data-stat="' + key + '"]');
    if (element) element.textContent = values[key];
  });

  const counts = ULP_LIST.map(function(ulp) {
    return jobs.filter(function(job) { return job.ulp === ulp; }).length;
  });
  const maximum = Math.max.apply(null, counts.concat([1]));
  document.querySelectorAll("[data-ulp-chart]").forEach(function(row) {
    const index = ULP_LIST.indexOf(row.dataset.ulpChart);
    const count = counts[index] || 0;
    const bar = row.querySelector(".bar");
    const label = row.querySelector("[data-ulp-count]");
    if (bar) bar.style.width = (count / maximum * 100) + "%";
    if (label) label.textContent = count;
  });

  const donut = document.querySelector("[data-status-chart]");
  if (donut) {
    const total = jobs.length;
    const doneEnd = total ? completed / total * 100 : 0;
    const processEnd = total ? (completed + inProgress) / total * 100 : 0;
    donut.style.background = total
      ? "conic-gradient(#2563eb 0% " + doneEnd + "%,#16a34a " + doneEnd +
        "% " + processEnd + "%,#f59e0b " + processEnd + "% 100%)"
      : "conic-gradient(#b8d5e9 0 100%)";
    donut.dataset.total = total;
  }
  renderJobTable(document.getElementById("recentJobs"), sortedJobs(jobs).slice(0, 5), {
    actions: false, emptyMessage: "Belum ada data pekerjaan."
  });
}

function renderDataPage() {
  const query = document.getElementById("cari");
  const status = document.getElementById("filterStatus");
  const ulp = document.getElementById("filterUlp");
  const filters = {
    query: query && query.value,
    status: status && status.value,
    ulp: ulp && ulp.value
  };
  renderJobTable(document.getElementById("jobRows"),
    state.jobs.filter(function(job) { return matchesFilters(job, filters); }), {
      actions: true, emptyMessage: "Tidak ada pekerjaan yang cocok. Tambahkan pekerjaan baru."
    });
}

function renderRecap() {
  const start = document.getElementById("recapStart");
  const end = document.getElementById("recapEnd");
  const ulp = document.getElementById("recapUlp");
  if (!start || !end || !ulp) return;
  const filtered = state.jobs.filter(function(job) {
    return matchesFilters(job, { start: start.value, end: end.value, ulp: ulp.value });
  });
  const counts = {
    total: filtered.length,
    done: filtered.filter(function(job) { return job.status === "Selesai"; }).length,
    process: filtered.filter(function(job) { return job.status === "Dalam proses"; }).length,
    pending: filtered.filter(function(job) { return job.status === "Belum dikerjakan"; }).length
  };
  Object.keys(counts).forEach(function(key) {
    const element = document.querySelector('[data-recap="' + key + '"]');
    if (element) element.textContent = counts[key];
  });
  const rows = document.getElementById("recapRows");
  if (!rows) return;
  rows.replaceChildren();
  if (!filtered.length) {
    rows.appendChild(makeEmptyRow(4, "Belum ada pekerjaan pada periode ini."));
    return;
  }
  ULP_LIST.forEach(function(name) {
    const group = filtered.filter(function(job) { return job.ulp === name; });
    if (!group.length) return;
    const row = document.createElement("tr");
    row.append(makeCell(name), makeCell(group.length),
      makeCell(group.filter(function(job) { return job.status === "Selesai"; }).length),
      makeCell(group.filter(function(job) { return job.status === "Dalam proses"; }).length));
    rows.appendChild(row);
  });
}

function getReportJobs() {
  const start = document.getElementById("reportStart");
  const end = document.getElementById("reportEnd");
  const ulp = document.getElementById("reportUlp");
  const status = document.getElementById("reportStatus");
  return state.jobs.filter(function(job) {
    return matchesFilters(job, {
      start: start && start.value,
      end: end && end.value,
      ulp: ulp && ulp.value,
      status: status && status.value
    });
  });
}

function renderReport() {
  const body = document.getElementById("reportRows");
  if (!body) return;
  const filtered = getReportJobs();
  const count = document.getElementById("reportCount");
  if (count) count.textContent = filtered.length + " pekerjaan ditemukan";
  renderJobTable(body, filtered, { actions: false, emptyMessage: "Tidak ada data untuk filter ini." });
}

function csvEscape(value) {
  let text = String(value == null ? "" : value);
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function downloadText(filename, content, mimeType) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
}

function exportCsv() {
  const jobs = sortedJobs(getReportJobs());
  if (!jobs.length) {
    showToast("Tidak ada data untuk diunduh.", "error");
    return;
  }
  const rows = [["No", "Nama Pekerjaan", "ULP", "Tanggal", "Status"]]
    .concat(jobs.map(function(job, index) {
      return [index + 1, job.name, job.ulp, job.date, job.status];
    }));
  const csv = "\uFEFF" + rows.map(function(row) {
    return row.map(csvEscape).join(",");
  }).join("\r\n");
  downloadText("laporan-pekerjaan-pln-up3-" + todayString() + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Laporan CSV berhasil diunduh.");
}

function openJobDialog(job) {
  const dialog = document.getElementById("jobModal");
  const form = document.getElementById("jobForm");
  if (!dialog || !form) return;
  dialogOpener = document.activeElement;
  form.reset();
  document.getElementById("jobId").value = job ? job.id : "";
  document.getElementById("jobName").value = job ? job.name : "";
  document.getElementById("jobUlp").value = job ? job.ulp : "";
  document.getElementById("jobDate").value = job ? job.date : todayString();
  document.getElementById("jobStatus").value = job ? job.status : STATUS_LIST[0];
  document.getElementById("jobModalTitle").textContent = job ? "Edit Pekerjaan" : "Tambah Pekerjaan";
  dialog.hidden = false;
  document.getElementById("jobName").focus();
}

function closeJobDialog() {
  const dialog = document.getElementById("jobModal");
  if (!dialog) return;
  dialog.hidden = true;
  if (dialogOpener && dialogOpener.isConnected) dialogOpener.focus();
  dialogOpener = null;
}

function saveJob(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const id = document.getElementById("jobId").value;
  const job = {
    id: id || (window.crypto && window.crypto.randomUUID
      ? window.crypto.randomUUID()
      : String(Date.now()) + Math.random().toString(16).slice(2)),
    name: document.getElementById("jobName").value.trim(),
    ulp: document.getElementById("jobUlp").value,
    date: document.getElementById("jobDate").value,
    status: document.getElementById("jobStatus").value
  };
  if (!job.name) {
    showToast("Nama pekerjaan wajib diisi.", "error");
    return;
  }
  const nextJobs = id
    ? state.jobs.map(function(existing) { return existing.id === id ? job : existing; })
    : state.jobs.concat([job]);
  if (!persist({ jobs: nextJobs, settings: state.settings })) return;
  closeJobDialog();
  renderAll();
  showToast(id ? "Perubahan pekerjaan disimpan." : "Pekerjaan berhasil ditambahkan.");
}

function deleteJob(id) {
  const job = state.jobs.find(function(item) { return item.id === id; });
  if (!job || !window.confirm('Hapus pekerjaan "' + job.name + '"?')) return;
  const nextJobs = state.jobs.filter(function(item) { return item.id !== id; });
  if (!persist({ jobs: nextJobs, settings: state.settings })) return;
  renderAll();
  showToast("Pekerjaan dihapus.");
}

function downloadBackup() {
  const backup = {
    app: "pln-up3-monitoring",
    version: 1,
    exportedAt: new Date().toISOString(),
    jobs: state.jobs,
    settings: state.settings
  };
  downloadText("cadangan-pln-up3-" + todayString() + ".json", JSON.stringify(backup, null, 2), "application/json");
  showToast("Cadangan data berhasil diunduh.");
}

function restoreBackup(file) {
  const reader = new FileReader();
  reader.onload = function() {
    try {
      const backup = JSON.parse(reader.result);
      if (!backup || backup.app !== "pln-up3-monitoring" || backup.version !== 1 ||
          !Array.isArray(backup.jobs) || backup.jobs.some(function(job) { return !isValidJob(job); }) ||
          new Set(backup.jobs.map(function(job) { return job.id; })).size !== backup.jobs.length ||
          !backup.settings || typeof backup.settings.adminName !== "string" ||
          !backup.settings.adminName.trim() || backup.settings.adminName.length > 40) {
        throw new Error("Format file cadangan tidak sesuai.");
      }
      if (!window.confirm("Pulihkan cadangan? Data saat ini akan diganti.")) return;
      if (persist({ jobs: backup.jobs, settings: backup.settings })) {
        renderAll();
        showToast("Cadangan berhasil dipulihkan.");
      }
    } catch (error) {
      console.error("Gagal memulihkan cadangan:", error);
      showToast(error instanceof SyntaxError ? "File cadangan bukan JSON yang valid." : error.message, "error");
    }
  };
  reader.onerror = function() {
    showToast("File cadangan tidak dapat dibaca.", "error");
  };
  reader.readAsText(file);
}

function renderSettings() {
  const name = document.getElementById("adminName");
  const count = document.getElementById("settingsJobCount");
  if (name) name.value = state.settings.adminName;
  if (count) count.textContent = state.jobs.length;
  document.querySelectorAll(".user").forEach(function(element) {
    element.textContent = state.settings.adminName;
  });
}

function renderAll() {
  renderDashboard();
  renderDataPage();
  renderRecap();
  renderReport();
  renderSettings();
}

function initializePage() {
  document.querySelectorAll("[data-date]").forEach(function(element) {
    element.textContent = new Date().toLocaleDateString("id-ID", {
      day: "2-digit", month: "long", year: "numeric"
    });
  });
  document.querySelectorAll("[data-filter-ulp]").forEach(function(select) {
    populateSelect(select, ULP_LIST, "Semua ULP");
  });
  populateSelect(document.getElementById("filterStatus"), STATUS_LIST, "Semua Status");
  populateSelect(document.getElementById("reportStatus"), STATUS_LIST, "Semua Status");

  const recapStart = document.getElementById("recapStart");
  const reportStart = document.getElementById("reportStart");
  const recapEnd = document.getElementById("recapEnd");
  const reportEnd = document.getElementById("reportEnd");
  if (recapStart) recapStart.value = monthStartString();
  if (reportStart) reportStart.value = monthStartString();
  if (recapEnd) recapEnd.value = todayString();
  if (reportEnd) reportEnd.value = todayString();

  try {
    state = readState();
  } catch (error) {
    console.error("Data aplikasi tidak dapat dibaca:", error);
    showToast("Data tidak dapat dibaca: " + error.message, "error");
    return;
  }

  const addButton = document.getElementById("addJobButton");
  if (addButton) addButton.addEventListener("click", function() { openJobDialog(null); });
  const closeButton = document.getElementById("closeJobDialog");
  if (closeButton) closeButton.addEventListener("click", closeJobDialog);
  const cancelButton = document.getElementById("cancelJobDialog");
  if (cancelButton) cancelButton.addEventListener("click", closeJobDialog);
  const jobForm = document.getElementById("jobForm");
  if (jobForm) jobForm.addEventListener("submit", saveJob);
  const modal = document.getElementById("jobModal");
  if (modal) modal.addEventListener("click", function(event) {
    if (event.target === modal) closeJobDialog();
  });
  document.addEventListener("keydown", function(event) {
    if (event.key === "Escape" && modal && !modal.hidden) closeJobDialog();
  });

  ["cari", "filterStatus", "filterUlp"].forEach(function(id) {
    const element = document.getElementById(id);
    if (element) element.addEventListener("input", renderDataPage);
    if (element && element.tagName === "SELECT") element.addEventListener("change", renderDataPage);
  });
  ["recapStart", "recapEnd", "recapUlp"].forEach(function(id) {
    const element = document.getElementById(id);
    if (element) element.addEventListener("change", renderRecap);
  });
  ["reportStart", "reportEnd", "reportUlp", "reportStatus"].forEach(function(id) {
    const element = document.getElementById(id);
    if (element) element.addEventListener("change", renderReport);
  });
  const exportButton = document.getElementById("exportCsv");
  if (exportButton) exportButton.addEventListener("click", exportCsv);

  const settingsForm = document.getElementById("settingsForm");
  if (settingsForm) settingsForm.addEventListener("submit", function(event) {
    event.preventDefault();
    const adminName = document.getElementById("adminName").value.trim();
    if (!adminName) {
      showToast("Nama pengguna tidak boleh kosong.", "error");
      return;
    }
    if (persist({ jobs: state.jobs, settings: { adminName: adminName } })) {
      renderSettings();
      showToast("Pengaturan berhasil disimpan.");
    }
  });
  const backupButton = document.getElementById("backupData");
  if (backupButton) backupButton.addEventListener("click", downloadBackup);
  const restoreInput = document.getElementById("restoreData");
  if (restoreInput) restoreInput.addEventListener("change", function() {
    if (restoreInput.files && restoreInput.files[0]) restoreBackup(restoreInput.files[0]);
    restoreInput.value = "";
  });
  const clearButton = document.getElementById("clearData");
  if (clearButton) clearButton.addEventListener("click", function() {
    if (!state.jobs.length) {
      showToast("Belum ada data pekerjaan untuk dihapus.", "error");
      return;
    }
    if (!window.confirm("Hapus semua data pekerjaan dari browser ini? Tindakan ini tidak dapat dibatalkan.")) return;
    if (persist({ jobs: [], settings: state.settings })) {
      renderAll();
      showToast("Semua data pekerjaan dihapus.");
    }
  });
  window.addEventListener("storage", function(event) {
    if (event.key !== STORAGE_KEY) return;
    try {
      state = readState();
      renderAll();
      showToast("Data diperbarui dari tab browser lain.");
    } catch (error) {
      console.error("Data aplikasi tidak dapat diperbarui:", error);
      showToast("Data dari tab lain tidak dapat dibaca: " + error.message, "error");
    }
  });
  renderAll();
}

initializePage();
