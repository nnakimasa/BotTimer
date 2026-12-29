import React, { useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { openLink, PRIVACY_URL } from '../utils/openLink';

const ITEMS: Array<{ title: string; body: string }> = [
  {
    title: '画面に表示したまま使ってください',
    body: 'アプリを閉じたり、別のアプリに切り替えたり、画面をロックしたりすると、時刻になっても機器が切れないことがあります。そのときは、次に開いたときに切ります。通信の失敗などで切れないこともあるので、目で確かめてください。',
  },
  {
    title: '切れて困る機器には使わないでください',
    body: '命や健康に関わる機器、暖房器具など危険のある機器、急に電源を切ってはいけない機器には使わないでください。ゲームなどは、切れる前に保存してください。ゲーム機やドックではなく、テレビだけをつなぐのがおすすめです。',
  },
  {
    title: 'ご自身のトークンを使います',
    body: 'SwitchBot 公式アプリで取得した、ご自身の API トークンとシークレットを入力してください。この端末に保存し、SwitchBot の操作だけに使います。開発者には送りません。',
  },
  {
    title: '使えなくなることがあります',
    body: 'SwitchBot API（機器を外から操作する窓口）には、1日10,000回の上限があります。SwitchBot 側の変更で、使えなくなることもあります。',
  },
];

export default function NoticeScreen({ firstTime, onClose }: { firstTime: boolean; onClose: () => void }) {
  // Android の戻る：読み直しのときだけ閉じる。1回目は、確認するまで先へ進めない
  useEffect(() => {
    if (firstTime) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [firstTime, onClose]);

  return (
    <SafeAreaView style={styles.container} accessibilityViewIsModal>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">はじめに読むこと</Text>
        <Text style={styles.lead}>BotTimer は、SwitchBot 社とは提携していない、個人開発の非公式アプリです。無料で、広告とアプリ内課金はありません。</Text>
        {ITEMS.map(({ title, body }) => (
          <View key={title} style={styles.item}>
            <Text style={styles.itemTitle}>{title}</Text>
            <Text style={styles.itemBody}>{body}</Text>
          </View>
        ))}
        <TouchableOpacity
          style={styles.link}
          onPress={() => openLink(PRIVACY_URL)}
          accessibilityRole="link"
        >
          <Text style={styles.linkText}>プライバシーポリシー ↗</Text>
        </TouchableOpacity>
      </ScrollView>
      <TouchableOpacity style={styles.button} onPress={onClose} accessibilityRole="button">
        <Text style={styles.buttonText}>{firstTime ? '確認して始める' : '閉じる'}</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111' },
  content: { padding: 24, gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center' },
  title: { color: '#fff', fontSize: 26, fontWeight: 'bold' },
  lead: { color: '#ccc', fontSize: 15, lineHeight: 23 },
  item: { gap: 4 },
  itemTitle: { color: '#fff', fontSize: 17, fontWeight: 'bold', lineHeight: 24 },
  itemBody: { color: '#ccc', fontSize: 15, lineHeight: 23 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: '#4FC3F7', fontSize: 15 },
  button: {
    backgroundColor: '#1E8449', borderRadius: 12, minHeight: 56, margin: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
});
