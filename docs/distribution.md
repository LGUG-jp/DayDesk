# 配布用ZIPの作成・IISへの配置（#36）

TaskPaletteはHTML・CSS・JavaScript・画像で動く静的アプリです。庁内IISへは**ソースコードZIPではなく、専用の配布用ZIP**を配置します。配布用ZIPの展開先で `index.html` を直接開くこともできます。IISや利用者のPCにNode.js、npm、Git、開発依存をインストールする必要はありません。

## 1. 配布版の生成（開発・保守用PC、Windows PowerShellの例）

GitとNode.js 22以上（公式フルICU版）を使います。オンラインの開発環境で、初回は次のようにソースを取得します。

```powershell
git clone https://github.com/LGUG-jp/TaskPalette.git TaskPalette-src
Set-Location .\TaskPalette-src
git switch main
git status --short
```

既にクローン済みのときはリポジトリへ移動し、未コミットの変更がないことを確認したうえで `git switch main` と `git pull --ff-only` を実行してください。履歴が分岐している場合やローカルに作業中の変更がある場合は、無理に上書き・リセットせず別の空フォルダーへクローンします。どの版を配布するかは承認済みコミットで確定し、SHAを記録します。

```powershell
$ErrorActionPreference = 'Stop'
$Commit = git rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Gitのコミットを取得できません。' }
$Changes = git status --porcelain
if ($LASTEXITCODE -ne 0 -or $Changes) { throw '未コミットの変更を確認してください。' }

npm ci --ignore-scripts
if ($LASTEXITCODE -ne 0) { throw '依存の準備に失敗しました。' }
npm run test:package
if ($LASTEXITCODE -ne 0) { throw '配布テストに失敗しました。' }
npm run package
if ($LASTEXITCODE -ne 0) { throw 'ZIP生成に失敗しました。' }

$Manifest = Get-Content .\dist\TaskPalette.manifest.json -Raw -Encoding UTF8 | ConvertFrom-Json
$Zip = Get-Item -LiteralPath .\dist\TaskPalette.zip
$Hash = (Get-FileHash -LiteralPath $Zip.FullName -Algorithm SHA256).Hash
if ($Manifest.source.commit -ne $Commit -or $Manifest.source.dirty -ne $false -or
    $Manifest.zipBytes -ne $Zip.Length -or $Manifest.sha256 -ne $Hash -or
    $Manifest.fileCount -ne @($Manifest.files).Count) {
    throw '生成元またはZIPがmanifestと一致しません。配布しないでください。'
}
$Manifest | Select-Object source, fileCount, uncompressedBytes, zipBytes, sha256
$Manifest.files | Format-Table path, bytes, sha256
```

- `npm ci --ignore-scripts` は生成用のロック済み開発依存を導入します。ZIP生成用には既存の圧縮実装を活用するため fflate 0.8.4 を固定しています。開発・検証用依存は配布物には含まれません。本コマンドのためにブラウザーを新規ダウンロードする必要はありません。
- `npm run test:package` は許可リスト、欠損・参照不整合、不要ファイルの混入、繰り返し生成などの機械的テストです。生成・テストが失敗した場合はそこで停止してください。以前のZIPが残っていても今回の成果物として転送・配置しません。強制終了などで `dist/.package.lock` が残った場合は、他の生成プロセスが動いていないことを確認できたときに限り、そのロックファイルだけを削除してから同じZIPを改めて生成し、最新のmanifestと一致させます。残った一時領域や出力は配布しません。
- `npm run package` で `dist/TaskPalette.zip`（配布する本体）と `dist/TaskPalette.manifest.json`（生成元コミット、収録ファイル、サイズ、SHA-256などの確認資料）が生成されます。`dist/` はGit管理外です。manifestとZIPのSHA-256は保守者の配置記録に保管し、転送前後のZIPハッシュが一致することを確認してください。manifestはIISで公開する必要はありません。

### 配布するファイル

