const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app.js');
const cut = name => { const at = app.indexOf('function ' + name + '('); assert.ok(at >= 0, name); return app.slice(at, app.indexOf('\n}', at) + 2); };

test('the business title uses the person name, not the first part of the email', () => {
  const title = (user, meta, guest = false) => new Function('_sbUser', '_teamAccessSession',
    ['_emailTitle', '_defaultBusinessTitle', '_metaWithRealTitle'].map(cut).join('\n') + '\nreturn _metaWithRealTitle;')(user, () => guest)(meta).appTitle;
  const sara = { email: 'sara12@example.test', name: 'سارا کریمی' };
  assert.equal(title(sara, { appTitle: 'sara12' }), 'سارا کریمی');
  assert.equal(title(sara, { appTitle: 'کلینیک من' }), 'کلینیک من');
  assert.equal(title({ ...sara, name: '' }, { appTitle: 'sara12' }), 'sara12');
  assert.equal(title(sara, { appTitle: 'sara12' }, true), 'sara12', 'an employer title is never touched');
  assert.equal(title(null, { appTitle: 'TeamPulse' }), 'TeamPulse');
});

test('reminders stay out of the way of an open form and never stack', () => {
  const css = read('app.css');
  for (const rule of ['body.modal-open #tp-phone-nudge', 'body.modal-open #laptop-push-banner',
    '#laptop-push-banner ~ #tp-phone-nudge', '#tp-phone-nudge ~ #laptop-push-banner']) assert.ok(css.includes(rule), rule);
});
