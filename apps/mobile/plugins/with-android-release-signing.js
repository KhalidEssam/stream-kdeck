const { withAppBuildGradle } = require('expo/config-plugins');

// EAS supplies the upload signing configuration after prebuild. Local release
// artifacts must remain unsigned if no upload credentials have been supplied.
module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, mod => {
    const source = mod.modResults.contents;
    const release = /(buildTypes\s*\{[\s\S]*?\brelease\s*\{)([\s\S]*?)(\n        \})/;
    if (!release.test(source)) throw new Error('Review the new Android release signing template');
    mod.modResults.contents = source.replace(release, (_, start, body, end) => {
      const unsigned = body.replace(/^\s*signingConfig signingConfigs\.debug\s*$/m, '');
      if (unsigned.includes('signingConfigs.debug')) throw new Error('Debug signing in Android release');
      return start + unsigned + end;
    });
    return mod;
  });
};
