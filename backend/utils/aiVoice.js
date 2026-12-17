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

// دکمه میکروفون برنامه
async function transcribe(ai, user, body) {
  const audio = readAudio(body?.audio);
  const { text } = await ai.run(user, { kind: 'voice', feature: 'voice', audio });
  return { text: text.slice(0, 8000) };
}

// سنجش یک مدل مشخص (فقط مدیر سایت)
async function voiceTest(ai, user, body) {
  const audio = readAudio(body?.audio);
  const { text, ms } = await ai.runWith(user, { provider: body.provider, model: body.model, kind: 'voice', feature: 'admin_voice_test', audio });
  return { text: text.slice(0, 2000), ms };
}

module.exports = { readAudio, transcribe, voiceTest };
