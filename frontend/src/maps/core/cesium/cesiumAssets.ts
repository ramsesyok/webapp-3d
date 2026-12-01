// Cesium の実行時ファイル（Workers / Assets / Widgets / ThirdParty）の置き場所。
// ブラウザ側（setupCesium.ts）と Vite プラグイン（vite-plugin.ts）の両方から使うため、
// このファイルはブラウザ・Node.js のどちらの API にも依存させない。

/** ビルド出力（dist/）内のディレクトリ名 */
export const CESIUM_ASSET_DIR = 'cesium';

/** コピー元。プロジェクトのルートからの相対パス */
export const CESIUM_BUILD_DIR = 'node_modules/cesium/Build/Cesium';

export const CESIUM_ASSET_SUBDIRS = ['Workers', 'Assets', 'Widgets', 'ThirdParty'] as const;
