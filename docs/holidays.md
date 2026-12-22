# 同梱の日本の祝日

出典：内閣府「[国民の祝日について](https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html)」の [祝日・休日CSV](https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv)。[公共データ利用規約第1.0版](https://www.digital.go.jp/resources/open_data/public_data_license_v1.0) に基づき、TaskPalette が日付・名称を抽出、ISO日付に正規化して整列し、JavaScriptに変換したもの。内閣府によるアプリの推奨・保証を意味しない。

取得・変換：2026-12-22。収録：1955～2027年、1,067日。振替休日・国民の休日は原典に載る「休日」を含めてそのまま取り込む。未公表年を計算で補わない。「表示設定」でも範囲・件数・取得日を確認できる。

## 更新（保守時のみ）

1. 原典ページで公表済みの収録期間を確認し、公式CSVを手元に保存する。実行中のアプリは外部通信しない。
2. CSVの行数（ヘッダーと空行を除く）、年別件数・先頭末尾と直近2年を確認し、前版との差分（削除・名称変更・新年の休日）を原典と突き合わせる。件数だけで抜けを推定しない。
3. 下記は現行データの例。次回は実際に確認した範囲・件数・取得日に変更する。Node.js 22以上（フルICU版）の標準APIのみを使用し、npmパッケージのインストールは不要。更新は検証完了後に出力する。
   ```sh
   node scripts/update-holidays.cjs /path/to/syukujitsu.csv --first 1955 --last 2027 --count 1067 --retrieved 2026-12-22
   node --test tests/holiday-import.cjs tests/routines.cjs
   ```
4. 出来上がりの `assets/holidays/japan.js`、本文の期間・件数・取得日・変換日・該当テストをレビューして一緒に更新する。通常利用に変換ツールも他リポジトリも不要。
5. 更新後にアプリを開き直すと未消化分・将来分を新しい辞書で判定する。完了を記録した時点のイベントは書き換えない。

変換時にCP932/UTF-8、ヘッダー、列数、暦日、名称、重複、年の連続・件数を検証する。同梱時の件数・並びと偶発的な破損を検出する照合値も起動時に検証する（電子署名ではない）。範囲外・未読・不整合は「祝日なし」とせず、祝日を対象とした調整を未確定として元の指定日に表示する。土日のみの場合は祝日辞書不要。

参考：共創アプリBOXの `assets/data/holidays/{holidays.js,NOTICE.txt}`、`assets/core/appbox-holidays-validator.js`、`apps/deadlinecalc/{maintenance.js,data-validation.js}`。実行時には参照しない。
