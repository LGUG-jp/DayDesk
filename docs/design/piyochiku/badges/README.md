# ぴよちく称号図鑑の設計案と素材

[Issue #14](https://github.com/LGUG-jp/TaskPalette/issues/14) の検討資料。通常85枠＋隠し15枠のうち、条件案98件、保留2枠。検品済みの画像は48種類。番号は作業用で、画像の割り当ては仮案。空欄（—）は画像未割り当て。

## 判定方針案

- 累計完了は通常タスクとルーチンの合計を想定。重さ別の対象範囲、利用日・月の数え方は実装前に #16 と照合する。同一ルーチンの判定には名前でなくIDを使う。
- 初回獲得日を記録し、同じ称号は一度だけ付与。過去の記録で確認できない達成は推測しない。復元による二重付与を防ぐ。獲得後は取消時も保持し、称号自体には経験値を付けない案。
- 隠し称号はアプリ上で獲得まで名称・条件を伏せる。088・091は333件・7,777件の枠をクリスマスの案に振り替えた仮番号。12月24〜26日は各日独立で判定する案。
- 097・099の代替条件と100の前提を決めてから実装する。レア出現回数や自作の一言の表示など、判定に必要な履歴の有無を確認する。

## 素材の扱い

Vol.01〜03の各16種類。ぴよちくの透過原画をMuseが分割・整形したもの。256×256px、最大辺232px、余白12px以上。表の画像はロスレスWebP、素材名のリンクは同名の透過PNG。素材名は画像ID候補。現時点では設計資料のためアプリ本体や配布物には追加しない。


## はじめての操作

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 001 | たまごからこんにちは | 初起動 | <img src="webp/egg.webp" width="48" alt="egg"> | [egg](png/egg.png) |
| 002 | 未来の仕事人 | タスクを初登録 | <img src="webp/pencil.webp" width="48" alt="pencil"> | [pencil](png/pencil.png) |
| 003 | はじめの一歩 | タスクを初完了 | <img src="webp/checklist.webp" width="48" alt="checklist"> | [checklist](png/checklist.png) |
| 004 | 習慣のたまご | ルーチンを初登録 | — | — |
| 005 | くりかえし上手 | ルーチンを初完了 | — | — |
| 006 | ひらめきの瞬間 | 付箋メモを初保存 | — | — |
| 007 | 未来への約束 | カウントダウンを初登録 | <img src="webp/clock.webp" width="48" alt="clock"> | [clock](png/clock.png) |
| 008 | 備えあれば憂いなし | JSONを初めて書き出す | — | — |
| 009 | 自分だけの一言 | 今日の一言を初追加 | <img src="webp/letter.webp" width="48" alt="letter"> | [letter](png/letter.png) |
| 010 | ひよこ卒業試験 | 001〜009を全獲得 | — | — |

## 累計完了・重さ

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 011 | 三歩前進 | 累計3件完了 | <img src="webp/flag.webp" width="48" alt="flag"> | [flag](png/flag.png) |
| 012 | 小さな成功者 | 累計10件完了 | <img src="webp/medal.webp" width="48" alt="medal"> | [medal](png/medal.png) |
| 013 | 駆け出し仕事人 | 累計25件完了 | <img src="webp/briefcase.webp" width="48" alt="briefcase"> | [briefcase](png/briefcase.png) |
| 014 | 頼れるひよこ | 累計50件完了 | <img src="webp/laptop.webp" width="48" alt="laptop"> | [laptop](png/laptop.png) |
| 015 | 百戦錬磨 | 累計100件完了 | <img src="webp/helmet.webp" width="48" alt="helmet"> | [helmet](png/helmet.png) |
| 016 | 仕事の波に乗る者 | 累計200件完了 | — | — |
| 017 | タスクハンター | 累計300件完了 | <img src="webp/target.webp" width="48" alt="target"> | [target](png/target.png) |
| 018 | 五百の足跡 | 累計500件完了 | — | — |
| 019 | 千件突破の仕事人 | 累計1,000件完了 | <img src="webp/trophy.webp" width="48" alt="trophy"> | [trophy](png/trophy.png) |
| 020 | タスクマイスター | 累計2,000件完了 | — | — |
| 021 | 三千世界の仕事人 | 累計3,000件完了 | — | — |
| 022 | 万事解決 | 累計10,000件完了 | — | — |
| 023 | 軽やかな足取り | ライト10件完了 | — | — |
| 024 | 小さなことからコツコツと | ライト100件完了 | — | — |
| 025 | 堅実な仕事人 | ミドル50件完了 | — | — |
| 026 | 安定感のかたまり | ミドル300件完了 | — | — |
| 027 | 力持ちひよこ | ヘビー10件完了 | <img src="webp/dumbbell.webp" width="48" alt="dumbbell"> | [dumbbell](png/dumbbell.png) |
| 028 | 重責を担う者 | ヘビー100件完了 | — | — |
| 029 | 大仕事を成し遂げし者 | 超ヘビーを初完了 | <img src="webp/headband.webp" width="48" alt="headband"> | [headband](png/headband.png) |
| 030 | 巨大任務の征服者 | 超ヘビー50件完了 | — | — |

## ルーチン

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 031 | 三度目の正直 | ルーチン累計3回完了 | — | — |
| 032 | 日々の積み重ね | ルーチン累計10回完了 | <img src="webp/stamp.webp" width="48" alt="stamp"> | [stamp](png/stamp.png) |
| 033 | 習慣の芽生え | ルーチン累計30回完了 | <img src="webp/sprout.webp" width="48" alt="sprout"> | [sprout](png/sprout.png) |
| 034 | 習慣の園芸家 | ルーチン累計50回完了 | <img src="webp/sunflower.webp" width="48" alt="sunflower"> | [sunflower](png/sunflower.png) |
| 035 | 継続は力なり | ルーチン累計100回完了 | — | — |
| 036 | 習慣の達人 | ルーチン累計300回完了 | — | — |
| 037 | ルーチンマスター | ルーチン累計1,000回完了 | — | — |
| 038 | 永久機関 | ルーチン累計3,000回完了 | — | — |
| 039 | いつものお仕事 | 同一ルーチン10回完了 | — | — |
| 040 | 阿吽の呼吸 | 同一ルーチン50回完了 | — | — |
| 041 | もはや一心同体 | 同一ルーチン200回完了 | — | — |
| 042 | 一週間のリズム | 週次ルーチン10回完了 | — | — |
| 043 | 月をまたぐ者 | 月次ルーチン12回完了 | <img src="webp/moon.webp" width="48" alt="moon"> | [moon](png/moon.png) |
| 044 | 季節の仕事人 | 四半期・半期ルーチン合計4回完了 | <img src="webp/maple.webp" width="48" alt="maple"> | [maple](png/maple.png) |
| 045 | 年に一度の大仕事 | 年次ルーチンを初完了 | — | — |

## 利用日数・期間

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 046 | また会えたね | 累計2日利用 | <img src="webp/sunrise.webp" width="48" alt="sunrise"> | [sunrise](png/sunrise.png) |
| 047 | 三日坊主を超えて | 累計4日利用 | — | — |
| 048 | 顔なじみ | 累計10日利用 | — | — |
| 049 | ぴよちくのお友達 | 累計20日利用 | — | — |
| 050 | すっかり常連さん | 累計30日利用 | — | — |
| 051 | 手帳のある暮らし | 累計50日利用 | <img src="webp/notebook.webp" width="48" alt="notebook"> | [notebook](png/notebook.png) |
| 052 | 百日の相棒 | 累計100日利用 | — | — |
| 053 | いつもそばに | 累計150日利用 | — | — |
| 054 | なくてはならない存在 | 累計200日利用 | — | — |
| 055 | ぴよちくの大親友 | 累計300日利用 | <img src="webp/heart.webp" width="48" alt="heart"> | [heart](png/heart.png) |
| 056 | 五百日の絆 | 累計500日利用 | — | — |
| 057 | 千日物語 | 累計1,000日利用 | — | — |
| 058 | 季節を越えて | 異なる3か月で利用 | <img src="webp/sakura.webp" width="48" alt="sakura"> | [sakura](png/sakura.png) |
| 059 | 四季折々 | 異なる12か月で利用 | <img src="webp/snowman.webp" width="48" alt="snowman"> | [snowman](png/snowman.png) |
| 060 | ずっと一緒 | 初利用の3周年以降に利用 | — | — |

## 機能の活用

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 061 | 整理整頓 | タスクを初めて並べ替える | <img src="webp/puzzle.webp" width="48" alt="puzzle"> | [puzzle](png/puzzle.png) |
| 062 | 明日の自分に託す | 「今日はしない」を初使用 | <img src="webp/hourglass.webp" width="48" alt="hourglass"> | [hourglass](png/hourglass.png) |
| 063 | ちょっとひと休み | タスクを初めて保留にする | <img src="webp/coffee.webp" width="48" alt="coffee"> | [coffee](png/coffee.png) |
| 064 | メモ魔 | 異なる10日で付箋メモを編集 | <img src="webp/sticky-notes.webp" width="48" alt="sticky-notes"> | [sticky-notes](png/sticky-notes.png) |
| 065 | ひらめきの泉 | 異なる50日で付箋メモを編集 | <img src="webp/lightning.webp" width="48" alt="lightning"> | [lightning](png/lightning.png) |
| 066 | 予定の案内人 | カウントダウンを累計10件登録 | <img src="webp/calendar.webp" width="48" alt="calendar"> | [calendar](png/calendar.png) |
| 067 | 未来の設計者 | カウントダウンを累計50件登録 | <img src="webp/map.webp" width="48" alt="map"> | [map](png/map.png) |
| 068 | 用意周到 | 異なる5日でバックアップ | — | — |
| 069 | データの守護者 | 異なる30日でバックアップ | <img src="webp/key.webp" width="48" alt="key"> | [key](png/key.png) |
| 070 | 手帳の魔術師 | 061〜069を全獲得 | — | — |

## 同日達成・レベル

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 071 | 今日もいい調子 | 同日3件完了 | — | — |
| 072 | 充実した一日 | 同日5件完了 | <img src="webp/cracker.webp" width="48" alt="cracker"> | [cracker](png/cracker.png) |
| 073 | 絶好調！ | 同日10件完了 | — | — |
| 074 | 仕事の波に乗った日 | 同日15件完了 | <img src="webp/rocket.webp" width="48" alt="rocket"> | [rocket](png/rocket.png) |
| 075 | オールラウンダー | 同日に4種類の重さをすべて完了 | — | — |
| 076 | 成長の証 | Lv.10到達 | — | — |
| 077 | 立派になりました | Lv.30到達 | — | — |
| 078 | 王冠の持ち主 | Lv.50到達 | <img src="webp/king.webp" width="48" alt="king"> | [king](png/king.png) |
| 079 | 伝説への道 | Lv.90到達 | — | — |
| 080 | 神の領域 | Lv.100到達 | — | — |

## カスタマイズ

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 081 | 今日の名言 | 自分で追加した一言が初めて日替わり表示される | <img src="webp/megaphone.webp" width="48" alt="megaphone"> | [megaphone](png/megaphone.png) |
| 082 | 言葉の収集家 | 自分の一言を累計10件追加 | — | — |
| 083 | 小さな名言集 | 自分の一言を累計30件追加 | — | — |
| 084 | 彩りの手帳 | カウントダウンで異なる10種類のアイコンを使用 | — | — |
| 085 | パレットの魔法使い | カウントダウンで異なる30種類のアイコンを使用 | — | — |

## 隠し称号（ネタバレを含む）

| No. | 称号案 | 条件案 | 画像 | 素材名 |
| --- | --- | --- | --- | --- |
| 086 | ゾロ目の予感 | 累計111件完了 | <img src="webp/magnifier.webp" width="48" alt="magnifier"> | [magnifier](png/magnifier.png) |
| 087 | にゃんにゃんにゃん | 累計222件完了 | <img src="webp/cat.webp" width="48" alt="cat"> | [cat](png/cat.png) |
| 088 | 危機一髪 | 12月25日に利用 | <img src="webp/danger.webp" width="48" alt="danger"> | [danger](png/danger.png) |
| 089 | ラッキーセブン | 累計777件完了 | <img src="webp/lucky-777.webp" width="48" alt="lucky-777"> | [lucky-777](png/lucky-777.png) |
| 090 | ぴよちくフィーバー | 累計1,111件完了（🌈レジェンド） | <img src="webp/fever.webp" width="48" alt="fever"> | [fever](png/fever.png) |
| 091 | 生き延びたひよこ | 12月26日に利用 | <img src="webp/survivor.webp" width="48" alt="survivor"> | [survivor](png/survivor.png) |
| 092 | 金色の出会い | 黄金ぴよちく初出現 | <img src="webp/treasure.webp" width="48" alt="treasure"> | [treasure](png/treasure.png) |
| 093 | 伝説との遭遇 | 伝説ぴよちく初出現 | <img src="webp/rainbow.webp" width="48" alt="rainbow"> | [rainbow](png/rainbow.png) |
| 094 | 黄金コレクター | 黄金ぴよちく累計10回 | — | — |
| 095 | 奇跡を呼ぶ者 | 伝説ぴよちく累計5回 | <img src="webp/diamond.webp" width="48" alt="diamond"> | [diamond](png/diamond.png) |
| 096 | 月曜日の小さな奇跡 | 月曜日に黄金ぴよちく出現 | <img src="webp/clover.webp" width="48" alt="clover"> | [clover](png/clover.png) |
| 097 | 未定 | 旧うるう日枠・条件を再検討 | — | — |
| 098 | ぴよちくの誕生祭 | 12月24日に利用 | <img src="webp/birthday.webp" width="48" alt="birthday"> | [birthday](png/birthday.png) |
| 099 | 未定 | 同日レア重複の可否を確認するまで保留 | — | — |
| 100 | ぴよちくと歩んだ軌跡 | 他の99種類を全獲得 | <img src="webp/gift.webp" width="48" alt="gift"> | [gift](png/gift.png) |