ZIPの直下に `LICENSE`・`NOTICE.txt`・`index.html` があり、`css/`・`js/`・`assets/` の許可リストに記載した実行ファイル、および帰属表示に必要な `docs/holidays.md` を同じ相対パスで収録します。全80種類の予定アイコン、2テーマ8種類の重さ、通常のぴよちく、ロゴ、ファビコン、公式祝日データ、完了アニメーション6種類と維持静止画5種類も含みます。

設計・素材原本・QA画像などその他の `docs/`、テスト、開発スクリプト、Git管理情報、開発用packageファイル・依存パッケージ、利用者データ、JSONバックアップ、過去の生成物は含みません。ソースの変更で実行時のファイルが増えた場合は、参照先の確認と許可リストの更新が必要です。公開先へフォルダーごと無条件コピーする運用にはしません。

祝日データは内閣府の公式CSVを公共データ利用規約第1.0版に基づいて変換したものです。配布版には出典・変換情報・利用条件を記載した `docs/holidays.md` を残します。独自素材にはアプリ本体と同じ [MIT ライセンス](../LICENSE) が適用されます。配布時は [NOTICE.txt](../NOTICE.txt) と LICENSE を保持し、素材単体の再配布時にも LICENSE を添えてください。

## 2. IISの準備・初回配置

配置例は `C:\inetpub\wwwroot\taskpalette`、利用URLは `https://<庁内ホスト名>/taskpalette/` です。実際のサイトの物理パス、バインド、接続方法、アクセス制御は管理者が確認してください。既存サイトの設定や他アプリの公開フォルダーを変更しません。

- Webサーバーの「静的コンテンツ」が有効で、静的ファイルを取得できること。ディレクトリURLを使う場合は既定のドキュメントに `index.html`（既定の `Index.html` でも可）を設定します。`.../taskpalette/index.html` からも起動できます。
- 必要に応じてIISマネージャーで対象サイト/ディレクトリの「MIMEの種類」を開き、下表の有効なマッピングを確認します。継承済みのマッピングがあれば重複追加せず、サーバー全体の既存設定・要求フィルター・認証等を緩めないでください。
- サイトの実行・認証設定に応じたIISの読み取り主体が必要ファイルを読み取れること。一般利用者に公開フォルダーへの書き込み権限を与える必要はありません。ディレクトリ一覧表示を有効にする必要もありません。

| 拡張子 | Content-Type の例 |
| --- | --- |
| `.html` | `text/html` |
| `.css` | `text/css` |
| `.js` | `text/javascript` または `application/javascript` |
| `.png` | `image/png` |
| `.webp` | `image/webp` |
| `.ico` | `image/x-icon` または `image/vnd.microsoft.icon` |

特に `.webp` のMIME設定がない場合、達成演出の素材がHTTP 404.3となることがあります。`.md` の帰属文書は静的に同梱するものですが、アプリから実行時に取得しません。運用上の必要がない限り、これを理由に公開サイト全体のMIME設定を拡大しません。

