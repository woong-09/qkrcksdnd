"use strict";

const $ = selector => document.querySelector(selector);
const form = $("#program-form");
const config = window.RRD_CONFIG || {};
const connected = Boolean(config.supabaseUrl && config.supabaseKey);
const fields = ["title", "activity_date", "application_start", "application_deadline", "application_url"];
const selectFields = ["id", ...fields].join(",");
const samples = [
  { id: "00000000-0000-4000-8000-000000000001", title: "교내 AI 활용 경진대회", activity_date: "2026.12.28 14:00~16:00", application_start: "2026-12-14", application_deadline: "2026-12-23T17:00", application_url: "https://example.com/ai" },
  { id: "00000000-0000-4000-8000-000000000002", title: "진로 탐색 특강", activity_date: "2026.12.29 14:00~15:30", application_start: "2026-12-15", application_deadline: "2026-12-24T16:00", application_url: "https://example.com/career" },
  { id: "00000000-0000-4000-8000-000000000003", title: "과학 탐구 발표대회", activity_date: "2026.12.30 09:00~12:00", application_start: "2026-12-16", application_deadline: "2026-12-26T18:00", application_url: "https://example.com/science" }
];
let programs = [];
let editingId = null;
let saving = false;
let toastTimer;

function isSafeUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function validate(entry) {
  if (!entry.title || entry.title.length > 120) return "프로그램명을 120자 이내로 입력해 주세요.";
  if (!entry.activity_date || entry.activity_date.length > 200) return "활동 일정을 200자 이내로 입력해 주세요.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.application_start) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(entry.application_deadline)) return "신청 시작일과 마감 날짜 및 시간을 입력해 주세요.";
  if (entry.application_deadline < entry.application_start + "T00:00") return "신청 마감은 신청 시작일 이후여야 합니다.";
  if (!isSafeUrl(entry.application_url) || entry.application_url.length > 2048) return "http:// 또는 https://로 시작하는 올바른 신청 링크를 입력해 주세요.";
  return "";
}

