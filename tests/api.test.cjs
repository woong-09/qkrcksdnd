const {test} = require('node:test');
const assert = require('node:assert/strict');
const {SUBJECTS,EXAMPLES,buildRecord,validate,filterPrograms,calendarLayout,dayNumber,dayString,validDate,createClient} = require('../script.js');
const fixture = () => {const {id,...record}=EXAMPLES[0];return structuredClone(record);};
const response = data => ({ok:true,status:200,json:async()=>structuredClone(data)});

test('optional link accepts teacher instructions; neither method nor link is rejected',()=>{
 const record=fixture();assert.equal(record.application_url,null);assert.equal(validate(record),'');
 assert.match(validate({...record,application_method:''}),/신청 방법/);
 assert.equal(validate({...record,application_url:'https://school.example/apply',application_method:''}),'');
 assert.match(validate({...record,application_url:'javascript:alert(1)'}),/신청 링크/);
 assert.match(validate({...record,application_url:'https://user:password@example.com'}),/신청 링크/);
 assert.equal(buildRecord({...record,application_url:'   '}).application_url,null);
});
test('multiple subjects use OR and combine with grades using AND',()=>{
 const items=[{id:'1',subjects:['수학','정보'],grades:[1]},{id:'2',subjects:['영어'],grades:[2,3]},{id:'3',subjects:['과학'],grades:[2]},{id:'4',subjects:['수학'],grades:[3]}];
 assert.deepEqual(filterPrograms(items,{subjects:['수학','영어'],grades:[1,2]}).map(x=>x.id),['1','2']);
 assert.equal(filterPrograms(items,{subjects:[],grades:[]}).length,4);
 assert.deepEqual(filterPrograms(items,{subjects:['정보'],grades:[1,3]}).map(x=>x.id),['1']);
 assert.equal(filterPrograms(items,{subjects:['과학'],grades:[1]}).length,0);
});
test('calendar uses inclusive dates and keeps the same lane across week and month boundaries',()=>{
 const items=[{id:'a',application_start:'2026-12-25',application_deadline:'2027-01-05T17:00'},{id:'b',application_start:'2026-12-26',application_deadline:'2026-12-28T17:00'}];
 const dec=calendarLayout(2026,11,items),jan=calendarLayout(2027,0,items);
 const segments=dec.weeks.flatMap(w=>w.segments).filter(s=>s.item.id==='a');
 assert.ok(segments.length>=2);assert.equal(new Set(segments.map(s=>s.lane)).size,1);
 for(let i=1;i<segments.length;i++)assert.equal(segments[i].from,segments[i-1].to+1);
 assert.equal(jan.inMonth,1);assert.equal(dayString(segments[0].from),'2026-12-25');
 const tail=jan.weeks.flatMap(w=>w.segments).filter(s=>s.item.id==='a').at(-1);assert.equal(dayString(tail.to),'2027-01-05');
 for(const week of dec.weeks)for(const a of week.segments)for(const b of week.segments)if(a!==b&&a.lane===b.lane)assert.ok(a.to<b.from||b.to<a.from);
});
test('same-day and midnight deadlines stay on the intended local calendar day',()=>{
 const item={id:'a',application_start:'2026-12-15',application_deadline:'2026-12-15T00:00'};
 const segments=calendarLayout(2026,11,[item]).weeks.flatMap(w=>w.segments);assert.equal(segments.length,1);assert.equal(segments[0].span,1);assert.equal(dayString(segments[0].from),'2026-12-15');
 assert.equal(validDate('2028-02-29'),true);assert.equal(validDate('2026-02-29'),false);assert.equal(validDate('2026-13-10'),false);
});
test('activity calendar is independent from the application period',()=>{
 const item={id:'a',application_start:'2026-12-10',application_deadline:'2026-12-15T17:00',activity_start:'2027-01-03',activity_end:'2027-01-07'};
 assert.equal(calendarLayout(2026,11,[item],'application').inMonth,1);assert.equal(calendarLayout(2026,11,[item],'activity').inMonth,0);
 assert.equal(calendarLayout(2027,0,[item],'activity').inMonth,1);
 assert.equal(calendarLayout(2027,0,[{id:'x',activity_date:'날짜 미정'}],'activity').missingDates,1);
});
test('form validation catches reversed periods, invalid grade/subject, impossible dates',()=>{
 const record=fixture();
 for(const patch of [{subjects:[]},{grades:[]},{grades:[4]},{subjects:['없는과목']},{activity_end:'2026-01-01'},{activity_start:'2026-02-30'},{application_deadline:'2026-12-09T24:00'},{application_deadline:'2026-11-01T17:00'},{title:''}])assert.notEqual(validate({...record,...patch}),'');
});
test('all 16 labelled examples are valid and provide at least 2 programs for each subject',()=>{
 assert.equal(EXAMPLES.length,16);assert.equal(new Set(EXAMPLES.map(x=>x.id)).size,16);
 for(const example of EXAMPLES){assert.equal(validate(example),'',example.title);assert.equal(example.is_example,true);assert.ok(example.application_method);}
 for(const subject of Object.keys(SUBJECTS))assert.ok(EXAMPLES.filter(e=>e.subjects.includes(subject)).length>=2,subject);
});
test('public API creates and updates optional-link records; another client reads persisted filters and dates',async()=>{
 let database=[];const calls=[];
 const fetch=async(url,options)=>{calls.push({url,...options});if(options.method==='POST'){const row={id:'record-1',...JSON.parse(options.body)};database.push(row);return response([row]);}if(options.method==='PATCH'){assert.match(url,/id=eq.record-1/);database[0]={...database[0],...JSON.parse(options.body)};return response(database);}return response(database);};
 const config={supabaseUrl:'https://project.supabase.co',supabaseKey:'sb_publishable_test'};
 const first=createClient(config,fetch);const record=fixture();record.subjects=['국어','영어'];record.grades=[1,3];
 await first.save(record);const second=createClient(config,fetch);assert.deepEqual((await second.list())[0].subjects,['국어','영어']);
 await second.save({...record,title:'수정 확인'},'record-1');const third=createClient(config,fetch);const rows=await third.list();assert.equal(rows[0].title,'수정 확인');assert.equal(rows[0].application_url,null);assert.deepEqual(rows[0].grades,[1,3]);
 assert.equal(calls[0].headers.apikey,'sb_publishable_test');assert.equal(calls[0].headers.Authorization,undefined);
});
test('API failures and zero-row updates never report success',async()=>{
 const config={supabaseUrl:'https://project.supabase.co',supabaseKey:'sb_publishable_test'};
 await assert.rejects(createClient(config,async()=>({ok:false,status:403})).save(fixture(),'unknown'));
 await assert.rejects(createClient(config,async()=>response([])).save(fixture(),'unknown'));
});
test('calendar never mutates source program data when allocating overlapping lanes',()=>{
 const items=structuredClone(EXAMPLES),before=JSON.stringify(items);calendarLayout(2026,11,items);assert.equal(JSON.stringify(items),before);
 const filtered=filterPrograms(items,{subjects:['수학','과학'],grades:[1,2]});const layout=calendarLayout(2026,11,filtered);assert.equal(layout.inMonth,filtered.length);assert.ok(layout.weeks.flatMap(w=>w.segments).every(s=>filtered.some(i=>i.id===s.item.id)));
});
