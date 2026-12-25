const { getDefaultConfig } = require('expo/metro-config');

const sourceMaps = require('./scripts/source-maps');

// Sentry's config marks each bundle and its source map with the same ID.
module.exports = sourceMaps
  ? require('@sentry/react-native/metro').getSentryExpoConfig(__dirname, {
      optionsFile: false,
      injectReleaseForWeb: false,
      enableSourceContextInDevelopment: false,
    })
  : getDefaultConfig(__dirname);
