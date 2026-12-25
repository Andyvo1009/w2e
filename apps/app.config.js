const { withEntitlementsPlist } = require('expo/config-plugins');

const palette = require('./src/styles/palette.json');

// Expo adds this entitlement whenever the package is installed, but signing fails until the
// App ID has the capability.
const withoutAppleSignIn = (config) => withEntitlementsPlist(config, (mod) => {
  delete mod.modResults['com.apple.developer.applesignin'];
  return mod;
});

// The native OAuth client must match the identifiers registered in Google Cloud.
module.exports = ({ config }) => {
  const iosClientID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const iosBundleIdentifier = process.env.IOS_BUNDLE_IDENTIFIER;
  const androidPackage = process.env.ANDROID_PACKAGE;
  const appleSignIn = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === 'true';

  return {
    ...config,
    ios: { ...config.ios, ...(iosBundleIdentifier && { bundleIdentifier: iosBundleIdentifier }) },
    android: {
      ...config.android,
      adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: palette.canvas },
      ...(androidPackage && { package: androidPackage }),
    },
    plugins: [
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
      appleSignIn ? 'expo-apple-authentication' : withoutAppleSignIn,
    ],
  };
};
