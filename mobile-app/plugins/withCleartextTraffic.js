const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');

/**
 * Enables cleartext HTTP traffic in release Android builds so the app can
 * communicate with local LAN / emulator backend servers (http://10.0.2.2:8000, http://192.168.x.x:8000).
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (config) => {
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    mainApplication.$['android:usesCleartextTraffic'] = 'true';
    return config;
  });
};
