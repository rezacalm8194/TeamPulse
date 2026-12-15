'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { describe, it } = require('node:test');

const ROOT = path.resolve(__dirname, '../..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('one-click deploy scripts', () => {
  it('production shell deploy resets hard to origin/main and keeps .env', () => {
    const sh = read('scripts/pachim-deploy.sh');
    assert.match(sh, /git fetch origin "\$BRANCH"/);
    assert.match(sh, /git checkout -B "\$BRANCH" "origin\/\$BRANCH"/);
    assert.match(sh, /git reset --hard "origin\/\$BRANCH"/);
    assert.match(sh, /ENV_BACKUP/);
    assert.match(sh, /pachim-post-pull\.sh/);
    assert.doesNotMatch(sh, /precompress-assets\.js/);
    assert.doesNotMatch(sh, /git pull origin/);
  });

  it('post-pull hook precompresses after panel git pull', () => {
    const post = read('scripts/pachim-post-pull.sh');
    const panel = read('scripts/pachim-panel-deploy.sh');
    assert.match(post, /strip_precompressed/);
    assert.match(post, /precompress-assets\.js/);
    assert.match(post, /\[deploy\] post-pull/);
    assert.match(post, /grep -c 'setPartyTxPeriod'.*\|\| true/);
    assert.match(post, /probe_finance_encoding gzip gzip/);
    assert.match(post, /probe_finance_encoding identity identity/);
    assert.doesNotMatch(post, /grep -c.*\|\| echo 0/);
    assert.match(panel, /pachim-post-pull\.sh/);
    assert.match(panel, /\$RELEASE/);
    assert.match(panel, /\$PACHIM_SITE_BRANCH/);
    assert.match(read('deploy.sh'), /pachim-post-pull\.sh/);
  });

  it('staging shell deploy fast-forwards only the staging checkout and restarts its supervised PID', () => {
    const sh = read('scripts/pachim-deploy-staging.sh');
    assert.match(sh, /git fetch origin staging/);
    assert.match(sh, /git merge --ff-only/);
    assert.match(sh, /readlink -f "\/proc\/\$pid\/cwd"/);
    assert.match(sh, /kill -TERM "\$old"/);
    assert.match(sh, /3001\/api\/health/);
    assert.match(sh, /3002\/api\/health/);
    assert.doesNotMatch(sh, /pm2|git (?:reset|checkout|switch|stash)/);
  });

  it('deploy-all.bat auto-switches to develop and SSHs production sync', () => {
    const bat = read('deploy-all.bat');
    assert.match(bat, /__FROM_TEMP__/);
    assert.match(bat, /teampulse-deploy-all\.bat/);
    assert.match(bat, /git checkout develop/);
    assert.match(bat, /stash push -u -m "deploy-all auto-stash before develop"/);
    assert.match(bat, /PROD_SSH=pachim@85\.198\.53\.38/);
    assert.match(bat, /TeamPulse\.ir/);
    assert.match(bat, /git checkout origin\/main -- scripts\/pachim-deploy\.sh/);
    assert.match(bat, /bash scripts\/pachim-deploy\.sh/);
    assert.match(bat, /develop already matches main/);
    assert.doesNotMatch(bat, /Deploy must run from the develop branch/);
    assert.doesNotMatch(bat, /cd \/d D:\\TeamPulse/);
  });

  it('deploy-staging.bat requires staging and streams its script to the staging site on the shared server', () => {
    const bat = read('deploy-staging.bat');
    assert.match(bat, /pachim@85\.198\.53\.38/);
    assert.match(bat, /if not "%BRANCH%"=="staging"/);
    assert.match(bat, /--ignore-submodules=none -- \. ":\(top,exclude,literal\)teampulse"/);
    assert.match(bat, /--ignore-submodules=dirty -- teampulse/);
    assert.match(bat, /git push --no-force --no-follow-tags --recurse-submodules=no origin "%RELEASE%:refs\/heads\/staging"/);
    assert.match(bat, /"bash -s -- %RELEASE%".*pachim-deploy-staging\.sh/);
    assert.ok(bat.indexOf('git push') < bat.indexOf('ssh -o'));
    assert.match(bat, /pause\s+exit \/b %RESULT%/);
    assert.doesNotMatch(bat, /git (?:checkout|switch|stash|commit)|refs\/heads\/(?:main|develop)/);
  });
});
