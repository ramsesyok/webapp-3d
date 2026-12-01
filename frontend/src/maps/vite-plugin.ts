// 地図部品を使うプロジェクトの vite.config.ts に追加する Vite プラグイン。
//
//   import { mapsVitePlugin } from './src/maps/vite-plugin.ts';
//   export default defineConfig({ plugins: [react(), mapsVitePlugin()] });
//
// Cesium の実行時ファイルを dist/cesium/ にコピーし、開発サーバーでも配信する。
// ブラウザ用の tsconfig でも型チェックが通るよう、Node.js の API は使わない。
import type { PluginOption } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import {
  CESIUM_ASSET_DIR,
  CESIUM_ASSET_SUBDIRS,
  CESIUM_BUILD_DIR,
} from './core/cesium/cesiumAssets.ts';

export function mapsVitePlugin(): PluginOption[] {
  return [
    viteStaticCopy({
      targets: [
        {
          src: `${CESIUM_BUILD_DIR}/{${CESIUM_ASSET_SUBDIRS.join(',')}}/**/*`,
          dest: CESIUM_ASSET_DIR,
          // node_modules/cesium/Build/Cesium/ を取り除き、dist/cesium/Workers/... に置く
          rename: { stripBase: CESIUM_BUILD_DIR.split('/').length },
        },
      ],
    }),
    {
      name: 'maps-chunk-size',
      // Cesium 本体のチャンクは数MBになるため、ビルド時の警告の閾値を上げる
      config: () => ({ build: { chunkSizeWarningLimit: 8000 } }),
    },
  ];
}
