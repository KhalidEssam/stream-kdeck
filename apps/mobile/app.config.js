// Android uses the package name and certificate registered with Google.
// iOS also needs the reversed client ID as its native return URL scheme.
module.exports = ({ config }, env = process.env) => {
  const play = env.KDECK_PLAY_INTERNAL === '1' ||
    env.npm_lifecycle_event === 'update:play-internal';
  if (play) {
    const release = require('../../release/kdeck.json');
    config = {
      ...config,
      android: { ...config.android, package: release.playInternalPackage },
      runtimeVersion: config.runtimeVersion + '-play',
    };
  }
  const id = env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  if (!id) return config;
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) {
    throw new Error('Invalid EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID');
  }
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ['@react-native-google-signin/google-signin', { iosUrlScheme: id.split('.').reverse().join('.') }],
    ],
  };
};
