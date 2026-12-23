# ぴよちく称号図鑑｜イラスト設計表

[Issue #14](https://github.com/LGUG-jp/TaskPalette/issues/14) の通常85・隠し15の計100案に対する割り当て案。称号名と獲得条件はIssueを正とする。097・099は代替案のため、制作前に条件を再確認する。

| 素材 | 本採用候補 | 比較用 | 予備 | 合計 |
| --- | ---: | ---: | ---: | ---: |
| Vol.01〜03（検品済み） | 43 | 0 | 5 | 48 |
| Vol.04〜07（制作予定） | 57 | 4 | 3 | 64 |
| 最終選考後 | 100 | 0 | 12 | 112 |

比較用4点は各称号につき既存と新規どちらか一方を選び、もう一方を予備にする。予備は削除しない。素材IDは画像を識別する名前であり、称号番号とは独立して扱う。

## 既存48点の見直し

39点は元の割り当てを維持（うち4点はVol.07と比較）。次の4点は移動し、5点は予備に回す。獲得条件の違いを48pxで見分けられること、同系列で達成の段階が伝わることを優先した。

| 素材 | 旧 → 新 | 理由 |
| --- | --- | --- |
| laptop | 014 → 039 | 毎回同じ仕事に取りかかる姿に。014は書類を支える姿で頼もしさを表す |
| magnifier | 086 → 068 | バックアップを確認する姿に。086は111を明示 |
| treasure | 092 → 094 | 金貨が集まった宝箱は収集向き。初遭遇は黄金の本人を描く |
| rocket | 074 → 073 | 勢いを表す。074は大波に乗る姿に替え、016の小波と対にする |

| 予備素材 | 元の番号 | 見直し理由 |
| --- | --- | --- |
| <img src="webp/letter.webp" width="48" alt="letter"> [letter](png/letter.png) | 009 | 手紙は送信に見えるため、自作の一言を吹き出しで表す |
| <img src="webp/sakura.webp" width="48" alt="sakura"> [sakura](png/sakura.png) | 058 | 桜だけでは季節の変化が伝わりにくい |
| <img src="webp/snowman.webp" width="48" alt="snowman"> [snowman](png/snowman.png) | 059 | 雪だるまは冬限定に見えるため四季を一枚にまとめる |
| <img src="webp/diamond.webp" width="48" alt="diamond"> [diamond](png/diamond.png) | 095 | 宝石より伝説演出の虹と回数を優先 |
| <img src="webp/gift.webp" width="48" alt="gift"> [gift](png/gift.png) | 100 | 贈り物から、集めた図鑑そのものを見せる専用絵へ |

## 制作と検品

- Vol.04〜07は各4×4。下表の制作欄を巻ごとに上から順に読み、左上から右へ並べる。各巻の末尾は16番。新規IDは仮称。Vol.07の10〜16番は末尾の別表を参照。
- 既存の水彩の塗り・茶色の輪郭・頭の毛2本を踏襲。小物は大きく、細かな記号だけに意味を頼らない。透過PNG原画から切り出し、原画のアルファを保つ。
- 検品済み素材はMuseが分割・整形。画像はロスレスWebP、リンクは透過PNG。新規も256×256px、最大辺232px、外周12px以上。白・暗背景の32/48/64pxで確認。設計資料のみで、配布物には未収録。

## 判定方針案

- 累計完了は通常タスクとルーチンの合計を想定。重さ別の対象範囲、利用日・月の数え方は実装前に #16 と照合する。同一ルーチンの判定には名前でなくIDを使う。
- 初回獲得日を記録し、同じ称号は一度だけ付与。過去の記録で確認できない達成は推測しない。復元による二重付与を防ぐ。獲得後は取消時も保持し、称号自体には経験値を付けない案。
- 隠し称号はアプリ上で獲得まで名称・条件を伏せる。088・091は333件・7,777件の枠をクリスマスの案に振り替えた仮番号。12月24〜26日は各日独立で判定する案。


## 初めての操作

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 001 | たまごからこんにちは | 初起動 | <img src="webp/egg.webp" width="48" alt="egg"> [egg](png/egg.png) |
| 002 | 未来の仕事人 | タスクを初登録 | <img src="webp/pencil.webp" width="48" alt="pencil"> [pencil](png/pencil.png) |
| 003 | はじめの一歩 | タスクを初完了 | <img src="webp/checklist.webp" width="48" alt="checklist"> [checklist](png/checklist.png) |
| 004 | 習慣のたまご | ルーチンを初登録 | Vol.04-01 `loop-egg` 巣の中の卵を丸い矢印で囲む |
| 005 | くりかえし上手 | ルーチンを初完了 | Vol.04-02 `repeat` 緑の循環矢印の中央にチェック |
| 006 | ひらめきの瞬間 | 付箋メモを初保存 | Vol.04-03 `idea` 目を見開き光る電球を掲げる |
| 007 | 未来への約束 | カウントダウンを初登録 | <img src="webp/clock.webp" width="48" alt="clock"> [clock](png/clock.png) |
| 008 | 備えあれば憂いなし | JSONを初めて書き出す | Vol.04-04 `backup` 下向き矢印の付いた保存箱 |
| 009 | 自分だけの一言 | 今日の一言を初追加 | Vol.04-05 `my-quote` 自分を指し小さな吹き出しに一言を表す音符 |
| 010 | ひよこ卒業試験 | 001〜009を全獲得 | Vol.04-06 `graduate` 角帽と赤いリボンの卒業証書 |

## 累計完了・重さ

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 011 | 三歩前進 | 累計3件完了 | <img src="webp/flag.webp" width="48" alt="flag"> [flag](png/flag.png) |
| 012 | 小さな成功者 | 累計10件完了 | <img src="webp/medal.webp" width="48" alt="medal"> [medal](png/medal.png) |
| 013 | 駆け出し仕事人 | 累計25件完了 | <img src="webp/briefcase.webp" width="48" alt="briefcase"> [briefcase](png/briefcase.png) |
| 014 | 頼れるひよこ | 累計50件完了 | Vol.04-07 `helper` 落ちそうな書類の束を両翼で支える |
| 015 | 百戦錬磨 | 累計100件完了 | <img src="webp/helmet.webp" width="48" alt="helmet"> [helmet](png/helmet.png) |
| 016 | 仕事の波に乗る者 | 累計200件完了 | Vol.04-08 `surf` 青い波に赤いサーフボードで乗る |
| 017 | タスクハンター | 累計300件完了 | <img src="webp/target.webp" width="48" alt="target"> [target](png/target.png) |
| 018 | 五百の足跡 | 累計500件完了 | Vol.04-09 `footprints` 大きな三本指の足跡が後ろに続く |
| 019 | 千件突破の仕事人 | 累計1,000件完了 | <img src="webp/trophy.webp" width="48" alt="trophy"> [trophy](png/trophy.png) |
| 020 | タスクマイスター | 累計2,000件完了 | Vol.04-10 `meister` 職人のエプロンと金の工具 |
| 021 | 三千世界の仕事人 | 累計3,000件完了 | Vol.04-11 `worlds` 三つの小さな惑星を周回する軌道 |
| 022 | 万事解決 | 累計10,000件完了 | Vol.04-12 `solved` 大きな金の花丸の中央から顔を出す |
| 023 | 軽やかな足取り | ライト10件完了 | Vol.04-13 `feather` 白い羽根を持って軽く跳ぶ |
| 024 | 小さなことからコツコツと | ライト100件完了 | Vol.04-14 `bricks` 小さなレンガを一つずつ積む |
| 025 | 堅実な仕事人 | ミドル50件完了 | Vol.04-15 `ruler` 定規でまっすぐに線を引く |
| 026 | 安定感のかたまり | ミドル300件完了 | Vol.04-16 `balance` 左右の皿が水平な天秤 |
| 027 | 力持ちひよこ | ヘビー10件完了 | <img src="webp/dumbbell.webp" width="48" alt="dumbbell"> [dumbbell](png/dumbbell.png) |
| 028 | 重責を担う者 | ヘビー100件完了 | Vol.05-01 `burden` 大きな岩を背負い汗をかく |
| 029 | 大仕事を成し遂げし者 | 超ヘビーを初完了 | <img src="webp/headband.webp" width="48" alt="headband"> [headband](png/headband.png) |
| 030 | 巨大任務の征服者 | 超ヘビー50件完了 | Vol.05-02 `summit` 雪山の頂上で両翼を高く掲げる |

## ルーチン

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 031 | 三度目の正直 | ルーチン累計3回完了 | Vol.05-03 `third` 三つの丸のうち最後にチェック |
| 032 | 日々の積み重ね | ルーチン累計10回完了 | <img src="webp/stamp.webp" width="48" alt="stamp"> [stamp](png/stamp.png) |
| 033 | 習慣の芽生え | ルーチン累計30回完了 | <img src="webp/sprout.webp" width="48" alt="sprout"> [sprout](png/sprout.png) |
| 034 | 習慣の園芸家 | ルーチン累計50回完了 | <img src="webp/sunflower.webp" width="48" alt="sunflower"> [sunflower](png/sunflower.png) |
| 035 | 継続は力なり | ルーチン累計100回完了 | Vol.05-04 `tree` 両翼で若木を支える |
| 036 | 習慣の達人 | ルーチン累計300回完了 | Vol.05-05 `orchard` 赤い実をつけた木を抱く |
| 037 | ルーチンマスター | ルーチン累計1,000回完了 | Vol.05-06 `harvest` 収穫かごいっぱいの赤い実 |
| 038 | 永久機関 | ルーチン累計3,000回完了 | Vol.05-07 `perpetual` かみ合う歯車と無限大の印 |
| 039 | いつものお仕事 | 同一ルーチン10回完了 | <img src="webp/laptop.webp" width="48" alt="laptop"> [laptop](png/laptop.png) |
| 040 | 阿吽の呼吸 | 同一ルーチン50回完了 | Vol.05-08 `duet` ふたりの横顔が向き合い同時にうなずく |
| 041 | もはや一心同体 | 同一ルーチン200回完了 | Vol.05-09 `unison` ふたりが一つの大きな輪を支える |
| 042 | 一週間のリズム | 週次ルーチン10回完了 | Vol.05-10 `week` 七つの目盛りがある輪と音符 |
| 043 | 月をまたぐ者 | 月次ルーチン12回完了 | <img src="webp/moon.webp" width="48" alt="moon"> [moon](png/moon.png) |
| 044 | 季節の仕事人 | 四半期・半期ルーチン合計4回完了 | <img src="webp/maple.webp" width="48" alt="maple"> [maple](png/maple.png) |
| 045 | 年に一度の大仕事 | 年次ルーチンを初完了 | Vol.05-11 `annual` 一年分の厚い日めくりの最後の一枚に金星 |

## 利用日数・期間

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 046 | また会えたね | 累計2日利用 | <img src="webp/sunrise.webp" width="48" alt="sunrise"> [sunrise](png/sunrise.png) |
| 047 | 三日坊主を超えて | 累計4日利用 | Vol.05-12 `fourth` 四段目の階段をぴょんと越える |
| 048 | 顔なじみ | 累計10日利用 | Vol.05-13 `hello` 片翼を上げてこちらにウインク |
| 049 | ぴよちくのお友達 | 累計20日利用 | Vol.05-14 `friend` 小さな青い鳥と並んで笑う |
| 050 | すっかり常連さん | 累計30日利用 | Vol.05-15 `regular` いつもの席で赤い座布団に座る |
| 051 | 手帳のある暮らし | 累計50日利用 | <img src="webp/notebook.webp" width="48" alt="notebook"> [notebook](png/notebook.png) |
| 052 | 百日の相棒 | 累計100日利用 | Vol.05-16 `buddy` 青い鳥と翼を合わせてハイタッチ |
| 053 | いつもそばに | 累計150日利用 | Vol.06-01 `nearby` 青い鳥が肩に寄り添って眠る |
| 054 | なくてはならない存在 | 累計200日利用 | Vol.06-02 `essential` 青い鳥と一本の傘に入る |
| 055 | ぴよちくの大親友 | 累計300日利用 | <img src="webp/heart.webp" width="48" alt="heart"> [heart](png/heart.png) |
| 056 | 五百日の絆 | 累計500日利用 | Vol.06-03 `bond` 二羽の翼を結ぶ大きな赤いリボン |
| 057 | 千日物語 | 累計1,000日利用 | Vol.06-04 `story` 開いた絵本から二羽が顔を出す |
| 058 | 季節を越えて | 異なる3か月で利用 | Vol.06-05 `season-turn` 若葉から紅葉へ色が変わる一枚の葉 |
| 059 | 四季折々 | 異なる12か月で利用 | Vol.06-06 `seasons` 桜・太陽・紅葉・雪の結晶を四隅に配置 |
| 060 | ずっと一緒 | 初利用の3周年以降に利用 | Vol.06-07 `anniversary` 二羽が三つの星を見上げる |

## 機能の活用

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 061 | 整理整頓 | タスクを初めて並べ替える | <img src="webp/puzzle.webp" width="48" alt="puzzle"> [puzzle](png/puzzle.png) |
| 062 | 明日の自分に託す | 「今日はしない」を初使用 | <img src="webp/hourglass.webp" width="48" alt="hourglass"> [hourglass](png/hourglass.png) |
| 063 | ちょっとひと休み | タスクを初めて保留にする | <img src="webp/coffee.webp" width="48" alt="coffee"> [coffee](png/coffee.png) |
| 064 | メモ魔 | 異なる10日で付箋メモを編集 | <img src="webp/sticky-notes.webp" width="48" alt="sticky-notes"> [sticky-notes](png/sticky-notes.png) |
| 065 | ひらめきの泉 | 異なる50日で付箋メモを編集 | <img src="webp/lightning.webp" width="48" alt="lightning"> [lightning](png/lightning.png) |
| 066 | 予定の案内人 | カウントダウンを累計10件登録 | <img src="webp/calendar.webp" width="48" alt="calendar"> [calendar](png/calendar.png) |
| 067 | 未来の設計者 | カウントダウンを累計50件登録 | <img src="webp/map.webp" width="48" alt="map"> [map](png/map.png) |
| 068 | 用意周到 | 異なる5日でバックアップ | <img src="webp/magnifier.webp" width="48" alt="magnifier"> [magnifier](png/magnifier.png) |
| 069 | データの守護者 | 異なる30日でバックアップ | <img src="webp/key.webp" width="48" alt="key"> [key](png/key.png) |
| 070 | 手帳の魔術師 | 061〜069を全獲得 | Vol.06-08 `journal-magic` 開いた手帳から星が飛び出す |

## 同日達成・レベル

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 071 | 今日もいい調子 | 同日3件完了 | Vol.06-09 `good-day` 軽く片翼を上げて音符三つ |
| 072 | 充実した一日 | 同日5件完了 | <img src="webp/cracker.webp" width="48" alt="cracker"> [cracker](png/cracker.png) |
| 073 | 絶好調！ | 同日10件完了 | <img src="webp/rocket.webp" width="48" alt="rocket"> [rocket](png/rocket.png) |
| 074 | 仕事の波に乗った日 | 同日15件完了 | Vol.06-10 `big-wave` 白いしぶきの大波を両翼を広げて乗りこなす |
| 075 | オールラウンダー | 同日に4種類の重さをすべて完了 | Vol.06-11 `all-round` 四色の扇形を組み合わせた円盤 |
| 076 | 成長の証 | Lv.10到達 | Vol.06-12 `growth` 若葉のついた銅のバッジ |
| 077 | 立派になりました | Lv.30到達 | Vol.06-13 `grown` 銀の翼が付いた胸章 |
| 078 | 王冠の持ち主 | Lv.50到達 | <img src="webp/king.webp" width="48" alt="king"> [king](png/king.png) |
| 079 | 伝説への道 | Lv.90到達 | Vol.06-14 `legend-road` 虹の道の先に一つの星 |
| 080 | 神の領域 | Lv.100到達 | Vol.06-15 `divinity` 白い雲と金の光輪と天衣 |

## カスタマイズ

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 081 | 今日の名言 | 自分で追加した一言が初めて日替わり表示される | <img src="webp/megaphone.webp" width="48" alt="megaphone"> [megaphone](png/megaphone.png) |
| 082 | 言葉の収集家 | 自分の一言を累計10件追加 | Vol.06-16 `quotes` 三つの色違いの吹き出しを集める |
| 083 | 小さな名言集 | 自分の一言を累計30件追加 | Vol.07-01 `quote-book` 大きな引用符を表紙にした小さな本 |
| 084 | 彩りの手帳 | カウントダウンで異なる10種類のアイコンを使用 | Vol.07-02 `color-journal` 色とりどりの見出しが並ぶ手帳 |
| 085 | パレットの魔法使い | カウントダウンで異なる30種類のアイコンを使用 | Vol.07-03 `palette-magic` 絵の具のパレットと星の出る筆 |

## 隠し称号（ネタバレあり）

| No. | 称号案 | 獲得条件案 | 既存画像または制作指示 |
| --- | --- | --- | --- |
| 086 | ゾロ目の予感 | 累計111件完了 | Vol.07-04 `triple-one` 777と対になる赤い「111」の札 |
| 087 | にゃんにゃんにゃん | 累計222件完了 | <img src="webp/cat.webp" width="48" alt="cat"> [cat](png/cat.png) |
| 088 | 危機一髪 | 12月25日に利用 | <img src="webp/danger.webp" width="48" alt="danger"> [danger](png/danger.png) |
| 089 | ラッキーセブン | 累計777件完了 | <img src="webp/lucky-777.webp" width="48" alt="lucky-777"> [lucky-777](png/lucky-777.png) |
| 090 | ぴよちくフィーバー | 累計1,111件完了（🌈レジェンド） | <img src="webp/fever.webp" width="48" alt="fever"> [fever](png/fever.png) |
| 091 | 生き延びたひよこ | 12月26日に利用 | <img src="webp/survivor.webp" width="48" alt="survivor"> [survivor](png/survivor.png) |
| 092 | 金色の出会い | 黄金ぴよちく初出現 | Vol.07-05 `golden` 全身黄金のぴよちくと一粒の金の光 |
| 093 | 伝説との遭遇 | 伝説ぴよちく初出現 | <img src="webp/rainbow.webp" width="48" alt="rainbow"> [rainbow](png/rainbow.png) |
| 094 | 黄金コレクター | 黄金ぴよちく累計10回 | <img src="webp/treasure.webp" width="48" alt="treasure"> [treasure](png/treasure.png) |
| 095 | 奇跡を呼ぶ者 | 伝説ぴよちく累計5回 | Vol.07-06 `miracle` 虹色の大きな星と小さな光五つ |
| 096 | 月曜日の小さな奇跡 | 月曜日に黄金ぴよちく出現 | <img src="webp/clover.webp" width="48" alt="clover"> [clover](png/clover.png) |
| 097 | 月末のしめくくり（代替案） | 月の最終日にタスクを1件以上完了 | Vol.07-07 `month-end` 最終日を赤丸で囲んだカレンダーとチェック |
| 098 | ぴよちくの誕生祭 | 12月24日に利用 | <img src="webp/birthday.webp" width="48" alt="birthday"> [birthday](png/birthday.png) |
| 099 | 選ばれしひよこ（代替案） | 黄金と伝説のぴよちくにそれぞれ1回以上出会う（別日でも可） | Vol.07-08 `chosen` 片翼に金の星、もう片翼に虹の星 |
| 100 | ぴよちくと歩んだ軌跡 | 他の99種類を全獲得 | Vol.07-09 `journey` 金の月桂樹の中で虹色の足跡が続く図鑑を広げる |

## Vol.07 後半の比較用・予備素材

| 対象 | 制作指示 |
| --- | --- |
| 067 map と比較（計画性） | Vol.07-10 `route` 方眼の設計図とコンパス |
| 065 lightning と比較（発想の広がり） | Vol.07-11 `fountain` 青い泉から電球が飛び出す |
| 081 megaphone と比較（引用の分かりやすさ） | Vol.07-12 `quote-day` 吹き出しの中に金色の引用符 |
| 090 fever と比較（🌈の特別感） | Vol.07-13 `dance` 虹色のミラーボールの下でサングラス姿で踊る |
| 予備・方向探し | Vol.07-14 `compass` 赤い針の方位磁針 |
| 予備・つながり | Vol.07-15 `bridge` 小さなアーチ橋を渡る |
| 予備・道しるべ | Vol.07-16 `lantern` 温かな光のランタン |
