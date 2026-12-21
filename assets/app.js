const STORAGE_KEY = "pln-up3-monitoring-v1";
const ULP_LIST = ["Kudus Kota", "Juwana", "Jepara", "Pati"];
const STATUS_LIST = ["Belum dikerjakan", "Dalam proses", "Selesai"];
const SHEETS_TAB_NAME = "Pekerjaan";
const SHEETS_HEADERS = ["ID", "Nama Pekerjaan", "ULP", "Tanggal", "Status"];
const GOOGLE_IDENTITY_SCRIPT = "https://accounts.google.com/gsi/client";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets/";
const DEFAULT_SPREADSHEET_ID = "1NcNgVxnwbjHVRYg9UxqDrFiRRDqJFT9BDUfkoMdqaV8";
const EMPTY_STATE = {
  jobs: [],
  settings: {
    adminName: "ADMIN PLN",
    google: { clientId: "", spreadsheetId: "" }
  }
};
let state;
let toastTimer;
let dialogOpener;
let googleIdentityPromise;
let googleAccessToken = "";
let googleAccessTokenExpiresAt = 0;
let sheetStatusMessage = "";
let sheetStatusError = false;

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

function normalizeSettings(settings) {
  if (!settings || typeof settings.adminName !== "string" ||
      !settings.adminName.trim() || settings.adminName.length > 40) {
    throw new Error("Format pengaturan aplikasi tidak sesuai.");
  }
  const google = settings.google || {};
  if (typeof google !== "object" || Array.isArray(google) ||
      (typeof google.clientId !== "undefined" && typeof google.clientId !== "string") ||
      (typeof google.spreadsheetId !== "undefined" && typeof google.spreadsheetId !== "string")) {
    throw new Error("Format pengaturan Google Sheets tidak sesuai.");
  }
  return {
    adminName: settings.adminName,
    google: {
      clientId: google.clientId || "",
      spreadsheetId: google.spreadsheetId || ""
    }
  };
}

function readState() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return JSON.parse(JSON.stringify(EMPTY_STATE));
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.jobs) ||
      parsed.jobs.some(function(job) { return !isValidJob(job); }) ||
      new Set(parsed.jobs.map(function(job) { return job.id; })).size !== parsed.jobs.length ||
      !parsed.settings || typeof parsed.settings.adminName !== "string" ||
      !parsed.settings.adminName.trim() || parsed.settings.adminName.length > 40) {
    throw new Error("Format data penyimpanan tidak sesuai.");
  }
  return {
    jobs: parsed.jobs,
    settings: normalizeSettings(parsed.settings)
  };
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

function hasGoogleConfiguration(settings) {
  return settings && settings.clientId && settings.spreadsheetId;
}

function normalizeSpreadsheetId(value) {
  const text = value.trim();
  const match = text.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  return match ? match[1] : text;
}

function setSheetStatus(message, isError) {
  sheetStatusMessage = message;
  sheetStatusError = Boolean(isError);
  const element = document.getElementById("sheetSyncStatus");
  if (!element) return;
  element.textContent = message;
  element.className = "sync-status" + (sheetStatusError ? " is-error" : "");
}

function loadGoogleIdentity() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) {
    return Promise.resolve();
  }
  if (googleIdentityPromise) return googleIdentityPromise;
  googleIdentityPromise = new Promise(function(resolve, reject) {
    const script = document.createElement("script");
    script.src = GOOGLE_IDENTITY_SCRIPT;
    script.async = true;
    script.onload = function() {
      if (window.google && window.google.accounts && window.google.accounts.oauth2) {
        resolve();
      } else {
        googleIdentityPromise = null;
        reject(new Error("Layanan Google Identity tidak berhasil dimuat."));
      }
    };
    script.onerror = function() {
      googleIdentityPromise = null;
      reject(new Error("Tidak dapat memuat layanan Google Identity."));
    };
    document.head.appendChild(script);
  });
  return googleIdentityPromise;
}

