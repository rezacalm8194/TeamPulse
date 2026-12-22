const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const html = vm.runInNewContext(`(${source.match(/function shiftFacesHtml\(compare\) \{[\s\S]*?\n\}/)[0]})`);

test('shift review puts the profile photo beside the start selfie', () => {
  assert.match(html(true), /repeat\(2,[\s\S]*id="shift-portrait"[\s\S]*id="shift-selfie"/);
  assert.doesNotMatch(html(false), /shift-portrait/);
  assert.match(html(false), /id="shift-selfie"/);
});

test('only the manager asks for profile photos and a failure does not block the review', () => {
  const detail = source.slice(source.indexOf('  async function detail(id'), source.indexOf('  async function camera() {'));
  assert.match(detail, /guest \? null : shiftRequest\('overview'\)/);
  assert.match(detail, /\.catch\(\(\)=>null\)/);
});
