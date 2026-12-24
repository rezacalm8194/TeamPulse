'use strict';

// متن به صدا با /audio/speech. مدل‌ها شکل گوینده و قالب صدا را یکسان نمی‌پذیرند؛
// شکل‌ها به ترتیب امتحان می‌شوند و شکل درست هر مدل تا روشن بودن سرور به یاد می‌ماند. درخواست ردشده هزینه ندارد.

const PCM_RATE = 24000;
const MAX_BYTES = 12 * 1024 * 1024;
const remembered = new Map();

function pcmToWav(pcm, rate = PCM_RATE) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

// قالب از خود بایت‌ها تشخیص داده می‌شود، چون برچسب سرویس همیشه با محتوا یکی نیست.
function readSpeech({ bytes, type }, format) {
  if (!bytes || bytes.length < 200 || bytes.length > MAX_BYTES) return null;
  const head = bytes.toString('latin1', 0, 4);
  if (head === 'RIFF') return { type: 'audio/wav', bytes };
  if (head.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) return { type: 'audio/mpeg', bytes };
  if (head === 'OggS') return { type: 'audio/ogg', bytes };
  if (/json|text|html/i.test(type) || /^\s*[{<]/.test(head)) return null;
  if (format !== 'pcm' && !/pcm|l16/i.test(type)) return null;
  const rate = Number(/rate=(\d{4,6})/.exec(type)?.[1]) || PCM_RATE;
  return { type: 'audio/wav', bytes: pcmToWav(bytes.subarray(0, bytes.length - (bytes.length % 2)), rate) };
}

function shapes(model, voice, AiError) {
  if (/gemini/i.test(model)) {
    const name = voice || 'Kore';
    const persian = { name, languageCode: 'fa-IR' };
    // mp3 روی اینترنت گوشی خیلی سبک‌تر از wav است.
    return [[persian, 'mp3'], [persian, 'wav'], [persian, 'pcm'], [name, 'wav'], [name, 'pcm']];
  }
  const name = voice || (/^(?:tts-|gpt-)/i.test(model) ? 'alloy' : '');
  if (!name) throw new AiError('voice_required', 400);
  return [[name, 'mp3'], [name, 'wav']];
}

async function requestSpeech({ model, voice, text }, send) {
  const { AiError } = require('./aiProviders');
  const all = shapes(model, voice, AiError);
  const known = remembered.get(model) || 0;
  const order = [known, ...all.keys()].filter((index, at, list) => index < all.length && list.indexOf(index) === at);
  let failure;
  for (const index of order) {
    const [voiceField, format] = all[index];
    let reply;
    try {
      reply = await send({ model, input: text, voice: voiceField, response_format: format });
    } catch (error) {
      if (![400, 422].includes(error.httpStatus)) throw error;
      failure = failure || error;
      continue;
    }
    // پاسخ گرفته‌شده هزینه دارد؛ اگر خوانا نبود شکل دیگری دوباره خریده نمی‌شود.
    const audio = readSpeech(reply, format);
    if (audio) remembered.set(model, index);
    return audio;
  }
  throw failure;
}

module.exports = { pcmToWav, readSpeech, requestSpeech };
