'use strict';

const themes = ['classic', 'modern', 'compact'];
const colors = ['#222222', '#1d4ed8', '#0f766e', '#166534', '#7e22ce', '#9f1239', '#b45309', '#475569'];
const toggles = ['row_number', 'amount_words', 'seller_signature', 'buyer_signature'];

function invoiceTemplateText(value, max) {
  return typeof value === 'string' ? value.replace(/[<>\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
}

function normalizeInvoiceTemplate(value) {
  return {
    theme: themes.includes(value?.theme) ? value.theme : 'classic',
    color: colors.includes(value?.color) ? value.color : colors[0],
    title: invoiceTemplateText(value?.title, 40),
    discount: value?.discount === 'always' ? 'always' : 'auto',
    ...Object.fromEntries(toggles.map(key => [key, value?.[key] === true])),
  };
}

// «همه پیش‌فرض» یعنی الگویی انتخاب نشده؛ شکل همیشگی فاکتور عوض نشود.
function chosenInvoiceTemplate(value) {
  const template = normalizeInvoiceTemplate(value);
  return JSON.stringify(template) === JSON.stringify(normalizeInvoiceTemplate(null)) ? undefined : template;
}

module.exports = { chosenInvoiceTemplate, themes, colors, toggles, normalizeInvoiceTemplate, invoiceTemplateText };
