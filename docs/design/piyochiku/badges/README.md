# ぴよちく称号図鑑｜最終素材割り当て表

[Issue #14](https://github.com/LGUG-jp/TaskPalette/issues/14) の通常85・隠し15、全100称号に1種類ずつ割り当てた最終素材選定。全112種類を検品し、採用100・予備12に確定した。素材IDは称号番号とは独立させる。称号名・獲得条件はIssueを正とし、本表は設計資料（アプリ本体・配布物への組み込みは別PR）。

| 巻 | 採用 | 予備 | 合計 |
| --- | ---: | ---: | ---: |
| Vol.01 | 14 | 2 | 16 |
| Vol.02 | 15 | 1 | 16 |
| Vol.03 | 10 | 6 | 16 |
| Vol.04 | 16 | 0 | 16 |
| Vol.05 | 16 | 0 | 16 |
| Vol.06 | 16 | 0 | 16 |
| Vol.07 | 13 | 3 | 16 |
| **合計** | **100** | **12** | **112** |

## 最終選考

キャラの水彩の塗り・茶色の輪郭・頭の毛2本、白／暗背景の32・48・64px表示、条件との意味の一致、段階・系列での見分けやすさを確認。従来の制作指示を原則維持し、比較用4点を実物で見直した。

| No. | 旧候補 | 最終採用 | 理由 |
| --- | --- | --- | --- |
| 065 | <img src="webp/lightning.webp" width="48" alt="lightning"> [lightning](png/lightning.png) | <img src="webp/fountain.webp" width="48" alt="fountain"> [fountain](png/fountain.png) | 泉と電球で『ひらめきの泉』を直接表現。雷は勢いの印象が強い。 |
| 067 | <img src="webp/map.webp" width="48" alt="map"> [map](png/map.png) | <img src="webp/route.webp" width="48" alt="route"> [route](png/route.png) | 方眼の設計図とコンパスで未来の設計を表現。地図より計画性が伝わる。 |
| 081 | <img src="webp/megaphone.webp" width="48" alt="megaphone"> [megaphone](png/megaphone.png) | <img src="webp/quote-day.webp" width="48" alt="quote-day"> [quote-day](png/quote-day.png) | 引用符入りの吹き出しで名言を表現。メガホンは告知の印象。 |
| 090 | <img src="webp/fever.webp" width="48" alt="fever"> [fever](png/fever.png) | <img src="webp/dance.webp" width="48" alt="dance"> [dance](png/dance.png) | 虹色ミラーボールとサングラス・ダンスで、🌈の特別感とフィーバーらしさを両立。 |

既存の再配置（laptop 014→039、magnifier 086→068、treasure 092→094、rocket 074→073）は維持。033 sprout と035 tree は同じ成長モチーフで似ているが、表情や鉢・葉の描写で差があり、園芸・収穫の系列を優先して両方採用。図鑑では名称・条件も併記する。

## 素材仕様・検品

- Vol.01〜07 各16点、透過PNGとロスレスWebP各112点。256×256px、最大辺232px、外周余白12px以上、中央配置。
- 04〜07はMuse再納品版。11点の切り出し修正を比較確認し、その他53点が旧納品PNGと同一であることを確認。ZIP整合・寸法・余白・PNGとWebPの不透明/半透明表示画素・アルファの一致を確認済み。
- 予備も設計資料に保持する。実装時は採用100点のWebPのみ表示用に採用し、PNG原本・予備は配布対象にしない。アイコンの既定サイズは48pxを目安に実画面で調整。
- 称号番号に対応した判定IDは実装時に固定する。条件は #14 と照合し、保存イベント／取消・復元・レア出現・カスタム一言の履歴等は別途実装設計とテストを行う。097・099は代替条件（各月末のタスク完了、別日でも可の黄金・伝説両方の遭遇）を採用する前提。

## 初めての操作

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 001 | たまごからこんにちは | 初起動 | <img src="webp/egg.webp" width="48" alt="egg"> [egg](png/egg.png) | Vol.01 |
| 002 | 未来の仕事人 | タスクを初登録 | <img src="webp/pencil.webp" width="48" alt="pencil"> [pencil](png/pencil.png) | Vol.01 |
| 003 | はじめの一歩 | タスクを初完了 | <img src="webp/checklist.webp" width="48" alt="checklist"> [checklist](png/checklist.png) | Vol.01 |
| 004 | 習慣のたまご | ルーチンを初登録 | <img src="webp/loop-egg.webp" width="48" alt="loop-egg"> [loop-egg](png/loop-egg.png) | Vol.04 |
| 005 | くりかえし上手 | ルーチンを初完了 | <img src="webp/repeat.webp" width="48" alt="repeat"> [repeat](png/repeat.png) | Vol.04 |
| 006 | ひらめきの瞬間 | 付箋メモを初保存 | <img src="webp/idea.webp" width="48" alt="idea"> [idea](png/idea.png) | Vol.04 |
| 007 | 未来への約束 | カウントダウンを初登録 | <img src="webp/clock.webp" width="48" alt="clock"> [clock](png/clock.png) | Vol.01 |
| 008 | 備えあれば憂いなし | JSONを初めて書き出す | <img src="webp/backup.webp" width="48" alt="backup"> [backup](png/backup.png) | Vol.04 |
| 009 | 自分だけの一言 | 今日の一言を初追加 | <img src="webp/my-quote.webp" width="48" alt="my-quote"> [my-quote](png/my-quote.png) | Vol.04 |
| 010 | ひよこ卒業試験 | 001〜009を全獲得 | <img src="webp/graduate.webp" width="48" alt="graduate"> [graduate](png/graduate.png) | Vol.04 |

## 累計完了・重さ

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 011 | 三歩前進 | 累計3件完了 | <img src="webp/flag.webp" width="48" alt="flag"> [flag](png/flag.png) | Vol.02 |
| 012 | 小さな成功者 | 累計10件完了 | <img src="webp/medal.webp" width="48" alt="medal"> [medal](png/medal.png) | Vol.01 |
| 013 | 駆け出し仕事人 | 累計25件完了 | <img src="webp/briefcase.webp" width="48" alt="briefcase"> [briefcase](png/briefcase.png) | Vol.03 |
| 014 | 頼れるひよこ | 累計50件完了 | <img src="webp/helper.webp" width="48" alt="helper"> [helper](png/helper.png) | Vol.04 |
| 015 | 百戦錬磨 | 累計100件完了 | <img src="webp/helmet.webp" width="48" alt="helmet"> [helmet](png/helmet.png) | Vol.01 |
| 016 | 仕事の波に乗る者 | 累計200件完了 | <img src="webp/surf.webp" width="48" alt="surf"> [surf](png/surf.png) | Vol.04 |
| 017 | タスクハンター | 累計300件完了 | <img src="webp/target.webp" width="48" alt="target"> [target](png/target.png) | Vol.02 |
| 018 | 五百の足跡 | 累計500件完了 | <img src="webp/footprints.webp" width="48" alt="footprints"> [footprints](png/footprints.png) | Vol.04 |
| 019 | 千件突破の仕事人 | 累計1,000件完了 | <img src="webp/trophy.webp" width="48" alt="trophy"> [trophy](png/trophy.png) | Vol.02 |
| 020 | タスクマイスター | 累計2,000件完了 | <img src="webp/meister.webp" width="48" alt="meister"> [meister](png/meister.png) | Vol.04 |
| 021 | 三千世界の仕事人 | 累計3,000件完了 | <img src="webp/worlds.webp" width="48" alt="worlds"> [worlds](png/worlds.png) | Vol.04 |
| 022 | 万事解決 | 累計10,000件完了 | <img src="webp/solved.webp" width="48" alt="solved"> [solved](png/solved.png) | Vol.04 |
| 023 | 軽やかな足取り | ライト10件完了 | <img src="webp/feather.webp" width="48" alt="feather"> [feather](png/feather.png) | Vol.04 |
| 024 | 小さなことからコツコツと | ライト100件完了 | <img src="webp/bricks.webp" width="48" alt="bricks"> [bricks](png/bricks.png) | Vol.04 |
| 025 | 堅実な仕事人 | ミドル50件完了 | <img src="webp/ruler.webp" width="48" alt="ruler"> [ruler](png/ruler.png) | Vol.04 |
| 026 | 安定感のかたまり | ミドル300件完了 | <img src="webp/balance.webp" width="48" alt="balance"> [balance](png/balance.png) | Vol.04 |
| 027 | 力持ちひよこ | ヘビー10件完了 | <img src="webp/dumbbell.webp" width="48" alt="dumbbell"> [dumbbell](png/dumbbell.png) | Vol.01 |
| 028 | 重責を担う者 | ヘビー100件完了 | <img src="webp/burden.webp" width="48" alt="burden"> [burden](png/burden.png) | Vol.05 |
| 029 | 大仕事を成し遂げし者 | 超ヘビーを初完了 | <img src="webp/headband.webp" width="48" alt="headband"> [headband](png/headband.png) | Vol.03 |
| 030 | 巨大任務の征服者 | 超ヘビー50件完了 | <img src="webp/summit.webp" width="48" alt="summit"> [summit](png/summit.png) | Vol.05 |

## ルーチン

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 031 | 三度目の正直 | ルーチン累計3回完了 | <img src="webp/third.webp" width="48" alt="third"> [third](png/third.png) | Vol.05 |
| 032 | 日々の積み重ね | ルーチン累計10回完了 | <img src="webp/stamp.webp" width="48" alt="stamp"> [stamp](png/stamp.png) | Vol.03 |
| 033 | 習慣の芽生え | ルーチン累計30回完了 | <img src="webp/sprout.webp" width="48" alt="sprout"> [sprout](png/sprout.png) | Vol.01 |
| 034 | 習慣の園芸家 | ルーチン累計50回完了 | <img src="webp/sunflower.webp" width="48" alt="sunflower"> [sunflower](png/sunflower.png) | Vol.03 |
| 035 | 継続は力なり | ルーチン累計100回完了 | <img src="webp/tree.webp" width="48" alt="tree"> [tree](png/tree.png) | Vol.05 |
| 036 | 習慣の達人 | ルーチン累計300回完了 | <img src="webp/orchard.webp" width="48" alt="orchard"> [orchard](png/orchard.png) | Vol.05 |
| 037 | ルーチンマスター | ルーチン累計1,000回完了 | <img src="webp/harvest.webp" width="48" alt="harvest"> [harvest](png/harvest.png) | Vol.05 |
| 038 | 永久機関 | ルーチン累計3,000回完了 | <img src="webp/perpetual.webp" width="48" alt="perpetual"> [perpetual](png/perpetual.png) | Vol.05 |
| 039 | いつものお仕事 | 同一ルーチン10回完了 | <img src="webp/laptop.webp" width="48" alt="laptop"> [laptop](png/laptop.png) | Vol.03 |
| 040 | 阿吽の呼吸 | 同一ルーチン50回完了 | <img src="webp/duet.webp" width="48" alt="duet"> [duet](png/duet.png) | Vol.05 |
| 041 | もはや一心同体 | 同一ルーチン200回完了 | <img src="webp/unison.webp" width="48" alt="unison"> [unison](png/unison.png) | Vol.05 |
| 042 | 一週間のリズム | 週次ルーチン10回完了 | <img src="webp/week.webp" width="48" alt="week"> [week](png/week.png) | Vol.05 |
| 043 | 月をまたぐ者 | 月次ルーチン12回完了 | <img src="webp/moon.webp" width="48" alt="moon"> [moon](png/moon.png) | Vol.02 |
| 044 | 季節の仕事人 | 四半期・半期ルーチン合計4回完了 | <img src="webp/maple.webp" width="48" alt="maple"> [maple](png/maple.png) | Vol.03 |
| 045 | 年に一度の大仕事 | 年次ルーチンを初完了 | <img src="webp/annual.webp" width="48" alt="annual"> [annual](png/annual.png) | Vol.05 |

## 利用日数・期間

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 046 | また会えたね | 累計2日利用 | <img src="webp/sunrise.webp" width="48" alt="sunrise"> [sunrise](png/sunrise.png) | Vol.02 |
| 047 | 三日坊主を超えて | 累計4日利用 | <img src="webp/fourth.webp" width="48" alt="fourth"> [fourth](png/fourth.png) | Vol.05 |
| 048 | 顔なじみ | 累計10日利用 | <img src="webp/hello.webp" width="48" alt="hello"> [hello](png/hello.png) | Vol.05 |
| 049 | ぴよちくのお友達 | 累計20日利用 | <img src="webp/friend.webp" width="48" alt="friend"> [friend](png/friend.png) | Vol.05 |
| 050 | すっかり常連さん | 累計30日利用 | <img src="webp/regular.webp" width="48" alt="regular"> [regular](png/regular.png) | Vol.05 |
| 051 | 手帳のある暮らし | 累計50日利用 | <img src="webp/notebook.webp" width="48" alt="notebook"> [notebook](png/notebook.png) | Vol.02 |
| 052 | 百日の相棒 | 累計100日利用 | <img src="webp/buddy.webp" width="48" alt="buddy"> [buddy](png/buddy.png) | Vol.05 |
| 053 | いつもそばに | 累計150日利用 | <img src="webp/nearby.webp" width="48" alt="nearby"> [nearby](png/nearby.png) | Vol.06 |
| 054 | なくてはならない存在 | 累計200日利用 | <img src="webp/essential.webp" width="48" alt="essential"> [essential](png/essential.png) | Vol.06 |
| 055 | ぴよちくの大親友 | 累計300日利用 | <img src="webp/heart.webp" width="48" alt="heart"> [heart](png/heart.png) | Vol.01 |
| 056 | 五百日の絆 | 累計500日利用 | <img src="webp/bond.webp" width="48" alt="bond"> [bond](png/bond.png) | Vol.06 |
| 057 | 千日物語 | 累計1,000日利用 | <img src="webp/story.webp" width="48" alt="story"> [story](png/story.png) | Vol.06 |
| 058 | 季節を越えて | 異なる3か月で利用 | <img src="webp/season-turn.webp" width="48" alt="season-turn"> [season-turn](png/season-turn.png) | Vol.06 |
| 059 | 四季折々 | 異なる12か月で利用 | <img src="webp/seasons.webp" width="48" alt="seasons"> [seasons](png/seasons.png) | Vol.06 |
| 060 | ずっと一緒 | 初利用の3周年以降に利用 | <img src="webp/anniversary.webp" width="48" alt="anniversary"> [anniversary](png/anniversary.png) | Vol.06 |

## 機能の活用

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 061 | 整理整頓 | タスクを初めて並べ替える | <img src="webp/puzzle.webp" width="48" alt="puzzle"> [puzzle](png/puzzle.png) | Vol.02 |
| 062 | 明日の自分に託す | 「今日はしない」を初使用 | <img src="webp/hourglass.webp" width="48" alt="hourglass"> [hourglass](png/hourglass.png) | Vol.02 |
| 063 | ちょっとひと休み | タスクを初めて保留にする | <img src="webp/coffee.webp" width="48" alt="coffee"> [coffee](png/coffee.png) | Vol.03 |
| 064 | メモ魔 | 異なる10日で付箋メモを編集 | <img src="webp/sticky-notes.webp" width="48" alt="sticky-notes"> [sticky-notes](png/sticky-notes.png) | Vol.02 |
| 065 | ひらめきの泉 | 異なる50日で付箋メモを編集 | <img src="webp/fountain.webp" width="48" alt="fountain"> [fountain](png/fountain.png) | Vol.07 |
| 066 | 予定の案内人 | カウントダウンを累計10件登録 | <img src="webp/calendar.webp" width="48" alt="calendar"> [calendar](png/calendar.png) | Vol.02 |
| 067 | 未来の設計者 | カウントダウンを累計50件登録 | <img src="webp/route.webp" width="48" alt="route"> [route](png/route.png) | Vol.07 |
| 068 | 用意周到 | 異なる5日でバックアップ | <img src="webp/magnifier.webp" width="48" alt="magnifier"> [magnifier](png/magnifier.png) | Vol.02 |
| 069 | データの守護者 | 異なる30日でバックアップ | <img src="webp/key.webp" width="48" alt="key"> [key](png/key.png) | Vol.03 |
| 070 | 手帳の魔術師 | 061〜069を全獲得 | <img src="webp/journal-magic.webp" width="48" alt="journal-magic"> [journal-magic](png/journal-magic.png) | Vol.06 |

## 同日達成・レベル

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 071 | 今日もいい調子 | 同日3件完了 | <img src="webp/good-day.webp" width="48" alt="good-day"> [good-day](png/good-day.png) | Vol.06 |
| 072 | 充実した一日 | 同日5件完了 | <img src="webp/cracker.webp" width="48" alt="cracker"> [cracker](png/cracker.png) | Vol.01 |
| 073 | 絶好調！ | 同日10件完了 | <img src="webp/rocket.webp" width="48" alt="rocket"> [rocket](png/rocket.png) | Vol.02 |
| 074 | 仕事の波に乗った日 | 同日15件完了 | <img src="webp/big-wave.webp" width="48" alt="big-wave"> [big-wave](png/big-wave.png) | Vol.06 |
| 075 | オールラウンダー | 同日に4種類の重さをすべて完了 | <img src="webp/all-round.webp" width="48" alt="all-round"> [all-round](png/all-round.png) | Vol.06 |
| 076 | 成長の証 | Lv.10到達 | <img src="webp/growth.webp" width="48" alt="growth"> [growth](png/growth.png) | Vol.06 |
| 077 | 立派になりました | Lv.30到達 | <img src="webp/grown.webp" width="48" alt="grown"> [grown](png/grown.png) | Vol.06 |
| 078 | 王冠の持ち主 | Lv.50到達 | <img src="webp/king.webp" width="48" alt="king"> [king](png/king.png) | Vol.02 |
| 079 | 伝説への道 | Lv.90到達 | <img src="webp/legend-road.webp" width="48" alt="legend-road"> [legend-road](png/legend-road.png) | Vol.06 |
| 080 | 神の領域 | Lv.100到達 | <img src="webp/divinity.webp" width="48" alt="divinity"> [divinity](png/divinity.png) | Vol.06 |

## カスタマイズ

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 081 | 今日の名言 | 自分で追加した一言が初めて日替わり表示される | <img src="webp/quote-day.webp" width="48" alt="quote-day"> [quote-day](png/quote-day.png) | Vol.07 |
| 082 | 言葉の収集家 | 自分の一言を累計10件追加 | <img src="webp/quotes.webp" width="48" alt="quotes"> [quotes](png/quotes.png) | Vol.06 |
| 083 | 小さな名言集 | 自分の一言を累計30件追加 | <img src="webp/quote-book.webp" width="48" alt="quote-book"> [quote-book](png/quote-book.png) | Vol.07 |
| 084 | 彩りの手帳 | カウントダウンで異なる10種類のアイコンを使用 | <img src="webp/color-journal.webp" width="48" alt="color-journal"> [color-journal](png/color-journal.png) | Vol.07 |
| 085 | パレットの魔法使い | カウントダウンで異なる30種類のアイコンを使用 | <img src="webp/palette-magic.webp" width="48" alt="palette-magic"> [palette-magic](png/palette-magic.png) | Vol.07 |

## 隠し称号（ネタバレあり）

| No. | 称号 | 獲得条件 | 最終採用素材 | 巻 |
| --- | --- | --- | --- | --- |
| 086 | ゾロ目の予感 | 累計111件完了 | <img src="webp/triple-one.webp" width="48" alt="triple-one"> [triple-one](png/triple-one.png) | Vol.07 |
| 087 | にゃんにゃんにゃん | 累計222件完了 | <img src="webp/cat.webp" width="48" alt="cat"> [cat](png/cat.png) | Vol.01 |
| 088 | 危機一髪 | 12月25日に利用 | <img src="webp/danger.webp" width="48" alt="danger"> [danger](png/danger.png) | Vol.01 |
| 089 | ラッキーセブン | 累計777件完了 | <img src="webp/lucky-777.webp" width="48" alt="lucky-777"> [lucky-777](png/lucky-777.png) | Vol.02 |
| 090 | ぴよちくフィーバー | 累計1,111件完了（🌈レジェンド） | <img src="webp/dance.webp" width="48" alt="dance"> [dance](png/dance.png) | Vol.07 |
| 091 | 生き延びたひよこ | 12月26日に利用 | <img src="webp/survivor.webp" width="48" alt="survivor"> [survivor](png/survivor.png) | Vol.01 |
| 092 | 金色の出会い | 黄金ぴよちく初出現 | <img src="webp/golden.webp" width="48" alt="golden"> [golden](png/golden.png) | Vol.07 |
| 093 | 伝説との遭遇 | 伝説ぴよちく初出現 | <img src="webp/rainbow.webp" width="48" alt="rainbow"> [rainbow](png/rainbow.png) | Vol.03 |
| 094 | 黄金コレクター | 黄金ぴよちく累計10回 | <img src="webp/treasure.webp" width="48" alt="treasure"> [treasure](png/treasure.png) | Vol.03 |
| 095 | 奇跡を呼ぶ者 | 伝説ぴよちく累計5回 | <img src="webp/miracle.webp" width="48" alt="miracle"> [miracle](png/miracle.png) | Vol.07 |
| 096 | 月曜日の小さな奇跡 | 月曜日に黄金ぴよちく出現 | <img src="webp/clover.webp" width="48" alt="clover"> [clover](png/clover.png) | Vol.02 |
| 097 | 月末のしめくくり | 月の最終日にタスクを1件以上完了 | <img src="webp/month-end.webp" width="48" alt="month-end"> [month-end](png/month-end.png) | Vol.07 |
| 098 | ぴよちくの誕生祭 | 12月24日に利用 | <img src="webp/birthday.webp" width="48" alt="birthday"> [birthday](png/birthday.png) | Vol.01 |
| 099 | 選ばれしひよこ | 黄金と伝説のぴよちくにそれぞれ1回以上出会う（別日でも可） | <img src="webp/chosen.webp" width="48" alt="chosen"> [chosen](png/chosen.png) | Vol.07 |
| 100 | ぴよちくと歩んだ軌跡 | 他の99種類を全獲得 | <img src="webp/journey.webp" width="48" alt="journey"> [journey](png/journey.png) | Vol.07 |

## 予備素材（12点・採用外）

予備は正式な100称号への重複割り当てを行わず、将来の差し替えや追加制作の参考として保管する。

| 素材 | 巻 | 比較対象 | 予備理由 |
| --- | --- | --- | --- |
| <img src="webp/letter.webp" width="48" alt="letter"> [letter](png/letter.png) | Vol.03 | 009 | 手紙は送信の印象が強く、自作の一言は my-quote を採用。 |
| <img src="webp/sakura.webp" width="48" alt="sakura"> [sakura](png/sakura.png) | Vol.03 | 058 | 桜単体より色が移ろう season-turn が季節の変化を表す。 |
| <img src="webp/snowman.webp" width="48" alt="snowman"> [snowman](png/snowman.png) | Vol.03 | 059 | 冬単体より四季を描く seasons が適切。 |
| <img src="webp/diamond.webp" width="48" alt="diamond"> [diamond](png/diamond.png) | Vol.02 | 095 | 虹の星 miracle の方が伝説演出に結びつく。 |
| <img src="webp/gift.webp" width="48" alt="gift"> [gift](png/gift.png) | Vol.03 | 100 | 最終称号は図鑑と月桂樹の journey を採用。 |
| <img src="webp/lightning.webp" width="48" alt="lightning"> [lightning](png/lightning.png) | Vol.03 | 065 | 泉と電球で『ひらめきの泉』を直接表現。雷は勢いの印象が強い。 |
| <img src="webp/map.webp" width="48" alt="map"> [map](png/map.png) | Vol.01 | 067 | 方眼の設計図とコンパスで未来の設計を表現。地図より計画性が伝わる。 |
| <img src="webp/megaphone.webp" width="48" alt="megaphone"> [megaphone](png/megaphone.png) | Vol.03 | 081 | 引用符入りの吹き出しで名言を表現。メガホンは告知の印象。 |
| <img src="webp/fever.webp" width="48" alt="fever"> [fever](png/fever.png) | Vol.01 | 090 | 虹色ミラーボールとサングラス・ダンスで、🌈の特別感とフィーバーらしさを両立。 |
| <img src="webp/compass.webp" width="48" alt="compass"> [compass](png/compass.png) | Vol.07 | — | 方向探し・目標設定などへの将来の差し替え候補。 |
| <img src="webp/bridge.webp" width="48" alt="bridge"> [bridge](png/bridge.png) | Vol.07 | — | つながり・節目・長期継続などへの将来の差し替え候補。 |
| <img src="webp/lantern.webp" width="48" alt="lantern"> [lantern](png/lantern.png) | Vol.07 | — | 道しるべ・初回案内などへの将来の差し替え候補。 |
