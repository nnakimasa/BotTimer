import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import TimerScreen from './screens/TimerScreen';
import SettingsScreen from './screens/SettingsScreen';
import NoticeScreen from './screens/NoticeScreen';
import UpdateModal from './components/UpdateModal';
import { getEndTime, isNoticeSeen, markNoticeSeen } from './utils/storage';
import { checkForUpdate, UpdateInfo } from './utils/updateNotice';

export default function App() {
  const [showSettings, setShowSettings] = useState(false);
  const [settingsVersion, setSettingsVersion] = useState(0);
  // 注意書き：null は確認中。first はトークンを入れる前に必ず出す1回目
  const [notice, setNotice] = useState<'first' | 'again' | 'closed' | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [showUpdate, setShowUpdate] = useState(false);

  useEffect(() => {
    isNoticeSeen().catch(() => false).then(seen => setNotice(seen ? 'closed' : 'first'));
    (async () => {
      const seen = await isNoticeSeen().catch(() => false);
      const info = await checkForUpdate();
      if (!info) return;
      setUpdate(info);
      const end = await getEndTime();
      // 初めての案内の途中と、タイマー中は出さない（設定の印には出る）
      if (seen && !info.muted && !(end && end > Date.now())) setShowUpdate(true);
    })();
  }, []);

  const handleBackFromSettings = () => {
    setShowSettings(false);
    setSettingsVersion(v => v + 1);
  };

  const closeNotice = () => {
    if (notice === 'first') markNoticeSeen().catch(() => {});
    setNotice('closed');
  };

  return (
    <SafeAreaProvider>
      {/* TimerScreen は常時マウント。設定画面はその上にオーバーレイ表示する */}
      <TimerScreen
        onOpenSettings={() => setShowSettings(true)}
        settingsVersion={settingsVersion}
        ready={notice === 'closed' || notice === 'again'}
        updateAvailable={!!update}
      />
      {showSettings && (
        <View style={StyleSheet.absoluteFill}>
          <SettingsScreen
            onBack={handleBackFromSettings}
            onShowNotice={() => setNotice('again')}
            updateVersion={update?.version ?? null}
          />
        </View>
      )}
      {(notice === 'first' || notice === 'again') && (
        <View style={StyleSheet.absoluteFill}>
          <NoticeScreen firstTime={notice === 'first'} onClose={closeNotice} />
        </View>
      )}
      {showUpdate && update && <UpdateModal version={update.version} onClose={() => setShowUpdate(false)} />}
    </SafeAreaProvider>
  );
}
