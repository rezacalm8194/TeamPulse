'use strict';

// اثر انگشت کلید امضای برنامه اندروید (android/README.md). کلید خودش در مخزن نیست.
const FINGERPRINT = 'A1:39:6B:34:8E:68:2B:1D:F4:80:AB:10:CC:52:52:D0:EE:4D:6E:63:E9:A1:31:D4:89:98:5E:81:C3:7B:D8:22';

function assetLinks(staging) {
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: staging ? 'ir.teampulse.app.staging' : 'ir.teampulse.app', sha256_cert_fingerprints: [FINGERPRINT] },
  }];
}

module.exports = { assetLinks };
