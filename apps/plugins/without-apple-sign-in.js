const { withEntitlementsPlist } = require('expo/config-plugins');

// Expo adds this entitlement whenever expo-apple-authentication is installed, but signing fails
// until the App ID has the capability.
module.exports = (config) => withEntitlementsPlist(config, (mod) => {
  delete mod.modResults['com.apple.developer.applesignin'];
  return mod;
});
