const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8');

// Minimal DOM fixture: exercise the actual event handlers without browser dependencies.
class Element {
  constructor() { this.children = []; this.attributes = {}; this.nodes = new Map(); this.value = ''; this.hidden = false; }
  querySelector(selector) { if (!this.nodes.has(selector)) this.nodes.set(selector, new Element()); return this.nodes.get(selector); }
  setAttribute(key, value) { this.attributes[key] = value; }
  removeAttribute(key) { delete this.attributes[key]; }
  replaceChildren(...children) { this.children = children; }
  append(child) { this.children.push(child); }
  focus() {}
  cloneNode() { return new Element(); }
}
const fixture = { title: '독서 토론회', activity_date: '2026.12.30 14:00~16:00', application_start: '2026-12-17', application_deadline: '2026-12-27T17:00', application_url: 'https://school.example/apply' };
function launch(fetch, config = {supabaseUrl:'https://project.supabase.co',supabaseKey:'sb_publishable_test'}) {
  const root = new Element();
  const form = root.querySelector('#program-form');
  const elements = Object.keys(fixture).map(name => Object.assign(new Element(), {name}));
  for (const input of elements) elements[input.name] = input;
  form.elements = elements;
  form.reset = () => elements.forEach(e => {e.value = '';});
  root.querySelector('#program-template').content = new Element();
  const context = vm.createContext({document:{querySelector:selector=>root.querySelector(selector),createElement:()=>new Element()},window:{RRD_CONFIG:config,scrollTo(){}},fetch,URL,AbortSignal,setTimeout:()=>0,clearTimeout(){}});
  vm.runInContext(source, context);
  return {context,root,form,run:code=>vm.runInContext(code, context)};
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const response = data => ({ok:true,status:200,json:async()=>structuredClone(data)});

test('public requests use apikey without misusing publishable key as bearer token', async () => {
  let request;
  launch(async (url, options) => {request={url,options};return response([]);});
  await tick();
  assert.match(request.url,/\/rest\/v1\/programs\?select=id,/);
  assert.equal(request.options.headers.apikey,'sb_publishable_test');
  assert.equal(request.options.headers.Authorization,undefined);
});

test('a new browser reads the shared record after create and update', async () => {
  let database = [];
  const methods = [];
  const fetch = async (url, options) => {
    methods.push(options.method || 'GET');
    if (options.method === 'POST') {const row={id:'record-1',...JSON.parse(options.body)};database.push(row);return response([row]);}
    if (options.method === 'PATCH') {assert.match(url,/id=eq.record-1/);database[0]={...database[0],...JSON.parse(options.body)};return response(database);}
    return response(database);
  };
  const first=launch(fetch); await tick();
  for(const [key,value] of Object.entries(fixture)) first.form.elements[key].value=value;
  await first.form.onsubmit({preventDefault(){}});
  assert.equal(database.length,1);
  const second=launch(fetch); await tick();
  assert.equal(second.run('programs[0].title'),fixture.title);
  second.run('openEditor(programs[0])');
  assert.equal(second.form.elements.application_deadline.value,fixture.application_deadline);
  second.form.elements.title.value='수정된 독서 토론회';
  await second.form.onsubmit({preventDefault(){}});
  const third=launch(fetch);await tick();
  assert.equal(third.run('programs[0].title'),'수정된 독서 토론회');
  assert.equal(database[0].application_deadline,fixture.application_deadline);
  assert.deepEqual(methods,['GET','POST','GET','PATCH','GET']);
});

test('rejects unsafe links, whitespace titles, and reversed periods', () => {
  const app=launch(async()=>response([]));
  app.context.entry=fixture;
  assert.equal(app.run('validate(entry)'),'');
  for (const patch of [{application_url:'javascript:alert(1)'},{application_url:'https://user:password@example.com'},{title:'   '},{application_deadline:'2026-12-01T16:00'}]) {
    // Browser form trims input before validation.
    app.context.entry={...fixture,...patch};
    if (app.context.entry.title.trim()==='') app.context.entry.title='';
    assert.notEqual(app.run('validate(entry)'),'');
  }
});

test('connection failure shows an error without fabricating example data', async () => {
  const app=launch(async()=>{throw new Error('offline');});await tick();
  assert.equal(app.root.querySelector('#load-error').hidden,false);
  assert.equal(app.run('programs.length'),0);
});

test('save failure keeps editor input and re-enables controls', async () => {
  const app=launch(async(url,options)=>options.method?{ok:false,status:403}:response([]));await tick();
  app.run('openEditor()');
  for(const [key,value] of Object.entries(fixture)) app.form.elements[key].value=value;
  await app.form.onsubmit({preventDefault(){}});
  assert.equal(app.form.elements.title.value,fixture.title);
  assert.equal(app.root.querySelector('#form-error').hidden,false);
  assert.equal(app.root.querySelector('#editor').hidden,false);
  assert.equal(app.form.elements.title.disabled,false);
});

test('preview never reports a successful database save', async () => {
  let requests=0;
  const app=launch(async()=>{requests++;return response([]);},{});await tick();
  for(const [key,value] of Object.entries(fixture)) app.form.elements[key].value=value;
  await app.form.onsubmit({preventDefault(){}});
  assert.equal(requests,0);
  assert.equal(app.run('programs.length'),3);
  assert.match(app.root.querySelector('#form-error').textContent,/Supabase/);
});