function requestGoogleAccessToken(clientId) {
  if (googleAccessToken && Date.now() < googleAccessTokenExpiresAt - 60000) {
    return Promise.resolve(googleAccessToken);
  }
  if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
    return Promise.reject(new Error("Layanan Google belum siap. Buka Pengaturan dan coba lagi."));
  }
  return new Promise(function(resolve, reject) {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      callback: function(response) {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || "Otorisasi Google gagal."));
          return;
        }
        googleAccessToken = response.access_token;
        googleAccessTokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
        resolve(googleAccessToken);
      },
      error_callback: function(error) {
        reject(new Error(error.message || "Jendela otorisasi Google tidak dapat dibuka."));
      }
    });
    tokenClient.requestAccessToken({ prompt: "" });
  });
}

async function googleSheetsRequest(url, token, options) {
  const requestOptions = Object.assign({}, options || {});
  requestOptions.headers = Object.assign({}, requestOptions.headers || {}, {
    Authorization: "Bearer " + token
  });
  if (requestOptions.body) requestOptions.headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(url, requestOptions);
  } catch (error) {
    throw new Error("Koneksi ke Google Sheets gagal: " + error.message);
  }
  const responseText = await response.text();
  let result = {};
  if (responseText) {
    try {
      result = JSON.parse(responseText);
    } catch (error) {
      throw new Error("Respons Google Sheets tidak dapat dibaca.");
    }
  }
  if (!response.ok) {
    const message = result.error && result.error.message;
    throw new Error("Google Sheets (" + response.status + "): " +
      (message || response.statusText || "permintaan gagal."));
  }
  return result;
}

function googleSpreadsheetUrl(spreadsheetId) {
  return SHEETS_API + encodeURIComponent(spreadsheetId);
}

function googleValuesUrl(spreadsheetId, range, action) {
  return googleSpreadsheetUrl(spreadsheetId) + "/values/" +
    encodeURIComponent("'" + SHEETS_TAB_NAME + "'!" + range) + (action || "");
}

async function ensureGoogleSheet(token, spreadsheetId) {
  const baseUrl = googleSpreadsheetUrl(spreadsheetId);
  const metadata = await googleSheetsRequest(
    baseUrl + "?fields=" + encodeURIComponent("sheets.properties.title"),
    token,
    { method: "GET" }
  );
  const sheets = metadata.sheets || [];
  const exists = sheets.some(function(sheet) {
    return sheet.properties && sheet.properties.title === SHEETS_TAB_NAME;
  });
  if (!exists) {
    await googleSheetsRequest(baseUrl + ":batchUpdate", token, {
      method: "POST",
      body: JSON.stringify({
        requests: [{ addSheet: { properties: { title: SHEETS_TAB_NAME } } }]
      })
    });
  }
}

function sheetDateToInput(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const localDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (localDate) {
    return localDate[3] + "-" + localDate[2].padStart(2, "0") + "-" +
      localDate[1].padStart(2, "0");
  }
  return "";
}

function parseGoogleSheetRows(values) {
  if (!values.length) return { hasHeader: false, jobs: [] };
  if (!SHEETS_HEADERS.every(function(header, index) {
    return values[0][index] === header;
  })) {
    throw new Error('Tab "' + SHEETS_TAB_NAME + '" harus memakai kolom: ' + SHEETS_HEADERS.join(", ") + ".");
  }
  const jobs = [];
  const ids = new Set();
  values.slice(1).forEach(function(row, index) {
    if (!row[0]) return;
    const job = {
      id: String(row[0]),
      name: String(row[1] || ""),
      ulp: String(row[2] || ""),
      date: sheetDateToInput(row[3]),
      status: String(row[4] || "")
    };
    if (!isValidJob(job) || ids.has(job.id)) {
      throw new Error("Data pada baris " + (index + 2) + ' di tab "' + SHEETS_TAB_NAME + '" tidak valid.');
    }
    ids.add(job.id);
    jobs.push(job);
  });
  return { hasHeader: true, jobs: jobs };
}

