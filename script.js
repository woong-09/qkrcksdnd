'use strict';

const RRD = (() => {
  const SUBJECTS = {
    '국어': { bg: '#f5d7e4', ink: '#8e4668', icon: 'book' },
    '수학': { bg: '#ddd3fa', ink: '#6543a6', icon: 'spark' },
    '영어': { bg: '#ccebdc', ink: '#347459', icon: 'book' },
    '과학': { bg: '#d0e5fb', ink: '#3f6899', icon: 'atom' },
    '사회': { bg: '#fae1b7', ink: '#8a6329', icon: 'compass' },
    '정보': { bg: '#d4dcfb', ink: '#4b5da3', icon: 'grid' },
    '예체능': { bg: '#f9d3cc', ink: '#9b584c', icon: 'spark' },
    '진로': { bg: '#e8d5ef', ink: '#85539d', icon: 'compass' }
  };
  const FIELDS = 'id,title,activity_date,application_start,application_deadline,application_url,application_method,subjects,grades,activity_start,activity_end,activity_time,is_example';
  const DAY = 86400000;
  function dayNumber(value) { return Date.parse(value.slice(0, 10) + 'T00:00:00Z') / DAY; }
  function dayString(value) { return new Date(value * DAY).toISOString().slice(0, 10); }
  function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dayNumber(value)) && dayString(dayNumber(value)) === value; }
  function todayKorea() {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    return ['year', 'month', 'day'].map(type => parts.find(x => x.type === type).value).join('-');
  }
  function displayDate(value) { return (value || '').replaceAll('-', '.').replace('T', ' ').slice(0, 16); }
  function dateRange(start, end) { return start === end ? displayDate(start) : displayDate(start) + ' ~ ' + displayDate(end); }
  function safeUrl(value) {
    try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; }
    catch { return false; }
  }
  function legacyActivity(item) {
    if (item.activity_start && item.activity_end) return {start: item.activity_start, end: item.activity_end};
    const match = (item.activity_date || '').match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
    if (!match) return null;
    const date = [match[1], match[2].padStart(2, '0'), match[3].padStart(2, '0')].join('-');
    return validDate(date) ? {start: date, end: date} : null;
  }
  function intervalFor(item, kind) {
    const period = kind === 'activity' ? legacyActivity(item) : {start: item.application_start, end: item.application_deadline?.slice(0, 10)};
    if (!period || !validDate(period.start || '') || !validDate(period.end || '') || period.end < period.start) return null;
    return { item, start: dayNumber(period.start), end: dayNumber(period.end) };
  }
  function filterPrograms(items, { subjects = [], grades = [] } = {}) {
    return items.filter(item => (!subjects.length || (item.subjects || []).some(s => subjects.includes(s))) && (!grades.length || (item.grades || [1, 2, 3]).some(g => grades.includes(g))));
  }
  function calendarLayout(year, month, items, kind = 'application') {
    const monthStart = Date.UTC(year, month, 1) / DAY;
    const monthEnd = Date.UTC(year, month + 1, 0) / DAY;
    const gridStart = monthStart - new Date(monthStart * DAY).getUTCDay();
    const weekCount = Math.ceil((monthEnd - gridStart + 1) / 7);
    const gridEnd = gridStart + weekCount * 7 - 1;
    const intervals = items.map(item => intervalFor(item, kind)).filter(Boolean);
    const visible = intervals.filter(x => x.start <= gridEnd && x.end >= gridStart).sort((a, b) => a.start - b.start || b.end - a.end || a.item.id.localeCompare(b.item.id));
    const laneEnds = [];
    for (const event of visible) {
      let lane = laneEnds.findIndex(end => end < event.start);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = event.end;
      event.lane = lane;
    }
    const weeks = Array.from({length: weekCount}, (_, week) => {
      const start = gridStart + week * 7, end = start + 6;
      const segments = visible.filter(x => x.start <= end && x.end >= start).map(x => ({...x, from: Math.max(start, x.start), to: Math.min(end, x.end), column: Math.max(start, x.start) - start + 1, span: Math.min(end, x.end) - Math.max(start, x.start) + 1}));
      return {start, segments, lanes: Math.max(2, ...segments.map(x => x.lane + 1))};
    });
    return {weeks, monthStart, monthEnd, inMonth: intervals.filter(x => x.start <= monthEnd && x.end >= monthStart).length, missingDates: items.length - intervals.length};
  }
  function buildRecord(data) {
    const trim = key => String(data[key] || '').trim();
    const start = trim('activity_start'), end = trim('activity_end'), time = trim('activity_time');
    return {
      title: trim('title'), subjects: [...new Set(data.subjects || [])], grades: [...new Set((data.grades || []).map(Number))],
      activity_start: start, activity_end: end, activity_time: time,
      activity_date: dateRange(start, end) + (time ? ' · ' + time : ''),
      application_start: trim('application_start'), application_deadline: trim('application_deadline'),
      application_url: trim('application_url') || null, application_method: trim('application_method'), is_example: Boolean(data.is_example)
    };
  }
  function validate(record) {
    if (!record.title || record.title.length > 120) return '프로그램명을 120자 이내로 입력해 주세요.';
    if (!record.subjects.length || record.subjects.some(s => !SUBJECTS[s])) return '관련 과목을 하나 이상 선택해 주세요.';
    if (!record.grades.length || record.grades.some(g => ![1, 2, 3].includes(g))) return '대상 학년을 하나 이상 선택해 주세요.';
    if (!validDate(record.activity_start) || !validDate(record.activity_end) || record.activity_end < record.activity_start) return '활동 종료일은 시작일과 같거나 이후여야 합니다.';
    if (record.activity_time.length > 120 || record.activity_date.length > 200) return '활동 시간·장소는 120자 이내로 입력해 주세요.';
    if (!validDate(record.application_start) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(record.application_deadline) || !validDate(record.application_deadline.slice(0, 10)) || !/T(?:[01]\d|2[0-3]):[0-5]\d$/.test(record.application_deadline)) return '신청 시작일과 마감 날짜·시간을 정확하게 입력해 주세요.';
    if (record.application_deadline < record.application_start + 'T00:00') return '신청 마감은 시작일 이후여야 합니다.';
    if (record.application_url && (!safeUrl(record.application_url) || record.application_url.length > 2048)) return '올바른 http:// 또는 https:// 신청 링크를 입력해 주세요.';
    if (!record.application_url && !record.application_method) return '신청 링크가 없다면 담당 선생님 등 신청 방법을 적어 주세요.';
    if (record.application_method.length > 500) return '신청 방법은 500자 이내로 입력해 주세요.';
    return '';
  }
  function createClient(config, fetcher = fetch) {
    async function request(query = '', options = {}) {
      const response = await fetcher(config.supabaseUrl.replace(/\/$/, '') + '/rest/v1/programs' + query, {
        ...options, headers: {apikey: config.supabaseKey, 'Content-Type': 'application/json', ...options.headers}, signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error('데이터베이스 요청에 실패했습니다.');
      return response.status === 204 ? null : response.json();
    }
    return {
      async list() {
        const result = [];
        for (let offset = 0; ; offset += 500) {
          const rows = await request('?select=' + FIELDS + '&order=id.asc&limit=500&offset=' + offset);
          result.push(...rows);
          if (rows.length < 500) return result;
        }
      },
      async save(record, id) {
        const rows = await request((id ? '?id=eq.' + encodeURIComponent(id) + '&' : '?') + 'select=' + FIELDS, {method: id ? 'PATCH' : 'POST', headers: {Prefer: 'return=representation'}, body: JSON.stringify(record)});
        if (!Array.isArray(rows) || rows.length !== 1) throw new Error('저장 결과를 확인할 수 없습니다.');
        return rows[0];
      }
    };
  }
  const exampleRows = [
    ['국어','책 너머의 세상, 독서 토론회',[1,2], '2026-12-01','2026-12-09','2026-12-18','2026-12-18','15:30~17:00 · 도서관','점심시간에 도서관 담당 선생님께 직접 신청해 주세요.'],
    ['국어','나의 이야기를 쓰는 창작 교실',[1,2,3], '2026-12-10','2026-12-22','2026-12-28','2026-12-30','14:00~16:00 · 국어 교과실','국어 선생님께 이름과 학년을 알려 주세요.'],
    ['수학','수학으로 읽는 우리 학교',[1,2], '2026-12-07','2026-12-18','2026-12-23','2026-12-24','14:00~16:00 · 수학 교과실','담당 수학 선생님께 직접 신청해 주세요.'],
    ['수학','수학 퍼즐 & 보드게임 연구소',[1,2,3], '2026-12-15','2026-12-26','2026-12-29','2026-12-31','15:00~16:30 · 수학 교과실','수학 교과실에서 신청서를 작성해 주세요.'],
    ['영어','영어로 나누는 나의 관심사',[1], '2026-12-02','2026-12-11','2026-12-21','2026-12-21','15:30~17:00 · 영어 전용실','담당 영어 선생님께 쉬는 시간에 신청해 주세요.'],
    ['영어','글로벌 이슈 영어 토론',[2,3], '2026-12-14','2026-12-24','2026-12-29','2026-12-30','14:00~16:00 · 영어 전용실','영어 선생님께 관심 있는 토론 주제와 함께 신청해 주세요.'],
    ['과학','우리 동네 생태 탐구 프로젝트',[1,2], '2026-12-08','2026-12-20','2026-12-26','2026-12-28','10:00~12:00 · 과학실 집합','과학실 담당 선생님께 직접 신청해 주세요.'],
    ['과학','겨울밤 별자리 관측 캠프',[1,2,3], '2026-12-18','2026-12-28','2027-01-04','2027-01-05','18:00~20:00 · 운동장','과학 선생님께 보호자 동의서를 제출하며 신청해 주세요.'],
    ['사회','청소년 모의 의회',[2,3], '2026-12-04','2026-12-16','2026-12-22','2026-12-23','14:00~16:00 · 사회 교과실','사회 선생님께 참여 의사를 알려 주세요.'],
    ['사회','우리 지역 역사 산책',[1,2], '2026-12-16','2026-12-27','2026-12-31','2027-01-02','10:00~12:00 · 정문 집합','사회 교과실에서 담당 선생님께 신청해 주세요.'],
    ['정보','AI로 만드는 나만의 서비스',[1,2,3], '2026-12-09','2026-12-23','2026-12-28','2026-12-30','14:00~16:00 · 컴퓨터실','정보 선생님께 만들고 싶은 서비스를 한 문장으로 알려 주세요.'],
    ['정보','처음 만나는 웹 개발',[1,2], '2026-12-21','2027-01-02','2027-01-06','2027-01-08','14:00~16:00 · 컴퓨터실','컴퓨터실 담당 선생님께 직접 신청해 주세요.'],
    ['예체능','학교의 순간을 담는 사진전',[1,2,3], '2026-12-03','2026-12-14','2026-12-21','2026-12-25','점심시간 · 중앙 복도','미술 선생님께 작품과 이름을 제출해 주세요.'],
    ['예체능','함께 뛰는 겨울 스포츠 교실',[1,2], '2026-12-17','2026-12-29','2027-01-04','2027-01-06','13:00~15:00 · 체육관','체육 선생님께 직접 신청해 주세요.'],
    ['진로','선배와 함께하는 전공 탐색',[2,3], '2026-12-11','2026-12-21','2026-12-28','2026-12-28','15:00~17:00 · 진로 상담실','진로 선생님께 관심 있는 전공을 알려 주세요.'],
    ['진로','나를 알아가는 진로 워크숍',[1], '2026-12-22','2027-01-03','2027-01-07','2027-01-08','14:00~16:00 · 진로 상담실','진로 상담실에 방문해 신청서를 작성해 주세요.']
  ];
  const EXAMPLES = exampleRows.map((r, i) => ({id: '10000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'), ...buildRecord({title:r[1], subjects: i === 10 ? ['정보','과학'] : i === 2 ? ['수학','정보'] : [r[0]], grades:r[2], application_start:r[3], application_deadline:r[4]+'T17:00', activity_start:r[5], activity_end:r[6], activity_time:r[7], application_method:r[8], application_url:'', is_example:true})}));
  return {SUBJECTS,FIELDS,dayNumber,dayString,validDate,todayKorea,displayDate,dateRange,safeUrl,legacyActivity,intervalFor,filterPrograms,calendarLayout,buildRecord,validate,createClient,EXAMPLES};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RRD;

if (typeof document !== 'undefined') {
  const $ = selector => document.querySelector(selector);
  const {SUBJECTS,displayDate,dateRange,dayNumber,dayString,safeUrl} = RRD;
  const form = $('#program-form');
  const config = window.RRD_CONFIG || {};
  const connected = Boolean(config.supabaseUrl && config.supabaseKey);
  const client = connected ? RRD.createClient(config) : null;
  const today = RRD.todayKorea();
  const state = {programs:[],subjects:[],grades:[],view:'calendar',period:'application',year:Number(today.slice(0,4)),month:Number(today.slice(5,7))-1,ready:false,editing:null,saving:false,detail:null};
  let toastTimer;
  const icon = name => {const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+name);svg.append(use);return svg;};
  const el = (tag, className, text) => {const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
  const palette = item => SUBJECTS[(item.subjects||[])[0]] || SUBJECTS['진로'];
  function setPalette(node,item){const color=palette(item);node.style.setProperty('--tag-bg',color.bg);node.style.setProperty('--tag-ink',color.ink);node.style.setProperty('--bar-bg',color.bg);node.style.setProperty('--bar-ink',color.ink);}
  function gradeLabel(item){const grades=item.grades||[1,2,3];return grades.length===3?'전 학년':grades.map(g=>g+'학년').join(' · ');}
  function activityLabel(item){return item.activity_date || dateRange(item.activity_start,item.activity_end);}
  function applicationLabel(item){return displayDate(item.application_start)+' ~ '+displayDate(item.application_deadline);}
  function addTags(container,item){for(const subject of item.subjects||[]){const tag=el('span','tag',subject);setPalette(tag,{subjects:[subject]});container.append(tag);}if(item.is_example)container.append(el('span','tag example-tag','예시'));}
  function renderChips(container,values,name,selected,onChange){
    container.replaceChildren();
    for(const [value,label] of values){const wrapper=el('label','chip'),input=el('input');input.type='checkbox';input.name=name;input.value=String(value);input.checked=selected.includes(value);if(onChange)input.onchange=onChange;wrapper.append(input,el('span','',label));container.append(wrapper);}
  }
  const subjectOptions=Object.keys(SUBJECTS).map(s=>[s,s]);
  const gradeOptions=[1,2,3].map(g=>[g,g+'학년']);
  function setupFilter(kind){
    const container=$('#'+(kind==='grades'?'grade':'subject')+'-filters');
    const values=kind==='grades'?gradeOptions:subjectOptions;
    const change=()=>{state[kind]=Array.from(container.querySelectorAll('input:checked'),input=>kind==='grades'?Number(input.value):input.value);all.setAttribute('aria-pressed',String(!state[kind].length));renderOutputs();};
    renderChips(container,values,'filter_'+kind,state[kind],change);
    const all=el('button','all-chip','전체');all.type='button';all.setAttribute('aria-pressed',String(!state[kind].length));all.onclick=()=>{state[kind]=[];setupFilter(kind);renderOutputs();};container.prepend(all);
  }
  function resetFilters(){state.subjects=[];state.grades=[];setupFilter('grades');setupFilter('subjects');renderOutputs();}
  function emptyMessage(){const box=el('div','empty-state');box.append(el('p','','선택한 조건에 맞는 프로그램이 없어요.'));const reset=el('button','button secondary','선택 초기화');reset.onclick=resetFilters;reset.style.marginTop='16px';box.append(reset);return box;}
  function renderCards(items){
    const cards=$('#cards');cards.replaceChildren();
    for(const item of items){const fragment=$('#program-template').content.cloneNode(true),card=fragment.querySelector('article');setPalette(card,item);fragment.querySelector('.program-icon use').setAttribute('href','#'+palette(item).icon);addTags(fragment.querySelector('.tags'),item);const title=fragment.querySelector('.card-title');title.textContent=item.title;title.onclick=()=>showDetail(item,title);fragment.querySelector('.grade-line').textContent=gradeLabel(item);fragment.querySelector('.activity').textContent=activityLabel(item);fragment.querySelector('.period').textContent=applicationLabel(item);fragment.querySelector('.card-method').textContent=item.application_method||'신청 페이지에서 참여 방법을 확인해 주세요.';const edit=fragment.querySelector('.edit-button');edit.setAttribute('aria-label',item.title+' 수정');edit.onclick=()=>openEditor(item);const detail=fragment.querySelector('.detail-button');detail.onclick=()=>showDetail(item,detail);const apply=fragment.querySelector('.apply-link');if(item.application_url&&safeUrl(item.application_url)){apply.href=item.application_url;apply.setAttribute('aria-label',item.title+' 신청하기 (새 탭)');}else apply.hidden=true;cards.append(fragment);}
    if(!items.length)cards.append(emptyMessage());
  }
  function renderCalendar(items){
    const layout=RRD.calendarLayout(state.year,state.month,items,state.period),grid=$('#calendar-grid');grid.replaceChildren();
    $('#month-label').textContent=state.year+'년 '+(state.month+1)+'월';
    $('#application-period').setAttribute('aria-pressed',String(state.period==='application'));$('#activity-period').setAttribute('aria-pressed',String(state.period==='activity'));
    const period=state.period==='application'?'신청':'활동';
    $('#calendar-description').textContent=period+' 시작일부터 '+(state.period==='application'?'마감일까지':'종료일까지')+' 이어지는 막대예요.';
    const weekdays=el('div','calendar-weekdays');['일','월','화','수','목','금','토'].forEach(d=>weekdays.append(el('span','',d)));grid.append(weekdays);
    for(const week of layout.weeks){const row=el('div','calendar-week'),days=el('div','calendar-days');
      for(let i=0;i<7;i++){const number=week.start+i,date=dayString(number);const cell=el('div','calendar-day'+(number<layout.monthStart||number>layout.monthEnd?' outside':'')+(i===0?' sunday':i===6?' saturday':'')+(date===today?' today':''));const time=el('time','date-number',String(Number(date.slice(8))));time.dateTime=date;time.setAttribute('aria-label',displayDate(date)+(date===today?' 오늘':''));cell.append(time);days.append(cell);}
      const events=el('div','calendar-events');events.style.minHeight=Math.max(58,week.lanes*28)+'px';
      for(const segment of week.segments){const item=segment.item,bar=el('button','calendar-bar'+(segment.start<segment.from?' continues-left':'')+(segment.end>segment.to?' continues-right':''),item.title);setPalette(bar,item);bar.style.gridColumn=segment.column+' / span '+segment.span;bar.style.gridRow=String(segment.lane+1);const description=item.title+' · '+period+' 기간 '+dateRange(dayString(segment.start),dayString(segment.end));bar.title=description;bar.setAttribute('aria-label',description);bar.onclick=()=>showDetail(item,bar);events.append(bar);}
      row.append(days,events);grid.append(row);
    }
    $('#calendar-count').textContent='이번 달 '+layout.inMonth+'개 프로그램 · '+period+' 기간';
    $('#calendar-empty').hidden=layout.inMonth>0;
    $('#calendar-empty').textContent=!items.length?'선택한 조건에 맞는 프로그램이 없어요. 학년이나 과목 선택을 바꿔 보세요.':'이 달에 해당하는 '+period+' 기간이 없어요. 이전·다음 달이나 목록에서 확인해 보세요.';
    if(layout.missingDates) {$('#calendar-empty').hidden=false;$('#calendar-empty').textContent+=' 날짜가 없는 '+layout.missingDates+'개 프로그램은 목록에서 확인할 수 있어요.';}
  }
  function renderOutputs(){
    const items=RRD.filterPrograms(state.programs,state);$('#count').textContent=items.length;
    const grades=state.grades.length?state.grades.map(g=>g+'학년').join(', '):'전체 학년';const subjects=state.subjects.length?state.subjects.join(', '):'전체 과목';$('#filter-summary').textContent=grades+' · '+subjects;
    $('#calendar-view').setAttribute('aria-pressed',String(state.view==='calendar'));$('#list-view').setAttribute('aria-pressed',String(state.view==='list'));
    $('#calendar-panel').hidden=!state.ready||state.view!=='calendar';$('#cards').hidden=!state.ready||state.view!=='list';$('#example-note').hidden=!state.ready||!items.some(item=>item.is_example);
    if(state.ready){if(state.view==='calendar')renderCalendar(items);else renderCards(items);}
  }
  async function loadPrograms(){
    $('#loading').hidden=false;$('#load-error').hidden=true;$('#retry').disabled=true;state.ready=false;renderOutputs();
    try{state.programs=connected?await client.list():RRD.EXAMPLES;state.ready=true;}
    catch{$('#load-error').hidden=false;}
    finally{$('#loading').hidden=true;$('#retry').disabled=false;renderOutputs();}
  }
  function showDetail(item){
    state.detail=item;const dialog=$('#detail-dialog');setPalette(dialog,item);$('#detail-title').textContent=item.title;$('#detail-tags').replaceChildren();addTags($('#detail-tags'),item);$('#detail-activity').textContent=activityLabel(item);$('#detail-application').textContent=applicationLabel(item);$('#detail-grades').textContent=gradeLabel(item);$('#detail-method').textContent=item.application_method||'아래 신청 페이지에서 참여 방법을 확인해 주세요.';$('#detail-example').hidden=!item.is_example;const apply=$('#detail-apply');apply.hidden=!item.application_url||!safeUrl(item.application_url);if(!apply.hidden)apply.href=item.application_url;else apply.removeAttribute('href');dialog.showModal();
  }
  function showBrowse(){if(state.saving)return;$('#editor').hidden=true;$('#browse').hidden=false;renderOutputs();window.scrollTo(0,0);$('#page-title').setAttribute('tabindex','-1');$('#page-title').focus({preventScroll:true});}
  function openEditor(item){
    if(state.saving)return;
    state.editing=item?.id||null;form.reset();$('#form-error').hidden=true;$('#editor-title').textContent=item?'프로그램 수정':'프로그램 등록';
    for(const name of ['title','activity_time','application_start','application_url','application_method'])form.elements[name].value=item?.[name]||'';
    const period=item?RRD.legacyActivity(item):null;form.elements.activity_start.value=period?.start||'';form.elements.activity_end.value=period?.end||'';form.elements.application_deadline.value=item?.application_deadline?.slice(0,16)||'';
    if(item&&!item.activity_start&&!item.activity_time&&item.activity_date)form.elements.activity_time.value=item.activity_date.replace(/^\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}\s*/,'').slice(0,120);
    form.elements.is_example.checked=Boolean(item?.is_example);renderChips($('#form-subjects'),subjectOptions,'subjects',item?.subjects||[]);renderChips($('#form-grades'),gradeOptions,'grades',item?.grades||[1,2,3]);updateMinimum();$('#browse').hidden=true;$('#editor').hidden=false;window.scrollTo(0,0);form.elements.title.focus({preventScroll:true});
  }
  function updateMinimum(){const start=form.elements.activity_start.value;form.elements.activity_end.min=start;if(start&&!form.elements.activity_end.value)form.elements.activity_end.value=start;const application=form.elements.application_start.value;form.elements.application_deadline.min=application?application+'T00:00':'';}
  function setSaving(value){state.saving=value;for(const control of form.elements)control.disabled=value;$('#back').disabled=value;$('#home').disabled=value;$('#sidebar-add').disabled=value;$('#save').textContent=value?'저장 중…':'저장하기';form.setAttribute('aria-busy',String(value));}
  function notify(message){clearTimeout(toastTimer);$('#toast span').textContent=message;$('#toast').hidden=false;toastTimer=setTimeout(()=>{$('#toast').hidden=true;},4500);}
  form.onsubmit=async event=>{
    event.preventDefault();if(state.saving)return;const data=Object.fromEntries(new FormData(form));data.subjects=Array.from($('#form-subjects').querySelectorAll('input:checked'),x=>x.value);data.grades=Array.from($('#form-grades').querySelectorAll('input:checked'),x=>Number(x.value));data.is_example=form.elements.is_example.checked;const record=RRD.buildRecord(data);const message=RRD.validate(record)||(!connected?'현재는 미리보기예요. 데이터베이스 연결 후 저장할 수 있어요.':'');$('#form-error').hidden=true;if(message){$('#form-error').textContent=message;$('#form-error').hidden=false;$('#form-error').scrollIntoView({block:'nearest'});return;}setSaving(true);
    try{const saved=await client.save(record,state.editing),updated=Boolean(state.editing);state.programs=updated?state.programs.map(item=>item.id===saved.id?saved:item):[...state.programs,saved];setSaving(false);showBrowse();notify(updated?'프로그램 정보를 수정했어요.':'새 프로그램을 등록했어요.');}
    catch(error){$('#form-error').textContent=error.name==='TimeoutError'?'연결 시간이 초과됐어요. 목록에서 저장 여부를 확인한 뒤 다시 시도해 주세요.':'저장하지 못했어요. 입력 내용은 유지됩니다. 연결을 확인한 뒤 다시 시도해 주세요.';$('#form-error').hidden=false;}
    finally{setSaving(false);}
  };
  $('#add').onclick=$('#sidebar-add').onclick=()=>openEditor();$('#back').onclick=$('#cancel').onclick=$('#home').onclick=showBrowse;$('#retry').onclick=loadPrograms;$('#reset-filters').onclick=resetFilters;
  $('#calendar-view').onclick=()=>{state.view='calendar';renderOutputs();};$('#list-view').onclick=()=>{state.view='list';renderOutputs();};
  function shiftMonth(delta){const date=new Date(Date.UTC(state.year,state.month+delta,1));state.year=date.getUTCFullYear();state.month=date.getUTCMonth();renderOutputs();}
  $('#prev-month').onclick=()=>shiftMonth(-1);$('#next-month').onclick=()=>shiftMonth(1);$('#today').onclick=()=>{state.year=Number(today.slice(0,4));state.month=Number(today.slice(5,7))-1;renderOutputs();};
  $('#application-period').onclick=()=>{state.period='application';renderOutputs();};$('#activity-period').onclick=()=>{state.period='activity';renderOutputs();};
  $('#close-detail').onclick=()=>$('#detail-dialog').close();$('#detail-edit').onclick=()=>{const item=state.detail;$('#detail-dialog').close();openEditor(item);};
  form.elements.activity_start.oninput=form.elements.application_start.oninput=updateMinimum;
  setupFilter('grades');setupFilter('subjects');
  if(!connected){$('#connection-notice').hidden=false;$('#connection-notice').textContent='미리보기 화면입니다. 연결 설정 후 실제 프로그램을 함께 등록할 수 있어요.';}
  loadPrograms();
}
