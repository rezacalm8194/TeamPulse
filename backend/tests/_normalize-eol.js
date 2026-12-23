// روی ویندوز فایل‌های پوشه می‌توانند پایان خط CRLF داشته باشند. تست‌ها متن کد را با \n می‌خوانند،
// پس بدون این، ده‌ها تست فقط به‌خاطر پایان خط رد می‌شدند. با npm test خودکار بار می‌شود.
const fs = require('node:fs');
const read = fs.readFileSync;
fs.readFileSync = function (file, options) {
  const out = read.apply(this, arguments);
  return typeof out === 'string' && /\.(js|html|css|md)$/.test(String(file)) ? out.replace(/\r\n/g, '\n') : out;
};