async function readGoogleSheet(token, spreadsheetId) {
  await ensureGoogleSheet(token, spreadsheetId);
  const result = await googleSheetsRequest(
    googleValuesUrl(spreadsheetId, "A:E") + "?valueRenderOption=UNFORMATTED_VALUE",
    token,
    { method: "GET" }
  );
  const values = result.values || [];
  return { values: values, parsed: parseGoogleSheetRows(values) };
}

async function writeGoogleSheetJobs(token, spreadsheetId, jobs, oldRowCount) {
  const values = [SHEETS_HEADERS].concat(sortedJobs(jobs).map(function(job) {
    return [job.id, job.name, job.ulp, job.date, job.status];
  }));
  await googleSheetsRequest(
    googleValuesUrl(spreadsheetId, "A1:E" + values.length) + "?valueInputOption=RAW",
    token,
    { method: "PUT", body: JSON.stringify({ values: values }) }
  );
  if (oldRowCount > values.length) {
    await googleSheetsRequest(
      googleValuesUrl(spreadsheetId, "A" + (values.length + 1) + ":E" + oldRowCount) + ":clear",
      token,
      { method: "POST", body: JSON.stringify({}) }
    );
  }
}

async function writeGoogleJob(token, job, operation) {
  const spreadsheetId = state.settings.google.spreadsheetId;
  const sheet = await readGoogleSheet(token, spreadsheetId);
  let remoteJobs = sheet.parsed.jobs;
  if (operation === "create" && !remoteJobs.length && state.jobs.length &&
      !window.confirm('Spreadsheet masih kosong. Kirim data lokal ke tab "' + SHEETS_TAB_NAME + '"?')) {
    throw new Error("Penyimpanan data lokal ke spreadsheet dibatalkan.");
  }
  if (!sheet.parsed.hasHeader) {
    if (operation !== "create") {
      throw new Error("Sheet belum berisi data. Sinkronkan dahulu sebelum mengubah pekerjaan.");
    }
    remoteJobs = state.jobs;
    await writeGoogleSheetJobs(token, spreadsheetId, remoteJobs, 0);
  } else if (operation === "create" && !remoteJobs.length && state.jobs.length) {
    remoteJobs = state.jobs;
    await writeGoogleSheetJobs(token, spreadsheetId, remoteJobs, sheet.values.length);
  }
  if (operation === "create") {
    await googleSheetsRequest(
      googleValuesUrl(spreadsheetId, "A:E", ":append") +
        "?valueInputOption=RAW&insertDataOption=INSERT_ROWS",
      token,
      {
        method: "POST",
        body: JSON.stringify({ values: [[job.id, job.name, job.ulp, job.date, job.status]] })
      }
    );
    return remoteJobs.concat([job]);
  }
  const rowIndex = sheet.values.findIndex(function(row, index) {
    return index > 0 && String(row[0]) === job.id;
  });
  if (rowIndex < 0) {
    throw new Error("Pekerjaan tidak ditemukan di spreadsheet. Sinkronkan data dahulu.");
  }
  const sheetRow = rowIndex + 1;
  if (operation === "update") {
    await googleSheetsRequest(
      googleValuesUrl(spreadsheetId, "A" + sheetRow + ":E" + sheetRow) + "?valueInputOption=RAW",
      token,
      {
        method: "PUT",
        body: JSON.stringify({
          values: [[job.id, job.name, job.ulp, job.date, job.status]]
        })
      }
    );
    return remoteJobs.map(function(existing) { return existing.id === job.id ? job : existing; });
  } else {
    await googleSheetsRequest(
      googleValuesUrl(spreadsheetId, "A" + sheetRow + ":E" + sheetRow) + ":clear",
      token,
      { method: "POST", body: JSON.stringify({}) }
    );
    return remoteJobs.filter(function(existing) { return existing.id !== job.id; });
  }
}

