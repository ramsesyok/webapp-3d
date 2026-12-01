// Cesium が Workers / Assets / Widgets を読み込む場所を設定する。
// ファイルは maps/vite-plugin.ts が dist/cesium/ にコピーする。
import { CESIUM_ASSET_DIR } from './cesiumAssets';

declare global {
  interface Window {
    CESIUM_BASE_URL?: string;
  }
}

window.CESIUM_BASE_URL ??= `${import.meta.env.BASE_URL}${CESIUM_ASSET_DIR}/`;
