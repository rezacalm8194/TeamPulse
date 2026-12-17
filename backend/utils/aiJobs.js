'use strict';

// کارهای طولانی هوش مصنوعی در پس‌زمینه: مرورگر ۳۰ ثانیه و وب‌سرور حدود ۶۰ ثانیه صبر می‌کنند،
// ولی خواندن یک فاکتور بلند ممکن است بیشتر طول بکشد. نتیجه فقط در حافظه و چند دقیقه می‌ماند.

const { randomUUID } = require('node:crypto');
const { AiError } = require('./aiProviders');

const KEEP_MS = 10 * 60 * 1000;
const MAX_RUNNING_PER_USER = 3;

function createAiJobs({ now = () => Date.now() } = {}) {
  const jobs = new Map();

  function start(userId, work) {
    for (const [id, job] of jobs) if (job.done && now() - job.at > KEEP_MS) jobs.delete(id);
    if ([...jobs.values()].filter(job => !job.done && job.userId === userId).length >= MAX_RUNNING_PER_USER) throw new AiError('too_many_jobs', 429);
    const id = randomUUID();
    const job = { userId, at: now(), done: false, result: null, error: null };
    jobs.set(id, job);
    Promise.resolve().then(work)
      .then(result => { job.result = result; }, error => { job.error = error; })
      .finally(() => { job.done = true; job.at = now(); });
    return { job: id };
  }

  function read(userId, id) {
    const job = jobs.get(String(id));
    // کار دیگران با کارِ نبوده فرقی نشان داده نمی‌شود.
    if (!job || job.userId !== userId) throw new AiError('job_not_found', 404);
    if (!job.done) return { running: true };
    if (job.error) throw job.error;
    return { running: false, ...job.result };
  }

  return { start, read };
}

module.exports = { createAiJobs };