- **セキュリティヘッダー（推奨・多層防御）**：既存サイトへの影響がない範囲で、対象ディレクトリのHTTPレスポンスヘッダーに以下を設定すると多層防御になります（`index.html` に `<meta>` 形式で CSP を記載すると `file://` 直接起動時に `'self'` が拒否されるブラウザーがあるため、HTTP 配信側のヘッダーで設定します）。
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; object-src 'none'; form-action 'self'`
- **同一オリジン分離の前提**：ブラウザーの同一オリジンポリシー（Same-Origin Policy）上、同じホスト名・ポート配下に他のWebアプリが相乗りしている場合、他アプリ側のスクリプトから同じオリジンの IndexedDB / `localStorage` にアクセスされ得ます。庁内の他アプリとの分離を重視する場合は、専用ホスト名・専用ポート等での配信を検討してください。

参照：[Microsoft Learn：静的コンテンツのMIMEマッピング](https://learn.microsoft.com/ja-jp/iis/configuration/system.webServer/staticContent/mimemap)・[既定のドキュメント](https://learn.microsoft.com/ja-jp/iis/configuration/system.webServer/defaultdocument/)。

## 3. 展開・更新（IIS管理者のPowerShell）

**使用中のフォルダーへ追加・上書き展開しない。** 新版を公開領域の外に一式展開して確認し、旧版を外へ移動してから新版を入れ替えます。短時間の応答停止があり得るため、保守時間を確保してください。ステージングや旧版のZIP・manifest・退避フォルダーはIISから閲覧できない場所に置きます。

既存の利用者に更新を案内し、まず下記「端末内データの注意」に従いJSONバックアップ・保存確定・タブ終了を依頼してください。初回配置の場合はそのまま進めます。既存の公開フォルダーにサイト固有の `web.config`・他アプリ・独自のファイルがある場合は以下の例をそのまま実行せず、管理者が設定、所有物、アクセス権を別途確認してください。

確認済みのZIPを管理用の領域へ転送します。例では管理用フォルダー `C:\inetpub\TaskPalette-deploy` は事前に作成済みで、公開ディレクトリと同じドライブ上・公開対象外とします。SHA-256は生成時の控えと比較し、異なる場合は停止します。

```powershell
$ErrorActionPreference = 'Stop'
$Base = 'C:\inetpub\TaskPalette-deploy'
$Zip = Join-Path $Base 'TaskPalette.zip'
$Manifest = Get-Content (Join-Path $Base 'TaskPalette.manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$Live = 'C:\inetpub\wwwroot\taskpalette'
$Tag = [Guid]::NewGuid().ToString('N')
$Staged = Join-Path $Base ("stage-" + $Tag)
$Previous = Join-Path $Base ("previous-" + $Tag)

$Hash = (Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash
if ($Manifest.source.dirty -ne $false -or $Manifest.sha256 -ne $Hash -or
    $Manifest.zipBytes -ne (Get-Item -LiteralPath $Zip).Length) {
    throw '転送したZIPがmanifestと一致しないか、生成元が未確定です。'
}
$Manifest.source
$Hash
# コミットSHA・ZIPのSHA-256を生成時の控えと照合してから、次を実行
New-Item -ItemType Directory -Path $Staged | Out-Null
Expand-Archive -LiteralPath $Zip -DestinationPath $Staged
if (!(Test-Path -LiteralPath (Join-Path $Staged 'index.html') -PathType Leaf)) {
    throw 'ZIP直下に index.html がありません。配置せず確認してください。'
}
$Prefix = (Get-Item -LiteralPath $Staged).FullName + [IO.Path]::DirectorySeparatorChar
$Actual = @(Get-ChildItem -LiteralPath $Staged -Recurse -File -Force | ForEach-Object {
    $_.FullName.Substring($Prefix.Length).Replace('\', '/')
})
$Expected = @($Manifest.files.path)
if ($Actual.Count -ne $Manifest.fileCount -or $Expected.Count -ne $Manifest.fileCount -or
    (Compare-Object -ReferenceObject $Expected -DifferenceObject $Actual -CaseSensitive)) {
    throw '展開ファイル一覧がmanifestと一致しません。'
}
foreach ($Entry in $Manifest.files) {
    $File = Get-Item -LiteralPath (Join-Path $Staged $Entry.path)
    if ($File.Length -ne $Entry.bytes -or
        (Get-FileHash -LiteralPath $File.FullName -Algorithm SHA256).Hash -ne $Entry.sha256) {
        throw "展開ファイルの内容が不一致: $($Entry.path)"
    }
}
```

上記の確認がすべて成功した場合だけ先へ進みます。公開先とは別のQA用ブラウザープロファイルで `index.html` を直接開いて動作を確認し、本番用データは入れません。またステージング先のアクセス権を確認し、配置後もIISが読み取れるように庁内ルールに従って管理してください。

既存公開ディレクトリがTaskPalette専用であることを確認したうえで、上記と同じPowerShellで次を実行します。

```powershell
if (Test-Path -LiteralPath $Live) {
    if (!(Test-Path -LiteralPath $Live -PathType Container)) {
        throw '配置先がフォルダーではありません。'
    }
    if (Test-Path -LiteralPath (Join-Path $Live 'web.config')) {
        throw 'サイト固有のweb.configがあります。引き継ぎを先に確認してください。'
    }
    Move-Item -LiteralPath $Live -Destination $Previous
}
try {
    Move-Item -LiteralPath $Staged -Destination $Live
} catch {
    if ((Test-Path -LiteralPath $Previous) -and !(Test-Path -LiteralPath $Live)) {
        Move-Item -LiteralPath $Previous -Destination $Live
    }
    throw
}
Write-Host "配置先: $Live"
if (Test-Path -LiteralPath $Previous) { Write-Host "切り戻し用の旧版: $Previous" }
```

旧版退避先（ある場合）、生成元SHA、ZIPハッシュ、配置日時を記録します。移動できない場合は無理に削除せず、ロックやアクセス権・サイト設定を確認してください。全体のIIS再起動は通常不要です。サイト固有設定を変更した場合は変更前の設定も別途控えておきます。

### 配置後の確認・古いキャッシュ対策

- Edge/Chromeの隔離した確認用プロファイルで新しいURLを開き、タイトル・ロゴ・ファビコン・各カードと基本操作を確認します。実際の業務データは使いません。
- 開発者ツールのネットワークでキャッシュを無効にした状態でも再読込し、HTML・JS・CSS・画像が正常に取得され、コンソールに未処理エラーがないこと、必要素材で404や誤ったMIMEがないこと、外部サービスへの要求がないことを確認します。
- 既存利用者は旧版を開いたタブを全て閉じた後、URLを開き直し、必要に応じて `Ctrl+F5` でキャッシュを使わず読み込みます。**サイトデータの削除、履歴の一括消去、ブラウザーの初期化は行わないでください。** IndexedDBに保存した利用者データが消える可能性があります。
- 新旧版のHTML、CSS、JS、素材が混在しないことが重要です。キャッシュ設定やプロキシの消去が必要なら、対象URLの静的資産だけを庁内管理者が確認し、他サイトのキャッシュやサイトデータは変更しません。

## 4. 切り戻し

**アプリの切り戻しとデータの復元は別の操作です。** ファイルを戻しても端末内のデータは戻りません。更新前に旧版で書き出したJSONと、切り戻し前に新版で書き出したJSONは別名で保管してください。旧バックアップの全件置換では、更新後に追加した内容は戻りません。

- #108以降の保存・復元上限は、内容を空白・改行なしのJSONにしたUTF-8容量で32 MiB。#108直前版は20 MiBです。両版とも、入力ファイルそのものには別途50 MiBの上限があります。同じ形式v1でも、容量や新しい項目のために旧版で開けない場合があります。
- 展開した**切り戻し先の版**を隔離したブラウザープロファイルで開き、同じ形式・容量の架空JSONで「セーブ・ロード」→ファイル選択→件数確認→「全件を置き換える」→再起動まで確認してください。受入中に本番の保存先へ上書きしません。
- 新版のファイルが「退避専用JSONを保存（通常ロード不可）」で書き出されたもの、または旧版でロードできない場合は、利用者のタブやデータを初期化せず、更新前・切り戻し前の両方のJSONを保管して対応を決めます。退避専用JSONは復元確認済みのバックアップの代わりにはなりません。

重大な問題があれば利用者に保存・JSON退避・タブ終了を案内し、更新と同様に保守時間中に切り戻します。現在の公開フォルダーを公開領域外の別名で退避して、記録していた旧版の一式を**同じパス**に配置します。例（旧版退避先の実値を記録から設定）：

```powershell
$ErrorActionPreference = 'Stop'
$Base = 'C:\inetpub\TaskPalette-deploy'
$Live = 'C:\inetpub\wwwroot\taskpalette'
$Previous = 'C:\inetpub\TaskPalette-deploy\previous-<当時の識別子>'
$Rejected = Join-Path $Base ("rejected-" + [Guid]::NewGuid().ToString('N'))

if (!(Test-Path -LiteralPath (Join-Path $Previous 'index.html') -PathType Leaf)) {
    throw '旧版の一式が見つかりません。現在の公開フォルダーは変更しません。'
}
Move-Item -LiteralPath $Live -Destination $Rejected
try {
    Move-Item -LiteralPath $Previous -Destination $Live
} catch {
    if (!(Test-Path -LiteralPath $Live)) {
        Move-Item -LiteralPath $Rejected -Destination $Live
    }
    throw
}
```

サイト設定も変更したときは、管理者が控えた以前の設定と配信を確認します。再度キャッシュを使用しない読込で旧版を確認します。初回配置で旧版が存在しない場合は旧版への切り戻しはできません。必要に応じて公開を停止し、問題の版を公開領域外に保管してください。

## 5. 端末内データの注意

- TaskPaletteの利用者データはIISサーバー上ではなく、それぞれのブラウザー・プロファイルのIndexedDBに保存されます。配布用ZIPには利用者のJSONや保存領域は入っていません。同じURL・同じブラウザー・同じプロファイルを使って更新する場合、静的ファイルの交換そのものは保存データの削除操作ではありません。
- HTTP/HTTPS、ホスト名、ポート、パス、ブラウザー、プロファイルを変えると別の保存領域になり得ます。同じディレクトリURL（末尾スラッシュあり）とその `index.html`、および大文字・小文字の表記揺れ（例：`/TaskPalette/` と `/taskpalette/`）は庁内IISでの表記揺れによるデータ分断を防ぐためアプリ側で小文字パスへ正規化して同一保存先として扱います（同一オリジン上に大文字・小文字だけが異なる別フォルダーを並べて別環境として運用する構成は想定していません）。案内URLの表記も1通りに統一することを推奨します。HTTPSへの切替や別サブディレクトリへの移動は自動データ移行ではありません。
- 更新・移動・切り戻し前には「セーブ・ロード」→「セーブデータ(JSON)を保存」で各利用者がバックアップを取り、未保存・対処の警告がないことを確認してからタブを閉じてください。JSONは個人のメモ・タスク・履歴を含む平文のため、公開領域・共用フォルダー・Gitに置かず、本人がアクセス権を確認した場所に保存します。
- URLを変えるときは旧URLでJSONを書き出し、新URL（移行先）で現在のデータも退避したうえでJSONを復元します。件数・日付・設定を確認してから旧版利用を終了します。

## 6. 実環境の受入（#11へ引き継ぐ事項）

#36は配布ZIPの生成・内容検証と、独立した展開先を使うローカルQAです。自動Release公開やIISへの自動デプロイは実施しません。実際の庁内IIS・GitHub PagesおよびWindows端末のEdge/Chromeでは、以下を管理者・利用者が確認してください。

- 承認済みURLの直接起動・サブディレクトリ配信、HTMLの直接起動、ファビコン、画像、WebPを含むHTTP応答/MIME、外部通信・404・未処理エラーがないこと。
- 今日のタスク、ルーチン、付箋メモ、カウントダウン、今日の完了を架空データで操作。全80予定アイコン、祝日による前倒し・繰越・スキップ、全6種のぴよちく演出と維持姿を確認。レア当選の確定再現は開発用の隔離テストを利用し、本番用にテストUIを追加しない。
- 実際の組織ポリシー下でブラウザーを閉じて再起動し、保存・再読込、JSONの出力と復元が許可されること。新規のQAプロファイルを使い、実利用者データを検証に使わない。
- 同じURLで更新と切り戻しをリハーサルし、表示と保存領域を確認。フォルダー/URLを変更する移行試験ではJSON経由で復元する。
- 配置したコミットSHA・配布ZIPハッシュ・環境・確認日時・合否・未確認事項を記録し、必要な残作業は #11 で扱う。
