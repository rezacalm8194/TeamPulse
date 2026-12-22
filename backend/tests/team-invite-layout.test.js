const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const app = fs.readFileSync(path.resolve(__dirname, '../../app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => app.match(new RegExp(`(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`))[0];

test('only active personnel without a membership are offered an invite', () => {
  const sb = {
    staffIsPersonnel: s => s.person_type !== 'member',
    _db: {
      staff: [{ id: 1, email: 'A@x.ir' }, { id: 2 }, { id: 3 }, { id: 4, is_active: false }, { id: 5, person_type: 'member' }],
      team_members: [{ email: 'a@X.ir' }, { email: 'b@x.ir', staff_id: '2' }, { email: 'c@x.ir', staff_id: '3', status: 'حذف‌شده' }],
    },
  };
  vm.createContext(sb);
  vm.runInContext(['_teamStaffInviteEmail', '_teamMemberForStaff', '_teamUninvitedStaff'].map(fn).join('\n'), sb);
  assert.deepEqual(Array.from(sb._teamUninvitedStaff(), s => s.id), [3]);
});

test('re-inviting an existing member asks before any access is written', () => {
  const body = fn('_createTeamInvite');
  const ask = body.indexOf('if (existing && !await tpConfirm(');
  assert.ok(ask > 0 && ask < body.indexOf('member.permissions = permissions'));
});

test('members come first and the invite form stays closed until asked', () => {
  const html = fn('_teamSettingsHtml');
  assert.ok(html.indexOf('اعضای دعوت‌شده') < html.indexOf('id="team-invite-form"'));
  assert.doesNotMatch(html, /id="team-invite-form"[^>]*\sopen/);
});

test('switching to a person without an email clears the previous address, not a typed one', () => {
  const email = { value: '', dataset: {} };
  const sb = {
    staffIsPersonnel: () => true, showToast() {},
    _db: { staff: [{ id: 1, email: 'a@x.ir' }, { id: 2 }] },
    document: { getElementById: id => id === 'team-email' ? email : null },
  };
  vm.createContext(sb);
  vm.runInContext(fn('_teamStaffInviteEmail') + '\n' + fn('_teamOnStaffPicked'), sb);
  sb._teamOnStaffPicked('1');
  assert.equal(email.value, 'a@x.ir');
  sb._teamOnStaffPicked('2');
  assert.equal(email.value, '');
  email.value = 'typed@x.ir';
  sb._teamOnStaffPicked('2');
  assert.equal(email.value, 'typed@x.ir');
});
