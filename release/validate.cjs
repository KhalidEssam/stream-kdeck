'use strict';

const release = require('./kdeck.json');

function checkOrigin(value, name) {
  if (value !== release.origin || !release.origin.startsWith('https://') ||
      new URL(release.origin).origin !== release.origin) {
    throw new Error(`${name} must match the HTTPS origin in release/kdeck.json`);
  }
}

function checkHold(production) {
  if (production && release.productionApproved !== true) {
    throw new Error('KDeck production is on hold. See docs/google-play-phase-0.md.');
  }
}

function checkMobile(env, profile, config = require('../apps/mobile/app.config.js')({ config: require('../apps/mobile/app.json').expo }, env),
  eas = require('../apps/mobile/eas.json')) {
  const play = profile === 'play-internal';
  if (config.android.package !== (play ? release.playInternalPackage : release.androidPackage) ||
      config.extra.eas.projectId !== release.projectId ||
      config.updates.url !== 'https://u.expo.dev/' + release.projectId ||
      config.runtimeVersion !== release.runtimeVersion + (play ? '-play' : '') ||
      (env.EAS_PROJECT_ID && env.EAS_PROJECT_ID !== release.projectId)) {
    throw new Error('Unexpected KDeck Android package, EAS project or update runtime');
  }
  if (profile === 'development') return;
  const previewBundle = play || profile === 'preview-aab';
  if (!previewBundle && !['preview', 'production'].includes(profile)) throw new Error('Unknown KDeck build profile');
  const target = previewBundle ? 'preview' : profile;
  const build = play ? { ...eas.build['preview-aab'], ...eas.build[profile] } : eas.build[profile];
  if (play && (build.extends !== 'preview-aab' || build.env.KDECK_PLAY_INTERNAL !== '1')) {
    throw new Error('Unexpected Play internal build configuration');
  }
  if (build.channel !== target || build.environment !== target ||
      (profile === 'preview' && (build.distribution !== 'internal' || build.developmentClient)) ||
      (previewBundle && (build.distribution !== 'store' || build.developmentClient)) ||
      build.android.buildType !== (profile === 'preview' ? 'apk' : 'app-bundle') ||
      eas.cli.appVersionSource !== 'local' || !Number.isSafeInteger(config.android.versionCode) ||
      config.android.versionCode !== release.androidVersionCode) throw new Error('Unexpected Android build or version configuration');
  checkOrigin(env.EXPO_PUBLIC_KDECK_WEB_URL, 'EXPO_PUBLIC_KDECK_WEB_URL');
  // The shared preview environment still defines legacy checkout URLs.
  // EAS disallows empty profile values, so explicitly mask both for this build.
  const checkout = [env.EXPO_PUBLIC_PURCHASE_URL, env.EXPO_PUBLIC_UPGRADE_URL];
  if (env.EXPO_PUBLIC_AGENT_WS_URL || checkout.some(value => value && !(target === 'preview' && value === 'disabled'))) {
    throw new Error('Remove the development agent and checkout URL overrides before bundling');
  }
  if (target === 'preview' && (!env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
      env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID !== eas.build.development.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID)) {
    throw new Error('Unexpected Google web client for the preview bundle');
  }
  checkHold(profile === 'production');
}

function checkAgent(env) {
  checkOrigin(env.KDECK_API_URL, 'KDECK_API_URL');
  if (env.KDECK_WEB_URL) checkOrigin(env.KDECK_WEB_URL, 'KDECK_WEB_URL');
  if (env.KDECK_DEV_API_URL) throw new Error('Remove the development API override before packaging');
  checkHold(env.KDECK_AGENT_UPDATE_CHANNEL !== 'preview');
}

module.exports = { checkAgent, checkMobile };

if (require.main === module) {
  const profile = process.argv[2] || process.env.EAS_BUILD_PROFILE || 'production';
  checkMobile(process.env, profile);
  console.log('KDeck configuration checked for ' + profile);
}
