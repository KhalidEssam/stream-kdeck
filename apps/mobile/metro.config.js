// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const { checkMobile } = require('../../release/validate.cjs');

// Also check local Gradle bundles and OTA exports, which skip EAS build hooks.
if (process.env.NODE_ENV === 'production') {
  const localProfile = process.env.npm_lifecycle_event === 'update:preview'
    ? 'preview' : process.env.KDECK_BUILD_PROFILE;
  const profile = process.env.EAS_BUILD_PROFILE || localProfile || 'production';
  if (profile === 'development') throw new Error('Development profiles cannot export release bundles');
  checkMobile(process.env, profile);
}

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

module.exports = config;
