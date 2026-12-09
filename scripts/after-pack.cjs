/**
 * macOS on Apple Silicon refuses unsigned code. There is no paid certificate yet, so the bundle gets
 * an ad-hoc signature: it runs after the user allows it once in System Settings.
 */
const { execFileSync } = require('child_process');
const path = require('path');

module.exports = async ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName !== 'darwin') return;
  const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
