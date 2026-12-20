// Android uses the package name and certificate registered with Google.
// iOS also needs the reversed client ID as its native return URL scheme.
module.exports = ({ config }) => {
  const id = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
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
