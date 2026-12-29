import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, StyleSheet, Text, TouchableOpacity, Vibration, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  clearEndTime,
  clearIntervalEndTime,
  DEFAULT_SETTINGS,
  getEndTime,
  getIntervalEndTime,
  getPendingAction,
  getSettings,
  PendingAction,
  setEndTime,
  setIntervalEndTime,
  setPendingAction,
  Settings,
} from '../utils/storage';
import { runAction } from '../utils/switchbot';
import { canRetry, FailureKind, failureKind, failureMessage, isInfraredId } from '../utils/apiResult';
import { runWithRetry } from '../utils/retry';
import { DeviceAction } from '../utils/storage';
import {
  cancelTimerEndNotification,
  getNotificationPermission,
  notifyActionFailed,
  NotificationPermissionStatus,
  requestNotificationPermission,
  scheduleTimerEndNotification,
} from '../utils/notifications';
import { formatHMSJapanese } from '../components/DurationField';

const WAKE_TAG = 'bottimer';

function fmt(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
function pad(n: number): string { return String(n).padStart(2, '0'); }

// VoiceOver 用の読み上げラベル（HH:MM:SS を人間語に変換）
function fmtSpeech(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}時間`);
  if (m > 0) parts.push(`${m}分`);
  if (s > 0 || parts.length === 0) parts.push(`${s}秒`);
  return parts.join('');
}

function actionErrorLabel(action: DeviceAction): string {
  return action === 'on' ? 'ON失敗' : 'OFF失敗';
}

function pendingTitle(action: DeviceAction): string {
  return action === 'off' ? '電源を切れていない可能性があります' : '電源を入れられていない可能性があります';
}

const SETTINGS_ERROR = '設定を読み込めませんでした。端末のロックを解除して、アプリを開き直してください。';

function actionRunningLabel(action: DeviceAction): string {
  if (action === 'on') return '● ON中';
  if (action === 'off') return '● OFF送信済み';
  return '● タイマー作動中';
}

const FINE_ADJUST_BUTTONS = [
  { label: '－1分', a11y: '1分減らす', delta: -60 },
  { label: '－10秒', a11y: '10秒減らす', delta: -10 },
  { label: '＋10秒', a11y: '10秒追加', delta: 10 },
  { label: '＋1分', a11y: '1分追加', delta: 60 },
] as const;

const FINE_HITSLOP = { top: 8, bottom: 8, left: 4, right: 4 };

interface Props {
  onOpenSettings: () => void;
  settingsVersion: number;
  ready: boolean;            // 「はじめに読むこと」を確認し終えたか
  updateAvailable: boolean;
}

// 終了・停止の操作の失敗。kind が null のときは、前回アプリが途中で止まって結果が分からない
interface EndFailure { pending: PendingAction; kind: FailureKind | null }

export default function TimerScreen({ onOpenSettings, settingsVersion, ready, updateAvailable }: Props) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [remaining, setRemaining] = useState(DEFAULT_SETTINGS.initialSeconds);
  const [isRunning, setIsRunning] = useState(false);
  const [isIntervalRunning, setIsIntervalRunning] = useState(false);
  const [intervalRemaining, setIntervalRemaining] = useState(0);
  const [apiError, setApiError] = useState<string | null>(null);
  const [endFailure, setEndFailure] = useState<EndFailure | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionStatus>('undetermined');

  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const endTimeRef = useRef(0);
  const intervalEndTimeRef = useRef(0);
  const mainTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const intervalTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRunningRef = useRef(false);
  const isIntervalRunningRef = useRef(false);
  const isEndingRef = useRef(false);
  const isIntervalEndingRef = useRef(false);
  const isStartingRef = useRef(false);
  const isRecoveringRef = useRef(false);
  const endJobIdRef = useRef(0);                             // 増やすと、前の終了操作のやり直しが止まる
  const endJobActiveRef = useRef(false);
  const endAttemptRef = useRef<Promise<void> | null>(null);  // いま送っている1回分

  useEffect(() => {
    getSettings().then(s => {
      const prevLock = settingsRef.current.lockMode;
      settingsRef.current = s;
      setSettings(s);

      if (prevLock && !s.lockMode && isIntervalRunningRef.current) {
        // ロック解除＋インターバル中: UI状態を同期でまとめてリセットし、
        // 非ロック・スタート前の状態に即切り替える
        if (intervalTimerRef.current) { clearInterval(intervalTimerRef.current); intervalTimerRef.current = null; }
        isIntervalRunningRef.current = false;
        setIsIntervalRunning(false);
        setIntervalRemaining(0);
        setRemaining(s.initialSeconds);
        // UI に影響しない非同期クリーンアップ
        clearIntervalEndTime();
        deactivateKeepAwake(WAKE_TAG);
      } else if (!isRunningRef.current && !isIntervalRunningRef.current) {
        setRemaining(s.initialSeconds);
      }
    }).catch(() => setApiError(SETTINGS_ERROR));
  }, [settingsVersion]);

  // 通知許可リクエスト＆現状取得（マウント時 1 回）
  // 注意書きを読み終えてから聞く（許可の画面が重ならないように）
  useEffect(() => {
    if (!ready) return;
    requestNotificationPermission().then(setNotifPermission).catch(() => {});
  }, [ready]);

  // 画面を消さない設定を、タイマーもインターバルも動いていないときだけ解く
  function releaseWake() {
    if (!isRunningRef.current && !isIntervalRunningRef.current) deactivateKeepAwake(WAKE_TAG);
  }

  // 終了・停止の操作を始める。先に「まだ終わっていない」と記録するので、途中でアプリが止まっても分かる。
  // 記録できた時点で戻り、送信とやり直しは後ろで続ける。
  async function beginEndAction(s: Settings) {
    if (s.endAction === 'none' || (!s.demoMode && (!s.token || !s.secret || !s.deviceId))) { releaseWake(); return; }
    await sendPending({ deviceId: s.deviceId, action: s.endAction, demoMode: s.demoMode }, s);
  }

  async function sendPending(pending: PendingAction, s: Settings) {
    const id = ++endJobIdRef.current;
    const isCancelled = () => endJobIdRef.current !== id;
    endJobActiveRef.current = true;
    setEndFailure(null);
    await setPendingAction(pending);
    (async () => {
      const infrared = isInfraredId(pending.deviceId);
      const result = await runWithRetry(
        () => {
          const attempt = runAction(s.token, s.secret, pending.deviceId, pending.action, pending.demoMode);
          endAttemptRef.current = attempt;
          return attempt;
        },
        {
          kindOf: failureKind,
          canRetry: kind => canRetry(kind, infrared),
          isCancelled,
          sleep: ms => { setRetrying(true); return new Promise(done => setTimeout(done, ms)); },
        },
      );
      if (isCancelled()) return;
      endJobActiveRef.current = false;
      setRetrying(false);
      if (result.ok) {
        await setPendingAction(null);
      } else if ('kind' in result) {
        setEndFailure({ pending, kind: result.kind });
        Vibration.vibrate([0, 800, 300, 800, 300, 800]);
        notifyActionFailed(`${pendingTitle(pending.action)}。アプリを開いて確かめてください。`).catch(() => {});
      }
      releaseWake();
    })();
  }

  async function handleRetryEnd() {
    if (!endFailure || endJobActiveRef.current) return;
    try {
      const s = await reloadSettings();
      await activateKeepAwakeAsync(WAKE_TAG);
      await sendPending(endFailure.pending, s);
    } catch { Alert.alert('エラー', SETTINGS_ERROR); }
  }

  async function handleDismissEnd() {
    setEndFailure(null);
    await setPendingAction(null);
  }

  // 起動時・復帰時の状態リカバリ。endTime が経過済みなら追いつき API を実行する。
  const recoverState = React.useCallback(async () => {
    if (isRecoveringRef.current) return; // 起動時と復帰時が重なっても、1回だけ
    isRecoveringRef.current = true;
    try { await recoverOnce(); }
    catch { setApiError(SETTINGS_ERROR); }
    finally { isRecoveringRef.current = false; }
  }, []);

  async function recoverOnce() {
    // 前回の終了操作の結果が分からないまま残っていれば、画面で知らせる
    if (!endJobActiveRef.current) {
      const left = await getPendingAction();
      if (left) setEndFailure(prev => prev ?? { pending: left, kind: null });
    }
    const et = await getEndTime();
    if (et) {
      if (et > Date.now()) {
        // タイマー継続中: 再開
        endTimeRef.current = et;
        isRunningRef.current = true;
        setIsRunning(true);
        await activateKeepAwakeAsync(WAKE_TAG);
        startMainCountdown();
        return;
      }
      // タイマー終了済み: 追いつき API 実行＋インターバル復元（必要時）
      const s = await getSettings();
      settingsRef.current = s;
      setSettings(s);
      await beginEndAction(s);
      await clearEndTime();
      await cancelTimerEndNotification();

      if (s.lockMode && s.intervalSeconds > 0) {
        const intervalEnd = et + s.intervalSeconds * 1000;
        if (intervalEnd > Date.now()) {
          // インターバル中: 残り時間で復元
          intervalEndTimeRef.current = intervalEnd;
          isIntervalRunningRef.current = true;
          setIsIntervalRunning(true);
          setIntervalRemaining(Math.round((intervalEnd - Date.now()) / 1000));
          await setIntervalEndTime(intervalEnd);
          await activateKeepAwakeAsync(WAKE_TAG);
          startIntervalCountdown();
          return;
        }
        // インターバルも経過済み: 初期状態へ
        await clearIntervalEndTime();
        setRemaining(s.initialSeconds);
        return;
      }
      setRemaining(s.initialSeconds);
      return;
    }
    // メインタイマー終了情報なし→インターバルだけ残っているケース
    const iet = await getIntervalEndTime();
    if (iet && iet > Date.now()) {
      const s = await getSettings();
      if (!s.lockMode) {
        await clearIntervalEndTime();
        return;
      }
      intervalEndTimeRef.current = iet;
      isIntervalRunningRef.current = true;
      setIsIntervalRunning(true);
      setIntervalRemaining(Math.round((iet - Date.now()) / 1000));
      await activateKeepAwakeAsync(WAKE_TAG);
      startIntervalCountdown();
    } else if (iet) {
      await clearIntervalEndTime();
    }
  }

  useEffect(() => {
    recoverState();
    return () => {
      if (mainTimerRef.current) clearInterval(mainTimerRef.current);
      if (intervalTimerRef.current) clearInterval(intervalTimerRef.current);
    };
  }, [recoverState]);

  // フォアグラウンド復帰時にも追いつき処理を再実行
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        // 通知許可ステータスを再取得（iOS 設定画面で変更された場合に追従）
        getNotificationPermission().then(setNotifPermission).catch(() => {});
        // 二重実行防止: 既に running 状態でなければリカバリ実行
        if (!isRunningRef.current && !isIntervalRunningRef.current) {
          recoverState();
        } else if (isRunningRef.current && endTimeRef.current <= Date.now()) {
          // 走行中だが時刻過ぎ: 終了処理
          handleMainTimerEnd();
        }
      }
    });
    return () => sub.remove();
  }, [recoverState]);

  function startMainCountdown() {
    if (mainTimerRef.current) clearInterval(mainTimerRef.current);
    mainTimerRef.current = setInterval(() => {
      const rem = Math.round((endTimeRef.current - Date.now()) / 1000);
      if (rem <= 0) { setRemaining(0); handleMainTimerEnd(); }
      else setRemaining(rem);
    }, 500);
  }

  async function handleMainTimerEnd() {
    if (isEndingRef.current) return;
    isEndingRef.current = true;
    if (mainTimerRef.current) { clearInterval(mainTimerRef.current); mainTimerRef.current = null; }

    const s = settingsRef.current;
    const willStartInterval = s.lockMode && s.intervalSeconds > 0;

    Vibration.vibrate([0, 500, 200, 500, 200, 500]);
    // 前景で終了処理に到達したので、予約済み通知は不要
    cancelTimerEndNotification();

    if (willStartInterval) {
      // フラッシュ防止: UI状態を同期で一括切替してからストレージ・API処理を後ろに回す
      const durationSec = s.intervalSeconds;
      const et = Date.now() + durationSec * 1000;
      intervalEndTimeRef.current = et;
      isRunningRef.current = false;
      isIntervalRunningRef.current = true;
      setIsRunning(false);
      setIsIntervalRunning(true);
      setIntervalRemaining(durationSec);
      startIntervalCountdown();
      isEndingRef.current = false;

      // ストレージ整合性のため clearEndTime → setIntervalEndTime の順
      await beginEndAction(s);
      await clearEndTime();
      await setIntervalEndTime(et);
    } else {
      // インターバル無し: 停止して初期値に戻す
      isRunningRef.current = false;
      setIsRunning(false);
      setRemaining(s.initialSeconds);
      isEndingRef.current = false;

      await beginEndAction(s);
      await clearEndTime();
    }
  }

  // 設定値を再読み込みして settingsRef/state を最新化。
  // ボタン操作のタイミングで呼び、警告残り時間など設定変更を即時反映させる。
  async function reloadSettings(): Promise<Settings> {
    const s = await getSettings();
    settingsRef.current = s;
    setSettings(s);
    return s;
  }

  async function handleStart() {
    if (isStartingRef.current || isRunningRef.current) return; // 続けて押されても1回だけ
    isStartingRef.current = true;
    try { await startTimer(); }
    catch { Alert.alert('エラー', SETTINGS_ERROR); }
    finally { isStartingRef.current = false; }
  }

  async function startTimer() {
    const s = await reloadSettings();
    if (!s.demoMode && (!s.token || !s.secret || !s.deviceId)) {
      Alert.alert('設定が必要です', 'APIトークン・シークレット・デバイスIDを設定してください');
      return;
    }
    setApiError(null);
    // 前の終了操作のやり直しを止める。送っている途中の1回は待つ（つけた直後に切れるのを防ぐ）
    endJobIdRef.current++;
    endJobActiveRef.current = false;
    setRetrying(false);
    await endAttemptRef.current?.catch(() => {});
    if (s.startAction !== 'none') {
      try { await runAction(s.token, s.secret, s.deviceId, s.startAction, s.demoMode); }
      catch (e) {
        const kind = failureKind(e);
        setApiError(actionErrorLabel(s.startAction));
        const left = await getPendingAction();
        if (left) setEndFailure({ pending: left, kind: null });
        const unsure = s.startAction === 'on' && (kind === 'timeout' || kind === 'network' || kind === 'server')
          ? '\n\nタイマーは始まっていません。機器がついていたら、手で切ってください。' : '';
        Alert.alert('スタートできませんでした', failureMessage(kind) + unsure);
        releaseWake();
        return;
      }
    }
    await setPendingAction(null);
    setEndFailure(null);

    const et = Date.now() + remaining * 1000;
    endTimeRef.current = et;
    await setEndTime(et);
    await activateKeepAwakeAsync(WAKE_TAG);
    isRunningRef.current = true;
    setIsRunning(true);
    startMainCountdown();
    // バックグラウンド到達時のためにローカル通知を予約
    scheduleTimerEndNotification(et, 'タイマーが終了しました。タップしてアプリを開いてください。')
      .catch(() => { /* 通知未許可時は無視 */ });
  }

  async function handleStop() {
    if (mainTimerRef.current) { clearInterval(mainTimerRef.current); mainTimerRef.current = null; }
    isRunningRef.current = false;
    setIsRunning(false);
    setApiError(null);
    await beginEndAction(settingsRef.current);
    await clearEndTime();
    await cancelTimerEndNotification();
  }

  async function handleReset() {
    if (isRunningRef.current) await handleStop();
    const s = await reloadSettings();
    setRemaining(s.initialSeconds);
  }

  function adjust(deltaSec: number) {
    const newRem = Math.max(0, remaining + deltaSec);
    setRemaining(newRem);
    if (isRunningRef.current) {
      const newEnd = Date.now() + newRem * 1000;
      endTimeRef.current = newEnd;
      setEndTime(newEnd);
      if (newRem === 0) {
        handleMainTimerEnd();
      } else {
        // 終了時刻が変わったので通知を再スケジュール
        scheduleTimerEndNotification(newEnd, 'タイマーが終了しました。タップしてアプリを開いてください。')
          .catch(() => { /* 通知未許可時は無視 */ });
      }
    }
    // 警告残り時間など設定変更を即時反映させるためバックグラウンドで再読み込み
    reloadSettings().catch(() => {});
  }

  async function beginIntervalTimer(durationSec: number) {
    const et = Date.now() + durationSec * 1000;
    intervalEndTimeRef.current = et;
    await setIntervalEndTime(et);
    await activateKeepAwakeAsync(WAKE_TAG);
    isIntervalRunningRef.current = true;
    setIsIntervalRunning(true);
    setIntervalRemaining(durationSec);
    startIntervalCountdown();
  }

  function startIntervalCountdown() {
    if (intervalTimerRef.current) clearInterval(intervalTimerRef.current);
    intervalTimerRef.current = setInterval(() => {
      const rem = Math.round((intervalEndTimeRef.current - Date.now()) / 1000);
      if (rem <= 0) { setIntervalRemaining(0); handleIntervalEnd(); }
      else setIntervalRemaining(rem);
    }, 500);
  }

  async function handleIntervalEnd() {
    if (isIntervalEndingRef.current) return;
    isIntervalEndingRef.current = true;
    if (intervalTimerRef.current) { clearInterval(intervalTimerRef.current); intervalTimerRef.current = null; }
    await clearIntervalEndTime();
    deactivateKeepAwake(WAKE_TAG);
    isIntervalRunningRef.current = false;
    setIsIntervalRunning(false);
    isIntervalEndingRef.current = false;
    setRemaining(settingsRef.current.initialSeconds);
    Vibration.vibrate([0, 300, 200, 300]);
  }

  async function stopIntervalTimer() {
    if (intervalTimerRef.current) { clearInterval(intervalTimerRef.current); intervalTimerRef.current = null; }
    await clearIntervalEndTime();
    deactivateKeepAwake(WAKE_TAG);
    isIntervalRunningRef.current = false;
    setIsIntervalRunning(false);
    setIntervalRemaining(0);
    setRemaining(settingsRef.current.initialSeconds);
  }

  // ---- 表示ロジック ----
  const lock = settings.lockMode;
  const warningThreshold = settings.warningSeconds;
  const isWarning = isRunning && remaining > 0 && remaining <= warningThreshold;

  // 状態変化を VoiceOver にアナウンス
  const prevIsWarningRef = useRef(false);
  const prevIsIntervalRunningRef = useRef(false);
  useEffect(() => {
    if (isWarning && !prevIsWarningRef.current) {
      AccessibilityInfo.announceForAccessibility('残り時間がまもなく終了します');
    }
    prevIsWarningRef.current = isWarning;
  }, [isWarning]);
  useEffect(() => {
    if (isIntervalRunning && !prevIsIntervalRunningRef.current) {
      AccessibilityInfo.announceForAccessibility('インターバル開始。次のスタートまでお待ちください');
    } else if (!isIntervalRunning && prevIsIntervalRunningRef.current) {
      AccessibilityInfo.announceForAccessibility('インターバル終了。スタート可能です');
    }
    prevIsIntervalRunningRef.current = isIntervalRunning;
  }, [isIntervalRunning]);

  const bgColor = isIntervalRunning ? '#FFF8DC'
    : isWarning ? '#8B0000'
    : '#111111';
  const onLight = isIntervalRunning;
  const textColor = onLight ? '#333' : '#fff';
  const subColor = onLight ? '#666' : '#aaa';
  const qs = settings.quickAdjustSeconds;

  const showAdjustButtons = !lock && !isIntervalRunning;
  const showReset = !lock && !isIntervalRunning;

  const baseFontSize = isLandscape ? 120 : 81;
  // ロック中カウントダウン時（ボタンなし）は1.3倍。adjustsFontSizeToFit で幅を超えたら自動縮小
  const timerFontSize = (lock && isRunning) ? Math.round(baseFontSize * 1.3) : baseFontSize;

  const displaySec = isIntervalRunning ? intervalRemaining : remaining;
  const timerA11yLabel = `${isIntervalRunning ? 'インターバル残り' : '残り時間'} ${fmtSpeech(displaySec)}`;

  const timerArea = (
    <View style={styles.timerWrap}>
      {/* タイマーテキストのみ flex で中央固定。他ラベルは absolute で重ねる */}
      <Text
        style={[styles.timerText, {
          color: isIntervalRunning ? '#333' : textColor,
          fontSize: timerFontSize,
        }]}
        adjustsFontSizeToFit
        numberOfLines={1}
        accessibilityLabel={timerA11yLabel}
        accessibilityRole="text"
      >
        {fmt(displaySec)}
      </Text>

      {/* 上部ラベル: absolute なのでタイマー位置に影響しない */}
      {(isRunning || isIntervalRunning || apiError) && (
        <Text style={[styles.timerLabelTop, {
          color: isIntervalRunning ? '#B8860B' : subColor,
        }]} numberOfLines={1}>
          {isIntervalRunning ? 'インターバル中' : isRunning ? actionRunningLabel(settings.startAction) : ''}
          {apiError && (
            <Text style={styles.errorLabel}>
              {(isRunning || isIntervalRunning) ? '  ' : ''}⚠ {apiError}
            </Text>
          )}
        </Text>
      )}

      {/* 下部ラベル: absolute なのでタイマー位置に影響しない */}
      {(isWarning || (lock && isRunning) || isIntervalRunning) && (
        <Text style={[styles.timerLabelBottom, {
          color: isWarning ? '#FFCDD2'
            : isIntervalRunning ? '#888'
            : subColor,
        }]}>
          {isWarning ? 'まもなく終了'
            : isIntervalRunning ? '次のスタートまでお待ちください'
            : '設定からロックを解除すると停止できます'}
        </Text>
      )}
    </View>
  );

  // 横向き用メインボタン（停止 / スタート / インターバル中グレー）
  const mainButton = (
    <>
      {isRunning && !lock && (
        <TouchableOpacity
          style={[styles.mainBtn, { backgroundColor: '#c0392b', width: 110, height: 110, borderRadius: 55 }]}
          onPress={handleStop}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="停止"
          accessibilityHint="タイマーを停止して機器をオフにします"
        >
          <Text style={[styles.mainBtnText, { fontSize: 20 }]}>停止</Text>
        </TouchableOpacity>
      )}
      {!isRunning && !isIntervalRunning && (
        <TouchableOpacity
          style={[styles.mainBtn, { backgroundColor: '#27ae60', width: 110, height: 110, borderRadius: 55 }]}
          onPress={handleStart}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="スタート"
          accessibilityHint="タイマーを開始して機器をオンにします"
        >
          <Text style={[styles.mainBtnText, { fontSize: 20 }]}>スタート</Text>
        </TouchableOpacity>
      )}
      {isIntervalRunning && !lock && (
        <TouchableOpacity
          style={[styles.mainBtn, { backgroundColor: '#555', width: 110, height: 110, borderRadius: 55 }]}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel="スタート（待機中）"
          accessibilityState={{ disabled: true }}
          accessibilityHint="インターバル終了までお待ちください"
        >
          <Text style={[styles.mainBtnText, { fontSize: 20 }]}>スタート</Text>
        </TouchableOpacity>
      )}
    </>
  );

  // 縦向きボタンエリア
  const portraitButtonArea = (
    <>
      {showAdjustButtons && (
        <View style={styles.row}>
          <TouchableOpacity
            style={styles.quickBtn}
            onPress={() => adjust(-qs)}
            accessibilityRole="button"
            accessibilityLabel={`${formatHMSJapanese(qs)}減らす`}
          >
            <Text style={styles.quickBtnText}>－{formatHMSJapanese(qs)}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickBtn}
            onPress={() => adjust(qs)}
            accessibilityRole="button"
            accessibilityLabel={`${formatHMSJapanese(qs)}追加`}
          >
            <Text style={styles.quickBtnText}>＋{formatHMSJapanese(qs)}</Text>
          </TouchableOpacity>
        </View>
      )}
      {showAdjustButtons && (
        <View style={styles.row}>
          {FINE_ADJUST_BUTTONS.map(({ label, a11y, delta }) => (
            <TouchableOpacity
              key={label}
              style={styles.fineBtn}
              onPress={() => adjust(delta)}
              hitSlop={FINE_HITSLOP}
              accessibilityRole="button"
              accessibilityLabel={a11y}
            >
              <Text style={styles.fineBtnText}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <View style={styles.buttonsRow}>
        {showReset && (
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={handleReset}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="リセット"
            accessibilityHint="タイマーを初期時間に戻します"
          >
            <Text style={styles.resetBtnIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">↺</Text>
            <Text style={styles.resetBtnLabel} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">リセット</Text>
          </TouchableOpacity>
        )}
        {isRunning && !lock && (
          <TouchableOpacity
            style={[styles.mainBtn, { backgroundColor: '#c0392b' }]}
            onPress={handleStop}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="停止"
            accessibilityHint="タイマーを停止して機器をオフにします"
          >
            <Text style={styles.mainBtnText}>停止</Text>
          </TouchableOpacity>
        )}
        {!isRunning && !isIntervalRunning && (
          <TouchableOpacity
            style={[styles.mainBtn, { backgroundColor: '#27ae60' }]}
            onPress={handleStart}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="スタート"
            accessibilityHint="タイマーを開始して機器をオンにします"
          >
            <Text style={styles.mainBtnText}>スタート</Text>
          </TouchableOpacity>
        )}
        {isIntervalRunning && !lock && (
          <TouchableOpacity
            style={[styles.mainBtn, { backgroundColor: '#555' }]}
            activeOpacity={1}
            accessibilityRole="button"
            accessibilityLabel="スタート（待機中）"
            accessibilityState={{ disabled: true }}
            accessibilityHint="インターバル終了までお待ちください"
          >
            <Text style={styles.mainBtnText}>スタート</Text>
          </TouchableOpacity>
        )}
      </View>
    </>
  );

  // 横向きボタンエリア：下段左＝調整ボタン、下段右＝メインボタン
  const landscapeButtonArea = (
    <View style={styles.landscapeBottom}>
      <View style={styles.landscapeAdjust}>
        {showAdjustButtons && (
          <>
            <View style={[styles.row, styles.rowCompact]}>
              <TouchableOpacity
                style={[styles.quickBtn, styles.quickBtnCompact]}
                onPress={() => adjust(-qs)}
                accessibilityRole="button"
                accessibilityLabel={`${formatHMSJapanese(qs)}減らす`}
              >
                <Text style={[styles.quickBtnText, styles.quickBtnTextCompact]}>－{formatHMSJapanese(qs)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.quickBtn, styles.quickBtnCompact]}
                onPress={() => adjust(qs)}
                accessibilityRole="button"
                accessibilityLabel={`${formatHMSJapanese(qs)}追加`}
              >
                <Text style={[styles.quickBtnText, styles.quickBtnTextCompact]}>＋{formatHMSJapanese(qs)}</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.row, { marginBottom: 0 }]}>
              {FINE_ADJUST_BUTTONS.map(({ label, a11y, delta }) => (
                <TouchableOpacity
                  key={label}
                  style={[styles.fineBtn, styles.fineBtnCompact]}
                  onPress={() => adjust(delta)}
                  hitSlop={FINE_HITSLOP}
                  accessibilityRole="button"
                  accessibilityLabel={a11y}
                >
                  <Text style={[styles.fineBtnText, styles.fineBtnTextCompact]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}
      </View>
      <View style={styles.landscapeButtons}>
        {showReset && (
          <TouchableOpacity
            style={[styles.resetBtn, { width: 76, height: 76, borderRadius: 38 }]}
            onPress={handleReset}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="リセット"
            accessibilityHint="タイマーを初期時間に戻します"
          >
            <Text style={[styles.resetBtnIcon, { fontSize: 22 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">↺</Text>
            <Text style={[styles.resetBtnLabel, { fontSize: 10 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">リセット</Text>
          </TouchableOpacity>
        )}
        {mainButton}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: bgColor }]}>
      <StatusBar style={onLight ? 'dark' : 'light'} backgroundColor={bgColor} />

      <View style={styles.header}>
        <Text
          style={[styles.appTitle, { color: textColor }]}
          accessibilityRole="header"
        >
          BotTimer
        </Text>
        <View style={styles.headerRight}>
          {settings.demoMode && (
            <View style={styles.demoBadge} accessible accessibilityLabel="デモモード ON">
              <Text style={styles.demoBadgeText}>DEMO</Text>
            </View>
          )}
          <TouchableOpacity
            onPress={onOpenSettings}
            accessibilityRole="button"
            accessibilityLabel={updateAvailable ? '設定。新しい版があります' : '設定'}
            accessibilityHint="設定画面を開きます"
          >
            <Text style={[styles.settingsBtn, { color: onLight ? '#0077cc' : '#4FC3F7' }]}>
              設定{updateAvailable && <Text style={styles.updateDot}> ●</Text>}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 通知不許可時のみ警告バーを表示（タイマー作動中に限る） */}
      {notifPermission === 'denied' && isRunning && (
        <View style={styles.notifNoticeBar}>
          <Text style={styles.notifNoticeText}>
            通知が無効です。アプリを開いたままお使いください。
          </Text>
        </View>
      )}

      {/* 終了の操作の失敗。ロック中でも、もう一度送れる */}
      {(endFailure || retrying) && (
        <View style={styles.failBar} accessibilityLiveRegion="assertive">
          <Text style={styles.failTitle}>
            {endFailure ? pendingTitle(endFailure.pending.action) : '機器の操作をやり直しています…'}
          </Text>
          {endFailure && (
            <>
              <Text style={styles.failText}>
                {endFailure.kind ? failureMessage(endFailure.kind) : '前回の操作の結果を確かめられませんでした。'}
                {'機器を目で確かめてください。'}
              </Text>
              <View style={styles.failButtons}>
                <TouchableOpacity style={styles.failBtn} onPress={handleRetryEnd} accessibilityRole="button">
                  <Text style={styles.failBtnText}>{endFailure.pending.action === 'off' ? 'もう一度切る' : 'もう一度入れる'}</Text>
                </TouchableOpacity>
                {!lock && (
                  <TouchableOpacity style={styles.failClose} onPress={handleDismissEnd} accessibilityRole="button">
                    <Text style={styles.failCloseText}>確かめたので閉じる</Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          )}
        </View>
      )}

      {timerArea}
      {isLandscape ? landscapeButtonArea : portraitButtonArea}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8,
  },
  appTitle: { fontSize: 20, fontWeight: 'bold' },
  settingsBtn: { fontSize: 16 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  demoBadge: {
    backgroundColor: '#FFB74D',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  demoBadgeText: {
    color: '#1a1a1a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },

  timerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  timerText: {
    fontSize: 76, fontWeight: '300', letterSpacing: 4,
    fontVariant: ['tabular-nums'],
  },
  timerLabelTop: {
    position: 'absolute',
    top: 24,
    left: 0, right: 0,
    textAlign: 'center',
    fontSize: 16, letterSpacing: 2,
  },
  errorLabel: {
    color: '#FF6B6B',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },
  timerLabelBottom: {
    position: 'absolute',
    bottom: 24,
    left: 0, right: 0,
    textAlign: 'center',
    fontSize: 13,
    paddingHorizontal: 24,
  },

  row: {
    flexDirection: 'row', justifyContent: 'center', gap: 10,
    marginBottom: 14, paddingHorizontal: 16,
  },
  rowCompact: { marginBottom: 8 },

  quickBtn: {
    backgroundColor: '#2a2a2a', borderRadius: 12,
    paddingVertical: 14, paddingHorizontal: 20, minWidth: 120, alignItems: 'center',
  },
  quickBtnCompact: { paddingVertical: 10, paddingHorizontal: 14, minWidth: 90 },
  quickBtnText: { color: '#fff', fontSize: 20, fontWeight: '600' },
  quickBtnTextCompact: { fontSize: 16 },

  fineBtn: {
    backgroundColor: '#1e1e1e', borderRadius: 8,
    paddingVertical: 10, paddingHorizontal: 8, minWidth: 62, alignItems: 'center',
  },
  fineBtnCompact: { paddingVertical: 7, paddingHorizontal: 6, minWidth: 52 },
  fineBtnText: { color: '#aaa', fontSize: 13 },
  fineBtnTextCompact: { fontSize: 11 },

  buttonsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 24, marginVertical: 28,
  },
  buttonsRowCompact: { marginVertical: 12, gap: 16 },

  resetBtn: {
    width: 100, height: 100, borderRadius: 50, backgroundColor: '#333',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 6, elevation: 6,
  },
  resetBtnIcon: { color: '#fff', fontSize: 28 },
  resetBtnLabel: { color: '#aaa', fontSize: 12, marginTop: 2 },

  mainBtn: {
    width: 150, height: 150, borderRadius: 75,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4, shadowRadius: 10, elevation: 10,
  },
  mainBtnText: { color: '#fff', fontSize: 26, fontWeight: 'bold' },

  landscapeBottom: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 8,
  },
  landscapeAdjust: {
    flex: 1,
    justifyContent: 'center',
  },
  landscapeButtons: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },

  updateDot: { color: '#FF6B6B', fontSize: 12 },
  failBar: {
    backgroundColor: '#B71C1C', borderRadius: 12,
    marginHorizontal: 16, marginBottom: 4, padding: 14, gap: 8,
  },
  failTitle: { color: '#fff', fontSize: 17, fontWeight: 'bold' },
  failText: { color: '#fff', fontSize: 14, lineHeight: 20 },
  failButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  failBtn: { backgroundColor: '#fff', borderRadius: 10, minHeight: 48, paddingHorizontal: 20, justifyContent: 'center' },
  failBtnText: { color: '#B71C1C', fontSize: 16, fontWeight: 'bold' },
  failClose: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' },
  failCloseText: { color: '#fff', fontSize: 14, textDecorationLine: 'underline' },
  notifNoticeBar: {
    backgroundColor: 'rgba(255, 165, 0, 0.15)',
    borderColor: 'rgba(255, 165, 0, 0.5)',
    borderWidth: 1,
    borderRadius: 8,
    marginHorizontal: 16,
    marginBottom: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  notifNoticeText: {
    color: '#FFB74D',
    fontSize: 12,
    textAlign: 'center',
  },
});
