# BotTimer

**BotTimer** は SwitchBot 機器をタイマーで ON/OFF 制御できる非公式コンパニオンアプリです。

> This app is not affiliated with or endorsed by SwitchBot Inc.  
> SwitchBot is a trademark of SwitchBot Inc.

---

## ダウンロード / Download

| プラットフォーム | リンク |
|---|---|
| iOS (App Store) | [App Store で入手](https://apps.apple.com/jp/app/bottimer/id6773779764) |
| Android (APK) | [ダウンロードページ](https://nnakimasa.github.io/BotTimer/) |

---

## スクリーンショット

<p align="center">
  <img src="assets/screenshots/iphone-67-01-main.png" width="18%" alt="メイン画面" />
  <img src="assets/screenshots/iphone-67-02-settings.png" width="18%" alt="設定画面" />
  <img src="assets/screenshots/iphone-67-03-picker.png" width="18%" alt="時間設定" />
  <img src="assets/screenshots/iphone-67-04-running.png" width="18%" alt="タイマー動作中" />
  <img src="assets/screenshots/iphone-67-05-lockmode.png" width="18%" alt="ロックモード" />
</p>

---

## 主な機能

- SwitchBot 機器（プラグミニ等）を指定時間後に ON/OFF
- 時間になったことを知らせる通知（機器を切るには、アプリを画面に表示したままにしてください）
- 切る操作に失敗したら、やり直して知らせる（1.1.0 から）
- ロックモード：途中の停止と時間の変更を防ぐ（終わった後、次に使えるまでの間隔も決められる）
- デモモード：SwitchBot 機器なしで動きを試せる
- 縦・横画面対応

---

## 必要なもの

- SwitchBot 機器（例：プラグミニ）
- SwitchBot アプリの API トークンとシークレットキー

API トークンの取得方法は[サポートページ](https://nnakimasa.github.io/bottimer-privacy/support.html)をご覧ください。

---

## 開発者向け

### 技術スタック

- [Expo SDK 54](https://expo.dev/) + React Native
- TypeScript
- EAS Build

### セットアップ

```bash
git clone https://github.com/nnakimasa/BotTimer.git
cd BotTimer
npm install
npx expo start
```

### 試験

```bash
npm run typecheck
npm test
```

画面の自動試験（`e2e/`）は GitHub Actions で、試験用の枝（`ci/`）に送ったときだけ動きます。SwitchBot の返事は偽物です。

### 鍵の置き場所

このリポジトリに、署名の鍵や API トークンは入れません。

### APK / IPA ビルド

```bash
# Android APK
eas build --platform android --profile preview

# iOS Ad Hoc build for testing (requires Apple Developer account)
eas build --platform ios --profile preview

# Note: Production App Store build uses --profile production (maintainer only)
```

---

## リンク

- [ライセンス](./LICENSE)
- [サポート・お問い合わせ](https://nnakimasa.github.io/bottimer-privacy/support.html)
- [プライバシーポリシー](https://nnakimasa.github.io/bottimer-privacy/)
- [Android ダウンロードページ](https://nnakimasa.github.io/BotTimer/)
- [セキュリティポリシー](./SECURITY.md)
