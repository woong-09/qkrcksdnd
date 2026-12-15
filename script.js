const select = selector => document.querySelector(selector);
const form = select("form");
const key = "rrd.programs";
let programs = samples;
let fullList = false;
let editing;

try {
  programs = JSON.parse(localStorage.getItem(key)) ?? samples;
} catch {
  // 저장소를 읽을 수 없어도 샘플은 표시한다.
}

function showPrograms(all) {
  fullList = all;
  select("#editor").hidden = true;
  select("#browse").hidden = false;
  select("#home").setAttribute("aria-current", all ? "false" : "page");
  select("#list").setAttribute("aria-current", all ? "page" : "false");
  select("#list span").textContent = programs.length;
  const cards = select("#cards");
  cards.replaceChildren();
  for (const item of all ? programs : programs.slice(0, 3)) {
    const card = select("template").content.cloneNode(true);
    card.querySelector("h2").textContent = item.title;
    const [activity, period] = card.querySelectorAll("span");
    activity.textContent = item.activity_date;
    period.textContent = (item.application_start + " ~ " + item.application_deadline)
      .replaceAll("-", ".").replace("T", " ");
    card.querySelector("a").href = item.application_url;
    card.querySelector("button").onclick = () => openEditor(item);
    cards.append(card);
  }
  window.scrollTo(0, 0);
}

function openEditor(item) {
  editing = item;
  form.reset();
  select("[role=alert]").hidden = true;
  select("#editor h2").textContent = item ? "프로그램 수정" : "프로그램 등록";
  for (const input of form.querySelectorAll("input")) {
    input.value = item?.[input.name] ?? "";
  }
  updateMinimum();
  select("#browse").hidden = true;
  select("#editor").hidden = false;
  window.scrollTo(0, 0);
}

function updateMinimum() {
  const start = form.elements.application_start.value;
  form.elements.application_deadline.min = start ? start + "T00:00" : "";
}

form.elements.application_start.oninput = updateMinimum;
form.onsubmit = event => {
  event.preventDefault();
  const entry = { id: editing?.id ?? Date.now(), ...Object.fromEntries(new FormData(form)) };
  const next = editing
    ? programs.map(item => item.id === editing.id ? entry : item)
    : [entry, ...programs];
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    select("[role=alert]").hidden = false;
    return;
  }
  programs = next;
  showPrograms(fullList);
};

select("#home").onclick = () => showPrograms(false);
select("#list").onclick = () => showPrograms(true);
select("#add").onclick = () => openEditor();
select("#back").onclick = select("#cancel").onclick = () => showPrograms(fullList);
showPrograms(false);
