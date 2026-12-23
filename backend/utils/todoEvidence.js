'use strict';

// What a staff member hands in with a finished task: checklist answers, files and the money collected.
// Everything here comes from the teammate's device, so each value is rebuilt from known fields only.

const text = (value, limit) => String(value ?? '').trim().slice(0, limit);
const FILE_ID = /^todo-att-[a-z0-9]{20,40}$/;
const THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,8000}$/;
const MAX_FILES = 10;

function cleanFiles(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.filter(file => file && FILE_ID.test(String(file.id || '')) && !seen.has(file.id) && seen.add(file.id))
    .slice(-MAX_FILES)
    .map(file => ({
      id: String(file.id),
      name: text(file.name, 120) || 'file',
      type: text(file.type, 80),
      size: Math.max(0, Number(file.size) || 0),
      at: text(file.at, 40),
      ...(THUMB.test(String(file.thumb || '')) ? { thumb: file.thumb } : {}),
    }));
}

function completionEvidence(incoming, old, { canRecordMoney = false } = {}) {
  const out = {};
  const has = key => incoming && Object.prototype.hasOwnProperty.call(incoming, key);
  if (has('completion_answers') && Array.isArray(incoming.completion_answers)) {
    out.completion_answers = incoming.completion_answers.slice(0, 50).map(answer => ({
      id: text(answer?.id, 80), text: text(answer?.text, 300), required: !!answer?.required, checked: !!answer?.checked,
    }));
    out.completion_answered_at = text(incoming.completion_answered_at, 40) || null;
    out.completion_answered_by = text(incoming.completion_answered_by, 120);
  }
  if (has('report_attachments')) out.report_attachments = cleanFiles(incoming.report_attachments);
  if (has('report_attachment_name')) {
    out.report_attachment_name = text(incoming.report_attachment_name, 200);
    out.report_attachment_at = text(incoming.report_attachment_at, 40) || null;
  }
  const money = incoming?.completion_settlement;
  // A settlement the manager already recorded never changes from a teammate's device.
  if (money && old?.completion_settlement?.payment_id == null && Number(money.amount) > 0) {
    out.completion_settlement = {
      amount: Number(money.amount),
      method: text(money.method, 60),
      account_id: money.account_id == null ? null : text(money.account_id, 80) || null,
      status: canRecordMoney ? text(money.status, 20) || 'pending' : 'pending',
      recorded_at: text(money.recorded_at, 40) || null,
      recorded_by: text(money.recorded_by, 120),
      payment_id: canRecordMoney ? money.payment_id ?? null : null,
      ...(canRecordMoney && money.approved_at ? { approved_at: text(money.approved_at, 40) } : {}),
    };
  }
  return out;
}

module.exports = { cleanFiles, completionEvidence };