async function api(path, options = {}) {
  const response = await fetch(config.supabaseUrl.replace(/\/$/, "") + "/rest/v1/programs" + path, {
    ...options,
    headers: { apikey: config.supabaseKey, "Content-Type": "application/json", ...options.headers },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("데이터를 불러오거나 저장할 수 없습니다. 잠시 후 다시 시도해 주세요.");
  return response.status === 204 ? null : response.json();
}

function displayDate(value) { return value.replaceAll("-", ".").replace("T", " ").slice(0, 16); }

function renderPrograms() {
  const cards = $("#cards");
  cards.replaceChildren();
  $("#count").textContent = programs.length;
  programs.forEach((item, index) => {
    const card = $("#program-template").content.cloneNode(true);
    card.querySelector("h3").textContent = item.title;
    card.querySelector(".program-icon use").setAttribute("href", "#" + ["spark", "compass", "atom"][index % 3]);
    card.querySelector(".activity").textContent = item.activity_date;
    card.querySelector(".period").textContent = displayDate(item.application_start) + " ~ " + displayDate(item.application_deadline);
    const apply = card.querySelector("a");
    if (isSafeUrl(item.application_url)) apply.href = item.application_url;
    else { apply.removeAttribute("href"); apply.setAttribute("aria-disabled", "true"); apply.title = "신청 링크를 수정해 주세요."; }
    apply.setAttribute("aria-label", item.title + " 신청하기 (새 탭)");
    const edit = card.querySelector("button");
    edit.setAttribute("aria-label", item.title + " 수정");
    edit.onclick = () => openEditor(item);
    cards.append(card);
  });
  if (!programs.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "아직 등록된 프로그램이 없어요. 첫 프로그램을 등록해 주세요.";
    cards.append(empty);
  }
}

async function loadPrograms() {
  $("#cards").setAttribute("aria-busy", "true");
  $("#load-error").hidden = true;
  $("#retry").disabled = true;
  try {
    programs = connected ? await api("?select=" + selectFields + "&order=id.asc") : samples;
    renderPrograms();
  } catch {
    $("#load-error-text").textContent = "프로그램을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.";
    $("#load-error").hidden = false;
    if (!programs.length) $("#cards").replaceChildren();
  } finally {
    $("#cards").setAttribute("aria-busy", "false");
    $("#retry").disabled = false;
  }
}

function showBrowse() {
  if (saving) return;
  $("#editor").hidden = true;
  $("#browse").hidden = false;
  $("#home").setAttribute("aria-current", "page");
  window.scrollTo(0, 0);
  $("#page-title").setAttribute("tabindex", "-1");
  $("#page-title").focus({ preventScroll: true });
}

function openEditor(item) {
  editingId = item?.id || null;
  form.reset();
  $("#form-error").hidden = true;
  $("#editor-title").textContent = item ? "프로그램 수정" : "프로그램 등록";
  $("#editor-description").textContent = item ? "더 정확한 정보로 함께 채워 주세요." : "새로운 기회를 함께 나눠 주세요.";
  for (const field of fields) form.elements[field].value = item?.[field]?.slice(0, field === "application_deadline" ? 16 : undefined) || "";
  updateMinimum();
  $("#browse").hidden = true;
  $("#editor").hidden = false;
  $("#home").removeAttribute("aria-current");
  window.scrollTo(0, 0);
  form.elements.title.focus({ preventScroll: true });
}

function updateMinimum() {
  const start = form.elements.application_start.value;
  form.elements.application_deadline.min = start ? start + "T00:00" : "";
}

function setSaving(value) {
  saving = value;
  for (const control of form.elements) control.disabled = value;
  $("#back").disabled = value;
  $("#save").textContent = value ? "저장 중…" : "저장하기";
  form.setAttribute("aria-busy", String(value));
}

function notify(message) {
  clearTimeout(toastTimer);
  $("#toast span").textContent = message;
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => { $("#toast").hidden = true; }, 4500);
}

form.onsubmit = async event => {
  event.preventDefault();
  if (saving) return;
  const entry = Object.fromEntries(fields.map(name => [name, form.elements[name].value.trim()]));
  const message = validate(entry) || (!connected ? "현재는 예시 화면입니다. Supabase 연결을 완료하면 프로그램을 저장할 수 있어요." : "");
  $("#form-error").hidden = true;
  if (message) {
    $("#form-error").textContent = message;
    $("#form-error").hidden = false;
    return;
  }
  setSaving(true);
  try {
    const query = editingId ? "?id=eq." + encodeURIComponent(editingId) : "";
    const rows = await api(query + (query ? "&" : "?") + "select=" + selectFields, {
      method: editingId ? "PATCH" : "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(entry)
    });
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error("이 프로그램을 저장할 수 없습니다. 목록을 새로고침한 뒤 다시 시도해 주세요.");
    const updated = Boolean(editingId);
    programs = updated ? programs.map(item => item.id === editingId ? rows[0] : item) : [...programs, rows[0]];
    renderPrograms();
    setSaving(false);
    showBrowse();
    notify(updated ? "프로그램 정보를 수정했어요." : "새 프로그램을 등록했어요.");
  } catch (error) {
    $("#form-error").textContent = error.name === "TimeoutError" ? "연결 시간이 초과됐어요. 목록에서 저장 여부를 확인한 뒤 다시 시도해 주세요." : "저장하지 못했어요. 입력 내용은 유지됩니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.";
    $("#form-error").hidden = false;
  } finally { setSaving(false); }
};

$("#add").onclick = () => openEditor();
$("#back").onclick = $("#cancel").onclick = showBrowse;
$("#home").onclick = showBrowse;
$("#retry").onclick = loadPrograms;
form.elements.application_start.oninput = updateMinimum;
if (!connected) {
  $("#connection-notice").hidden = false;
  $("#connection-notice").textContent = "미리보기 · 아래 3개는 예시 프로그램입니다. Supabase 연결 후 실제 프로그램을 등록하고 함께 확인할 수 있어요.";
}
loadPrograms();
