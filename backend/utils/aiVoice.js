'use strict';

// تبدیل صدا به متن. صدا فقط برای همان درخواست در حافظه می‌ماند و ذخیره نمی‌شود.

const { AiError } = require('./aiProviders');

const MAX_CHARS = 900000; // زیر سقف یک مگابایتی وب‌سرور
const EXTENSIONS = { webm: 'webm', ogg: 'ogg', mp4: 'm4a', 'x-m4a': 'm4a', aac: 'aac', mpeg: 'mp3', wav: 'wav', 'x-wav': 'wav' };

function readAudio(value) {
  if (typeof value !== 'string' || !value) throw new AiError('audio_required', 400);
  if (value.length > MAX_CHARS) throw new AiError('audio_too_large', 400);
  const match = /^data:audio\/([a-z0-9-]+)(?:;[^,;]+)*;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  const extension = match && EXTENSIONS[match[1]];
  if (!extension) throw new AiError('invalid_audio', 400);
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length < 1000) throw new AiError('audio_required', 400);
  return { buffer, type: 'audio/' + match[1], name: 'voice.' + extension };
}

function readPrompt(value) {
  if (typeof value !== 'string') return '';
  // حذف شماره‌های طولانی (موبایل/کارت/کد ملی) و ایمیل برای حفظ حریم خصوصی
  const clean = value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\b(?:\+?98|0)?9\d{9}\b/g, '')
    .replace(/\b\d{10,19}\b/g, '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 450);
  return clean;
}

const NOISE_TAG_RE = /(?:\[[^\]\n]{1,60}\]|\([^)\n]{1,60}\)|♪[^♪\n]{0,60}♪|♫[^♫\n]{0,60}♫)/g;
const NOISE_WORD_RE = /(?:صدا(?:ی)?|موسیقی|آهنگ|خنده|سکوت|نفس|سرفه|مکث|نویز|تشویق|کف\s*زدن|زنگ|خش[\u200c\s]*خش|ناله|آه|عطسه|تلفن|در\s*زدن|پچ[\u200c\s]*پچ|زمزمه|نامفهوم|غیرقابل\s*تشخیص|music|noise|applause|laughter|silence|cough|sigh|inaudible|blank_audio|sound|clicking|typing|breathing|background)/i;

function cleanTranscript(value) {
  const s = String(value ?? '');
  if (!s) return '';
  return s
    .replace(NOISE_TAG_RE, (m) => (NOISE_WORD_RE.test(m) || m.startsWith('♪') || m.startsWith('♫') ? ' ' : m))
    .replace(/\s+/g, ' ')
    .trim();
}

// دکمه میکروفون برنامه
async function transcribe(ai, user, body) {
  const audio = readAudio(body?.audio);
  const prompt = readPrompt(body?.prompt);
  const { text } = await ai.run(user, { kind: 'voice', feature: 'voice', audio, ...(prompt ? { prompt } : {}) });
  return { text: cleanTranscript(text).slice(0, 8000) };
}

// سنجش یک مدل مشخص (فقط مدیر سایت)
async function voiceTest(ai, user, body) {
  const audio = readAudio(body?.audio);
  const { text, ms } = await ai.runWith(user, { provider: body.provider, model: body.model, kind: 'voice', feature: 'admin_voice_test', audio });
  return { text: cleanTranscript(text).slice(0, 2000), ms };
}

module.exports = { readAudio, readPrompt, cleanTranscript, transcribe, voiceTest };