async function syncFromGoogleSheet() {
  if (!hasGoogleConfiguration(state.settings.google)) {
    showToast("Isi dan simpan Google OAuth Client ID serta Spreadsheet ID di Pengaturan.", "error");
    return;
  }
  const button = document.querySelector("[data-sync-google]");
  if (button) button.disabled = true;
  setSheetStatus("Menghubungkan dan membaca spreadsheet…", false);
  try {
    const token = await requestGoogleAccessToken(state.settings.google.clientId);
    const spreadsheetId = state.settings.google.spreadsheetId;
    const sheet = await readGoogleSheet(token, spreadsheetId);
    if (!sheet.parsed.jobs.length) {
      if (state.jobs.length && !window.confirm(
        'Spreadsheet masih kosong. Kirim data lokal ke tab "' + SHEETS_TAB_NAME + '"?'
      )) {
        throw new Error("Sinkronisasi dibatalkan; data spreadsheet tidak diubah.");
      }
      await writeGoogleSheetJobs(token, spreadsheetId, state.jobs, sheet.values.length);
      const nextState = { jobs: state.jobs, settings: state.settings };
      if (!persist(nextState)) return;
      renderAll();
      setSheetStatus("Spreadsheet siap dan tersinkron.", false);
      showToast("Tab Pekerjaan sudah siap di Google Sheets.");
      return;
    }
    if (state.jobs.length && JSON.stringify(sortedJobs(state.jobs)) !==
        JSON.stringify(sortedJobs(sheet.parsed.jobs)) &&
        !window.confirm("Data di browser akan diganti dengan data dari Google Sheets. Lanjutkan?")) {
      throw new Error("Sinkronisasi dibatalkan; data browser tidak diubah.");
    }
    const nextState = { jobs: sheet.parsed.jobs, settings: state.settings };
    if (!persist(nextState)) return;
    renderAll();
    setSheetStatus("Data berhasil dimuat dari Google Sheets.", false);
    showToast("Data berhasil disinkronkan dari Google Sheets.");
  } catch (error) {
    console.error("Sinkronisasi Google Sheets gagal:", error);
    setSheetStatus("Sinkronisasi gagal: " + error.message, true);
    showToast("Sinkronisasi gagal: " + error.message, "error");
  } finally {
    if (button) button.disabled = !hasGoogleConfiguration(state.settings.google);
  }
}

