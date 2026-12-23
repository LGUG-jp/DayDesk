# 初回ウェルカム画面の配信用派生素材

原本は [Muse制作・検品済み素材](../../docs/design/piyochiku/growth/README.md) に変更せず保管。
実行時は `js/welcome-model.js` の素材台帳から必要時（モーダル表示時）だけ相対パスで読み込みます。
OS の動きを減らす設定（`prefers-reduced-motion: reduce`）やアニメーション読込失敗時は静止画へ切り替え、静止画も読めない場合は既存の通常ぴよちく（`assets/icons/mascot-pencil.png`）へフォールバックします。
新規の外部通信・実行時依存はありません。

全素材を透過 320×320px へ Lanczos で縮小し、透過キャンバスの余白を切り詰めずアニメーションと静止画の構図を維持しました。
アニメーションは元の全 48 フレーム・各 42ms（1周 2,016ms、無限ループ `loop=0`）を維持しています。
WebP は Pillow/libwebp のアニメーション `quality=80 / method=4 / minimize_size=True / allow_mixed=True`、静止画 `quality=88 / method=6` で生成しました。

| 用途 | 原本ファイル | 原本容量 (bytes) | 配信用ファイル | 配信用容量 (bytes) | 削減率 |
|---|---|---:|---|---:|---:|
| 初回ウェルカム（アニメーション） | `docs/design/piyochiku/growth/wave.webp` | 2,335,188 | `piyochiku-wave.webp` | 470,038 | 79.9% |
| 初回ウェルカム（静止画・代替表示） | `docs/design/piyochiku/growth/wave.png` | 286,716 | `piyochiku-wave-still.webp` | 14,154 | 95.1% |

合計 2,621,904 → 484,192 bytes（約 81.5% 削減）。
320×320px を採用した理由は、ウェルカムモーダルでの表示寸法（概ね 124〜140px）と高 DPI（2x）表示の両立のためです。
すべてのフレームについてデコード・寸法（320×320px）・フレーム時間（42ms×48）・透過（アルファ値 0〜255）を確認済みです。
