// app.json に、クラウドの自動試験のときだけの設定を足す。
const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

module.exports = ({ config }) => {
  const testApi = process.env.EXPO_PUBLIC_TEST_API;
  if (!testApi) return config;
  // 試験用の接続先が、配る物に入るのを止める
  if (process.env.EAS_BUILD) throw new Error('EXPO_PUBLIC_TEST_API は、配る物の組み立てでは使えません');
  // 偽物の SwitchBot は暗号化なしなので、試験用の組み立てだけ許す
  config = withInfoPlist(config, c => {
    c.modResults.NSAppTransportSecurity = { NSAllowsArbitraryLoads: true };
    return c;
  });
  return withAndroidManifest(config, c => {
    c.modResults.manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
    return c;
  });
};