async function clearGoogleSheet(token) {
  const spreadsheetId = state.settings.google.spreadsheetId;
  const sheet = await readGoogleSheet(token, spreadsheetId);
  if (!sheet.parsed.hasHeader || !sheet.values.length) return;
  if (sheet.values.length > 1) {
    await googleSheetsRequest(
      googleValuesUrl(spreadsheetId, "A2:E" + sheet.values.length) + ":clear",
      token,
      { method: "POST", body: JSON.stringify({}) }
    );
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

async function saveJob(event) {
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
  let nextJobs = id
    ? state.jobs.map(function(existing) { return existing.id === id ? job : existing; })
    : state.jobs.concat([job]);
  const cloudConfigured = hasGoogleConfiguration(state.settings.google);
  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  try {
    if (cloudConfigured) {
      const token = await requestGoogleAccessToken(state.settings.google.clientId);
      nextJobs = await writeGoogleJob(token, job, id ? "update" : "create");
    }
    const nextState = { jobs: nextJobs, settings: state.settings };
    if (!persist(nextState)) {
      if (cloudConfigured) {
        state = nextState;
        renderAll();
        showToast("Spreadsheet tersimpan, tetapi cache browser gagal disimpan.", "error");
      }
      return;
    }
    closeJobDialog();
    renderAll();
    showToast(id ? "Perubahan pekerjaan disimpan." : "Pekerjaan berhasil ditambahkan.");
    if (cloudConfigured) setSheetStatus("Perubahan pekerjaan tersimpan di Google Sheets.", false);
  } catch (error) {
    console.error("Gagal menyimpan pekerjaan ke Google Sheets:", error);
    setSheetStatus("Gagal menyimpan ke Google Sheets: " + error.message, true);
    showToast("Pekerjaan tidak disimpan: " + error.message, "error");
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}

async function deleteJob(id) {
  const job = state.jobs.find(function(item) { return item.id === id; });
  if (!job || !window.confirm('Hapus pekerjaan "' + job.name + '"?')) return;
  let nextJobs = state.jobs.filter(function(item) { return item.id !== id; });
  const cloudConfigured = hasGoogleConfiguration(state.settings.google);
  try {
    if (cloudConfigured) {
      const token = await requestGoogleAccessToken(state.settings.google.clientId);
      nextJobs = await writeGoogleJob(token, job, "delete");
    }
  } catch (error) {
    console.error("Gagal menghapus pekerjaan dari Google Sheets:", error);
    setSheetStatus("Gagal menghapus dari Google Sheets: " + error.message, true);
    showToast("Pekerjaan tidak dihapus: " + error.message, "error");
    return;
  }
  const nextState = { jobs: nextJobs, settings: state.settings };
  if (!persist(nextState)) {
    if (cloudConfigured) {
      state = nextState;
      renderAll();
      showToast("Pekerjaan terhapus di spreadsheet, tetapi cache browser gagal disimpan.", "error");
    }
    return;
  }
  renderAll();
  showToast("Pekerjaan dihapus.");
  if (cloudConfigured) setSheetStatus("Perubahan pekerjaan tersimpan di Google Sheets.", false);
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
      if (persist({ jobs: backup.jobs, settings: normalizeSettings(backup.settings) })) {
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
  const clientId = document.getElementById("googleClientId");
  const spreadsheetId = document.getElementById("googleSpreadsheetId");
  const disconnectButton = document.getElementById("disconnectGoogle");
  const configured = hasGoogleConfiguration(state.settings.google);
  const googleReady = window.google && window.google.accounts && window.google.accounts.oauth2;
  if (name) name.value = state.settings.adminName;
  if (count) count.textContent = state.jobs.length;
  if (clientId) clientId.value = state.settings.google.clientId;
  if (spreadsheetId) {
    spreadsheetId.value = state.settings.google.spreadsheetId || DEFAULT_SPREADSHEET_ID;
  }
  document.querySelectorAll("[data-sync-google]").forEach(function(button) {
    button.disabled = !configured || !googleReady;
  });
  if (disconnectButton) disconnectButton.disabled = !configured;
  const status = document.getElementById("sheetSyncStatus");
  if (status) {
    setSheetStatus(sheetStatusMessage || (configured
      ? "Konfigurasi tersimpan. Klik Sinkron untuk memuat data terbaru."
      : "Belum terhubung. Data tersimpan di browser ini."), sheetStatusError);
  }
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
  document.querySelectorAll("[data-sync-google]").forEach(function(button) {
    button.addEventListener("click", syncFromGoogleSheet);
  });

  const settingsForm = document.getElementById("settingsForm");
  if (settingsForm) settingsForm.addEventListener("submit", function(event) {
    event.preventDefault();
    const adminName = document.getElementById("adminName").value.trim();
    if (!adminName) {
      showToast("Nama pengguna tidak boleh kosong.", "error");
      return;
    }
    if (persist({
      jobs: state.jobs,
      settings: Object.assign({}, state.settings, { adminName: adminName })
    })) {
      renderSettings();
      showToast("Pengaturan berhasil disimpan.");
    }
  });
  const googleSettingsForm = document.getElementById("googleSettingsForm");
  if (googleSettingsForm) googleSettingsForm.addEventListener("submit", function(event) {
    event.preventDefault();
    const clientId = document.getElementById("googleClientId").value.trim();
    const spreadsheetId = normalizeSpreadsheetId(
      document.getElementById("googleSpreadsheetId").value
    );
    if (!clientId.endsWith(".apps.googleusercontent.com")) {
      showToast("Masukkan OAuth Client ID Web yang valid.", "error");
      return;
    }
    if (!/^[A-Za-z0-9_-]+$/.test(spreadsheetId)) {
      showToast("Masukkan URL atau ID Google Spreadsheet yang valid.", "error");
      return;
    }
    const nextState = {
      jobs: state.jobs,
      settings: Object.assign({}, state.settings, {
        google: { clientId: clientId, spreadsheetId: spreadsheetId }
      })
    };
    if (!persist(nextState)) return;
    googleAccessToken = "";
    googleAccessTokenExpiresAt = 0;
    sheetStatusMessage = "";
    sheetStatusError = false;
    renderSettings();
    setSheetStatus("Memuat koneksi Google…", false);
    loadGoogleIdentity().then(function() {
      renderSettings();
      setSheetStatus("Google siap. Tekan Sinkron untuk memuat spreadsheet.", false);
      showToast("Konfigurasi tersimpan. Tekan Sinkron untuk memuat data.");
    }).catch(function(error) {
      console.error("Google Identity Services gagal dimuat:", error);
      setSheetStatus(error.message, true);
      showToast(error.message, "error");
    });
  });
  const disconnectGoogle = document.getElementById("disconnectGoogle");
  if (disconnectGoogle) disconnectGoogle.addEventListener("click", function() {
    if (!hasGoogleConfiguration(state.settings.google)) return;
    if (!window.confirm("Putuskan spreadsheet dari browser ini? Data di spreadsheet tidak dihapus.")) return;
    googleAccessToken = "";
    googleAccessTokenExpiresAt = 0;
    const nextState = {
      jobs: state.jobs,
      settings: Object.assign({}, state.settings, {
        google: { clientId: "", spreadsheetId: "" }
      })
    };
    if (persist(nextState)) {
      sheetStatusMessage = "";
      sheetStatusError = false;
      setSheetStatus("Koneksi spreadsheet diputus. Data spreadsheet tetap ada.", false);
      renderAll();
      showToast("Spreadsheet diputus dari browser ini.");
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
  if (clearButton) clearButton.addEventListener("click", async function() {
    if (!state.jobs.length) {
      showToast("Belum ada data pekerjaan untuk dihapus.", "error");
      return;
    }
    if (!window.confirm("Hapus semua data pekerjaan dari browser ini? Tindakan ini tidak dapat dibatalkan.")) return;
    const cloudConfigured = hasGoogleConfiguration(state.settings.google);
    try {
      if (cloudConfigured) {
        const token = await requestGoogleAccessToken(state.settings.google.clientId);
        await clearGoogleSheet(token);
      }
    } catch (error) {
      console.error("Gagal menghapus data dari Google Sheets:", error);
      setSheetStatus("Gagal menghapus dari Google Sheets: " + error.message, true);
      showToast("Data tidak dihapus: " + error.message, "error");
      return;
    }
    const nextState = { jobs: [], settings: state.settings };
    if (!persist(nextState)) {
      if (cloudConfigured) {
        state = nextState;
        renderAll();
        showToast("Data terhapus di spreadsheet, tetapi cache browser gagal disimpan.", "error");
      }
      return;
    }
    renderAll();
    showToast("Semua data pekerjaan dihapus.");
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
  if (hasGoogleConfiguration(state.settings.google)) {
    loadGoogleIdentity().then(function() {
      renderSettings();
    }).catch(function(error) {
      console.error("Google Identity Services gagal dimuat:", error);
      setSheetStatus(error.message, true);
    });
  }
}

initializePage();
