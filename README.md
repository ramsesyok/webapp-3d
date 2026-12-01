# webapp-3d

OpenLayers（2D）と CesiumJS（3D）で、世界地図にセンサーのサンプル覆域と登録した場所を重ねるSPAです。表示を切り替えても地図の中心とズームを引き継ぎます。場所は検索・詳細表示・登録・編集・削除ができ、検索条件と選択した場所はURLで共有できます。

## 画面操作

- 左のナビゲーションから「場所」または「センサー覆域」を開きます。画面幅が狭いときは、上部の一覧ボタンで地図に重なるパネルを開きます。
- 場所一覧の「追加」→「新規作成」で、地図をクリックして位置を指定します。位置を指定する間は2Dに切り替わり、青いマーカーのドラッグや緯度・経度の入力で調整できます。名前・カテゴリ・メモを設定し、「保存」で登録します。
- 「追加」→「リストから選択」では、bmap-pocのサンプル地点を地図または一覧から複数選んで追加できます。登録済みかどうかは名前と座標で判定します。
- 場所一覧の各行のメニューから、詳細表示・編集・削除ができます。削除直後の「元に戻す」は、元の内容を新しい場所IDで再登録します。

### GeoJSONの経路表示

`mockData/paths/` に経路を含む `.json` ファイルを置きます。サブフォルダーも読み込みます。左の「経路」でファイルを選ぶと、そのファイルの最初の経路の始点へ移動します。ファイルを追加・更新した後は一覧の「再読み込み」で反映できます。

`LineString` と `MultiLineString` に対応します。座標は `[経度, 緯度, 高さ]` の順です。3Dでは高さをWGS 84楕円体からのメートルとして扱い、2Dでは経路の平面位置を描画します。

リポジトリには `mockData/paths/` に経路サンプルが入っています。別のフォルダーを使う場合は起動時に `-paths` で指定できます。フォルダーがない場合は経路一覧が空になり、読み込めないファイルがある場合は一覧にファイル名が表示されます。

## 起動

Go 1.24以上、Node.js 22.18以上、3D表示にはWebGL 2対応ブラウザーが必要です。リポジトリのルートで実行します。

```powershell
npm --prefix frontend ci
npm --prefix frontend run build
go run ./src
```

[SPA](http://127.0.0.1:8080/) と [Swagger UI](http://127.0.0.1:8080/swagger/) は同じGoサーバーが提供します。場所は `places.sqlite` に保存します。SQLiteファイルの場所、配信するSPAフォルダー、ポートはそれぞれ `-db`、`-dist`、`-port` で指定できます。

### 開発

ルートで `go run ./src` を起動し、別のターミナルで次を実行します。

```powershell
npm --prefix frontend run dev
```

[Vite開発サーバー](http://127.0.0.1:5173/) が `/api`、`/map`、`/swagger` をGoに転送します。Goの接続先を変える場合は、Viteの起動前に `WEBAPP_BACKEND_URL` を設定します。

### 配布

`npm --prefix frontend run build` で作成した `dist/` と、`go build -o webapp-3d.exe ./src` で作成した実行ファイルを同じフォルダーに置き、そのフォルダーから起動します。世界地図はGoの実行ファイルに組み込まれます。覆域を表示する場合は、センサーJSONを別途用意します。起動後の地図・API・Cesium実行時ファイルは同じサーバーから配信するため、外部の地図サーバーやCesium ionトークンは不要です。Goは既定でローカルループバックに待ち受けます。

## 実装の対応

| 構成 | 実装 |
| --- | --- |
| レベル0のバックエンド | `webapp-tutorial` の `v0.1.0` からGoのAPI、OpenAPI定義、SQLite、世界地図を移植。契約は `schema/openapi.yaml` に置き、Swagger UIからも参照できます。 |
| フロントエンドのAPI | OrvalでOpenAPIからFetchとTanStack Queryのクライアントを生成し、場所の操作で使用します。開発サーバー起動時とビルド時に生成します。 |
| 背景地図 | `bmap-poc` の地図基盤を使用。両モードが `/map/world.pmtiles` から同じベクタータイルをHTTP Rangeリクエストで取得します。2Dでは直接描画し、3Dではブラウザー内で画像タイルに変換して地球儀に貼ります。元データの詳細度はズームレベル6までです。 |
| センサー覆域 | リポジトリに含まれる `mockData/sensors.json` を `/map/sensors.json` で配信します。2Dは方位・水平開き角・距離から求めた扇形です。3Dは元のCesium Primitiveを移植し、高さと仰角を含む立体を表示します。 |

OpenAPI定義を変更したときは、`go generate ./src` と `npm --prefix frontend run generate:api` でGo側とフロントエンド側のコードを再生成できます。

覆域を表示するには、センサーJSONをローカルの `mockData/sensors.json` に配置するか、起動時に `-sensors` でファイルを指定します。JSONはリクエスト時に読み込みます。ファイルがない場合はセンサー一覧が空になります。

#### 覆域の輪郭設定

各 `sensors` 要素に次の項目を追加できます。設定は2Dと3Dの両方に反映されます。

```json
{
  "showOutline": true,
  "outlineWidth": 4,
  "outlineColor": { "red": 1, "green": 0.3, "blue": 0, "alpha": 0.9 }
}
```

- `showOutline` は輪郭の表示を制御します。省略時は `true` です。
- `outlineWidth` はピクセル単位で、1以上の数値を指定します。省略時は2Dが1.5 px、3Dが1 pxです。
- `outlineColor` の色成分は0〜1です。`alpha` を省略すると不透明になります。色全体を省略すると既存の輪郭色を使います。

## 確認

```powershell
go test ./...
npm --prefix frontend run build
```
