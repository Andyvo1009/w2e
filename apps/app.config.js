// The native OAuth client must match the identifiers registered in Google Cloud.
module.exports = ({ config }) => {
  const iosClientID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const iosBundleIdentifier = process.env.IOS_BUNDLE_IDENTIFIER;
  const androidPackage = process.env.ANDROID_PACKAGE;

  return {
    ...config,
    ios: { ...config.ios, ...(iosBundleIdentifier && { bundleIdentifier: iosBundleIdentifier }) },
    android: { ...config.android, ...(androidPackage && { package: androidPackage }) },
    plugins: [
      ...(config.plugins ?? []),
      ...(iosClientID
        ? [
            [
              '@react-native-google-signin/google-signin',
              { iosUrlScheme: iosClientID.split('.').reverse().join('.') },
            ],
          ]
        : []),
    ],
  };
};
