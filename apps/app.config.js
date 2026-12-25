const sourceMaps = require('./scripts/source-maps');
const palette = require('./src/styles/palette.json');

// The native OAuth client must match the identifiers registered in Google Cloud.
module.exports = ({ config }) => {
  const iosClientID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const apiURL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
  const iosBundleIdentifier = process.env.IOS_BUNDLE_IDENTIFIER;
  const androidPackage = process.env.ANDROID_PACKAGE;
  const appleSignIn = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === 'true';
  const googleMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

  return {
    ...config,
    ios: { ...config.ios, ...(iosBundleIdentifier && { bundleIdentifier: iosBundleIdentifier }) },
    android: {
      ...config.android,
      adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: palette.canvas },
      ...(androidPackage && { package: androidPackage }),
      // Expo writes the key to the Android manifest and leaves this part out of the config inside the app.
      ...(googleMapsKey && { config: { ...config.android?.config, googleMaps: { apiKey: googleMapsKey } } }),
    },
    // Google Maps closes an Android app without a key, so the app checks this before it shows a map.
    extra: { ...config.extra, hasAndroidMap: Boolean(googleMapsKey) },
    plugins: [
      // Listed first because manifest changes run last to first, and this one edits what
      // the react-native-health-connect plugin in app.json adds.
      ...(apiURL ? [['./plugins/with-health-privacy-policy', { url: `${apiURL}/privacy` }]] : []),
      ...(config.plugins ?? []).map((plugin) => (
        Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'
          ? [plugin[0], { ...plugin[1], backgroundColor: palette.canvas }]
          : plugin
      )),
      ...(iosClientID
        ? [
            [
              '@react-native-google-signin/google-signin',
              { iosUrlScheme: iosClientID.split('.').reverse().join('.') },
            ],
          ]
        : []),
      ...(sourceMaps ? [['@sentry/react-native', sourceMaps]] : []),
      // The recording on the iOS lock screen. Its extension needs a bundle ID and an app group of its own,
      // so a build without an iOS bundle ID leaves it out.
      ...(iosBundleIdentifier
        ? [
            [
              'expo-widgets',
              {
                bundleIdentifier: `${iosBundleIdentifier}.widgets`,
                groupIdentifier: `group.${iosBundleIdentifier}`,
              },
            ],
          ]
        : []),
      appleSignIn ? 'expo-apple-authentication' : './plugins/without-apple-sign-in',
    ],
  };
};
