import React, { useState } from 'react';
import { Modal, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { openLink } from '../utils/openLink';
import { DOWNLOAD_URL, muteUpdate } from '../utils/updateNotice';

export default function UpdateModal({ version, onClose }: { version: string; onClose: () => void }) {
  const [mute, setMute] = useState(false);
  const close = () => {
    if (mute) muteUpdate(version).catch(() => {});
    onClose();
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">新しい版 {version} があります</Text>
          <Text style={styles.body}>アプリは消さずに、上から更新してください。設定はそのまま残ります。</Text>
          <View style={styles.row}>
            <Text style={styles.rowText}>次の新しい版まで、起動時に出さない</Text>
            <Switch value={mute} onValueChange={setMute} accessibilityLabel="次の新しい版まで、起動時に出さない" />
          </View>
          <TouchableOpacity style={styles.later} onPress={close} accessibilityRole="button">
            <Text style={styles.laterText}>あとで</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.now}
            onPress={() => { openLink(DOWNLOAD_URL); close(); }}
            accessibilityRole="button"
          >
            <Text style={styles.nowText}>今すぐ更新する</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#1e1e1e', borderRadius: 16, padding: 20, gap: 14, width: '100%', maxWidth: 480, alignSelf: 'center' },
  title: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  body: { color: '#ccc', fontSize: 15, lineHeight: 23 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { color: '#ddd', fontSize: 14, flex: 1 },
  later: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  laterText: { color: '#ddd', fontSize: 16 },
  now: { backgroundColor: '#1E8449', borderRadius: 12, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  nowText: { color: '#fff', fontSize: 17, fontWeight: 'bold' },
});
