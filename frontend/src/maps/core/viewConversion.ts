import type { MapView } from './types';

/**
 * OpenLayers のズームレベルと Cesium のカメラ高度（注視点までの距離）の換算。
 *
 * 2D: EPSG:3857 の解像度 res = R0 / 2^zoom（m/px）。地表での実距離はさらに cos(緯度) 倍になる。
 * 3D: 真下を向いたカメラが距離 h から見る地表の縦幅は 2·h·tan(fovy/2)。
 *     これを画面の高さ（px）で割ったものが地表の解像度になる。
 * 両者の地表解像度が一致するように h と zoom を相互に求める。
 */

/** ズーム 0 での解像度（m/px、256px タイル、赤道上） */
const RESOLUTION_AT_ZOOM_0 = 156543.03392804097;

const toRad = (deg: number) => (deg * Math.PI) / 180;

function groundResolution(zoom: number, latitude: number): number {
  return (RESOLUTION_AT_ZOOM_0 / 2 ** zoom) * Math.cos(toRad(latitude));
}

/** ズームレベル → カメラ距離（m） */
export function zoomToHeight(
  zoom: number,
  latitude: number,
  viewportHeightPx: number,
  fovy: number,
): number {
  return (groundResolution(zoom, latitude) * viewportHeightPx) / (2 * Math.tan(fovy / 2));
}

/** カメラ距離（m） → ズームレベル */
export function heightToZoom(
  height: number,
  latitude: number,
  viewportHeightPx: number,
  fovy: number,
): number {
  const resolution = (2 * height * Math.tan(fovy / 2)) / viewportHeightPx;
  return Math.log2((RESOLUTION_AT_ZOOM_0 * Math.cos(toRad(latitude))) / resolution);
}

/** 角度を [0, 360) に正規化する */
export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** 表示位置がほぼ同じか（地図が報告した位置を親がそのまま戻したときに、再移動しないために使う） */
export function isSameView(a: MapView, b: MapView): boolean {
  return (
    Math.abs(a.center[0] - b.center[0]) < 1e-6 &&
    Math.abs(a.center[1] - b.center[1]) < 1e-6 &&
    Math.abs(a.zoom - b.zoom) < 1e-3 &&
    Math.abs(normalizeDegrees(a.heading - b.heading + 180) - 180) < 1e-2 &&
    Math.abs((a.pitch ?? -90) - (b.pitch ?? -90)) < 1e-2
  );
}
