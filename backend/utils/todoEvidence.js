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

// ── امضای پایان کار مشتری ──
const SIGNATURE_MODES = ['none', 'optional', 'required'];
const SIGNATURE_URL = /^data:image\/(png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAX_SIGNATURE_LENGTH = 100 * 1024;

// The picture is shown to the manager as is, so it must really be a small PNG or WebP.
function sanitizeCustomerSignature(value, { now = new Date() } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const url = value.data_url;
  if (typeof url !== 'string' || url.length > MAX_SIGNATURE_LENGTH) return null;
  const match = SIGNATURE_URL.exec(url);
  if (!match) return null;
  const head = Buffer.from(match[2].slice(0, 32), 'base64');
  const real = match[1] === 'png'
    ? head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    : head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP';
  if (!real) return null;
  const name = typeof value.signer_name === 'string' ? value.signer_name : '';
  const at = typeof value.signed_at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value.signed_at) ? Date.parse(value.signed_at) : NaN;
  const strokes = Math.floor(Number(value.stroke_count));
  return {
    data_url: url,
    signer_name: text(name.replace(/[\u0000-\u001f\u007f<>]+/g, ' ').replace(/\s+/g, ' '), 120),
    // A broken clock must not cost the customer's signature.
    signed_at: new Date(Number.isFinite(at) ? at : now.getTime()).toISOString(),
    stroke_count: Number.isFinite(strokes) ? Math.min(Math.max(strokes, 0), 10000) : 0,
  };
}

// What a teammate's save may do to the stored signature. A signature already taken stays,
// unless the task was sent back for a fix or the teammate manages other people's tasks.
function signatureChange(incoming, old, { manager = false } = {}) {
  if (!incoming || !Object.prototype.hasOwnProperty.call(incoming, 'customer_signature')) return {};
  const kept = sanitizeCustomerSignature(old?.customer_signature);
  if (manager && incoming.customer_signature == null) return { customer_signature: null };
  const next = sanitizeCustomerSignature(incoming.customer_signature);
  const mayReplace = manager || !kept || (!old.done && !!old.returned_at);
  if (next && mayReplace) return { customer_signature: next };
  return { customer_signature: old?.customer_signature ?? null };
}

const signatureMode = (value, fallback) => (SIGNATURE_MODES.includes(value) ? value : (SIGNATURE_MODES.includes(fallback) ? fallback : 'none'));

module.exports = { cleanFiles, completionEvidence, sanitizeCustomerSignature, signatureChange, signatureMode };
