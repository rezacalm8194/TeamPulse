const router = require('express').Router();
const db = require('../config/database');
const auth = require('../middleware/auth');
const { logger } = require('../utils/logger');
const { AiError, createAiService } = require('../utils/aiProviders');
const { goalPlan } = require('../utils/aiGoalPlan');
const { FEATURE: GUIDE_FEATURE, SPEECH_FEATURE, guideChat, guideSpeech } = require('../utils/aiGuide');
const { todoSplit, visitNote } = require('../utils/aiVisitNote');
const { noteTidy } = require('../utils/aiNoteTidy');
const { customerMessage } = require('../utils/aiMessage');
const { transcribe, voiceTest } = require('../utils/aiVoice');
const { createAiJobs } = require('../utils/aiJobs');
const { invoicePhoto, invoicePhotoTest } = require('../utils/aiInvoicePhoto');

const { invoiceVoice } = require('../utils/aiInvoiceVoice');
const { expenseVoice } = require('../utils/aiExpenseVoice');

const { invoiceTemplateFromPhoto } = require('../utils/aiInvoiceTemplate');
const { weeklyFinanceBrief } = require('../utils/aiFinanceBrief');
const { habitCoach } = require('../utils/aiHabitCoach');
const { customerBrief } = require('../utils/aiCustomerBrief');
const { customerReview } = require('../utils/aiCustomerReview');
const { evalReview } = require('../utils/aiEvalReview');
const { catalogFromImage, catalogAdvisor } = require('../utils/aiCatalogTools');
const { chequeFromImage, chequeFromText, chequeAdvisor } = require('../utils/aiChequeTools');
const { receiptPhoto } = require('../utils/aiReceiptPhoto');

const ai = createAiService(db);
const jobs = createAiJobs();

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
  next();
}

const handle = fn => async (req, res) => {
  try {
    res.json(await fn(req));
  } catch (error) {
    if (error instanceof AiError) {
      logger.warn('ai_request_failed', { requestId: req.requestId, path: req.path, errorCode: error.code, providerStatus: error.httpStatus });
      // متن خطای سرویس بیرونی فقط به درد مدیر سایت می‌خورد.
      return res.status(error.status).json({ error: error.code, detail: (req.user?.role === 'admin' && error.detail) || undefined });
    }
    logger.error('ai_route_failed', { requestId: req.requestId, path: req.path, error });
    res.status(500).json({ error: 'ai_internal' });
  }
};

const overview = () => ({ settings: ai.getSettings(), providers: ai.listProviders(), usage: ai.usage() });

router.use('/admin', auth, adminOnly);
router.get('/admin', handle(() => overview()));
router.put('/admin/settings', handle(req => { ai.saveSettings(req.body); return overview(); }));
router.post('/admin/providers', handle(req => ({ provider: ai.saveProvider(req.body) })));
router.delete('/admin/providers/:id', handle(req => { ai.deleteProvider(req.params.id); return { success: true }; }));
router.get('/admin/providers/:id/models', handle(async req => ({ models: await ai.listModels(req.params.id) })));
router.get('/admin/pricing', handle(req => ai.getPricing({ refresh: req.query.refresh === '1' })));
router.post('/admin/test', handle(req => ai.testConnection(req.user, req.body || {})));
// امتحان مسیر کامل (کلید اصلی، سقف و سرویس پشتیبان) با متن دلخواه مدیر
router.post('/admin/try', handle(req => {
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) throw new AiError('text_required', 400);
  return ai.run(req.user, {
    feature: 'admin_try',
    messages: [
      { role: 'system', content: 'به فارسی روان و کوتاه پاسخ بده.' },
      { role: 'user', content: text },
    ],
  });
}));

// ── قابلیت‌های کاربران ──
router.get('/status', auth, handle(req => ({ text: !!ai.available(req.user, 'text'), image: !!ai.available(req.user, 'image'), voice: !!ai.available(req.user, 'voice'), guide: !!ai.available(req.user, 'text', GUIDE_FEATURE), speech: !!ai.available(req.user, 'speech', SPEECH_FEATURE) })));
router.post('/guide-speech', auth, handle(req => guideSpeech(ai, req.user, req.body)));
router.post('/guide-chat', auth, handle(req => guideChat(ai, req.user, req.body)));
router.post('/transcribe', auth, handle(req => transcribe(ai, req.user, req.body)));
router.post('/admin/invoice-test', handle(req => jobs.start(req.user.id, invoicePhotoTest(ai, req.user, req.body || {}))));
router.post('/admin/voice-test', handle(req => voiceTest(ai, req.user, req.body || {})));
router.post('/invoice-photo', auth, handle(req => jobs.start(req.user.id, invoicePhoto(ai, req.user, req.body))));
router.post('/receipt-photo', auth, handle(req => jobs.start(req.user.id, receiptPhoto(ai, req.user, req.body))));
router.post('/invoice-voice', auth, handle(req => invoiceVoice(ai, req.user, req.body)));
router.post('/expense-voice', auth, handle(req => expenseVoice(ai, req.user, req.body)));
router.post('/invoice-template', auth, handle(req => jobs.start(req.user.id, invoiceTemplateFromPhoto(ai, req.user, req.body))));
router.get('/jobs/:id', auth, handle(req => jobs.read(req.user.id, req.params.id)));
router.post('/goal-plan', auth, handle(req => goalPlan(ai, req.user, req.body)));
router.post('/visit-note', auth, handle(req => visitNote(ai, req.user, req.body)));
router.post('/note-tidy', auth, handle(req => noteTidy(ai, req.user, req.body)));
router.post('/customer-message', auth, handle(req => customerMessage(ai, req.user, req.body)));
router.post('/todo-split', auth, handle(req => todoSplit(ai, req.user, req.body)));
router.post('/weekly-finance-brief', auth, handle(req => weeklyFinanceBrief(ai, req.user, req.body)));
router.post('/habit-coach', auth, handle(req => habitCoach(ai, req.user, req.body)));
router.post('/customer-brief', auth, handle(req => customerBrief(ai, req.user, req.body)));
router.post('/customer-review', auth, handle(req => customerReview(ai, req.user, req.body)));
router.post('/eval-review', auth, handle(req => evalReview(ai, req.user, req.body)));
router.post('/catalog-from-image', auth, handle(req => jobs.start(req.user.id, catalogFromImage(ai, req.user, req.body))));
router.post('/cheque-from-image', auth, handle(req => jobs.start(req.user.id, chequeFromImage(ai, req.user, req.body))));
router.post('/cheque-from-text', auth, handle(req => chequeFromText(ai, req.user, req.body)));
router.post('/cheque-advisor', auth, handle(req => chequeAdvisor(ai, req.user, req.body)));
router.post('/catalog-advisor', auth, handle(req => catalogAdvisor(ai, req.user, req.body)));

module.exports = router;
