import { formatCoord, formatHeight } from '../../core/coordinates';

/** 位置 [経度, 緯度, 高さ（地表からの m）] */
export type MapPosition = [number, number, number];

/** 測るもの。'distance' は距離、'bearing' は真北からの角度（方位角） */
export type MeasureKind = 'distance' | 'bearing';

/** 右クリックで開いたメニュー */
export interface ContextMenuTarget {
  /** 右クリックした位置。マーカー（点の地物）のときはマーカーの位置（高さを含む）。3D で空を右クリックしたときは null */
  position: MapPosition | null;
  /** 右クリックしたマーカーの名前（マーカーでないとき・名前のないときは undefined） */
  featureName?: string;
  /** マーカーを右クリックしたか */
  onFeature: boolean;
  /** 地図内の画面座標（px）。メニューを出す位置 */
  x: number;
  y: number;
}

/** 測定（1 件だけ）。起点から終点まで */
export interface Measurement {
  kind: MeasureKind;
  /** 起点（右クリックした位置、またはマーカーの位置） */
  origin: MapPosition;
  /** 起点のマーカーの名前 */
  originName?: string;
  /** 終点（地図のクリックで決める。高さは 0）。決まるまでは null で、マウスの位置までを測る */
  target: MapPosition | null;
}

/** 測定の結果 */
export interface MeasureResult {
  /** 地表の距離（m）。楕円体（GRS80）の上の最短距離 */
  groundDistance: number;
  /** 高さの差を含めた直線の距離（m） */
  slantDistance: number;
  /** 高さの差（終点 − 起点、m） */
  heightDifference: number;
  /** 起点から終点への方位角（度、真北=0、時計回り、0 以上 360 未満） */
  bearing: number;
}

/** 緯度・経度のコピー */
export interface CopiedCoordinates {
  /** コピーした（コピーしようとした）文字列 */
  text: string;
  /** コピーできたか。false のときは text を表示して手で選んでもらう */
  ok: boolean;
}

// ---- 計算（地図ライブラリに依存しない） ----

/** GRS80 楕円体（測地系 JGD2011 / 国土地理院の距離計算と同じ） */
const A = 6_378_137;
const F = 1 / 298.257222101;
const B = A * (1 - F);
const EARTH_RADIUS = 6_371_008.8;
const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const normalize = (d: number) => ((d % 360) + 360) % 360;

/** Vincenty の式で、楕円体上の 2 点間の距離（m）と起点での方位角（度）を求める。収束しないとき（ほぼ地球の裏側）は null */
function vincentyInverse(lon1: number, lat1: number, lon2: number, lat2: number) {
  const L = rad(lon2 - lon1);
  const U1 = Math.atan((1 - F) * Math.tan(rad(lat1)));
  const U2 = Math.atan((1 - F) * Math.tan(rad(lat2)));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);

  let lambda = L;
  let sinLambda = 0;
  let cosLambda = 0;
  let sinSigma = 0;
  let cosSigma = 0;
  let sigma = 0;
  let cos2Alpha = 0;
  let cos2SigmaM = 0;
  for (let i = 0; i < 200; i++) {
    sinLambda = Math.sin(lambda);
    cosLambda = Math.cos(lambda);
    sinSigma = Math.hypot(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda);
    if (sinSigma === 0) return { distance: 0, azimuth: 0 };
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    cos2Alpha = 1 - sinAlpha * sinAlpha;
    // 赤道上の 2 点では cos2Alpha が 0
    cos2SigmaM = cos2Alpha !== 0 ? cosSigma - (2 * sinU1 * sinU2) / cos2Alpha : 0;
    const C = (F / 16) * cos2Alpha * (4 + F * (4 - 3 * cos2Alpha));
    const prev = lambda;
    lambda =
      L +
      (1 - C) *
        F *
        sinAlpha *
        (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    if (Math.abs(lambda - prev) < 1e-12) {
      const u2 = (cos2Alpha * (A * A - B * B)) / (B * B);
      const a = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
      const b = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
      const deltaSigma =
        b *
        sinSigma *
        (cos2SigmaM +
          (b / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
              (b / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
      const azimuth = Math.atan2(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda);
      return { distance: B * a * (sigma - deltaSigma), azimuth: normalize(deg(azimuth)) };
    }
  }
  return null;
}

/** 球として計算する（Vincenty の式が収束しないときの代わり） */
function sphericalInverse(lon1: number, lat1: number, lon2: number, lat2: number) {
  const [p1, p2, dl] = [rad(lat1), rad(lat2), rad(lon2 - lon1)];
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const distance = 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return { distance, azimuth: normalize(deg(Math.atan2(y, x))) };
}

/**
 * 2 点間の距離と方位角を求める。
 * 地表の距離と方位角は楕円体（GRS80）で計算し、直線の距離は地表の距離と高さの差から求める
 */
export function measureBetween(origin: MapPosition, target: MapPosition): MeasureResult {
  const [lon1, lat1, h1] = origin;
  const [lon2, lat2, h2] = target;
  const { distance, azimuth } =
    vincentyInverse(lon1, lat1, lon2, lat2) ?? sphericalInverse(lon1, lat1, lon2, lat2);
  const heightDifference = h2 - h1;
  return {
    groundDistance: distance,
    slantDistance: Math.hypot(distance, heightDifference),
    heightDifference,
    bearing: azimuth,
  };
}

/** 起点から真北へ distance（m）進んだ点 [経度, 緯度]（角度の測定で、北の向きを示す線に使う） */
export function northOf(origin: MapPosition, distance: number): [number, number] {
  return [origin[0], Math.min(89.9, origin[1] + deg(distance / EARTH_RADIUS))];
}

/** 距離の表示（例「850 m」「1.312 km」「12.34 km」「123.4 km」。10 km 未満は m の桁まで出す） */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 3 : km < 100 ? 2 : 1)} km`;
}

/** 角度の表示（例「45.2°」）。小数 1 桁で、360.0° は 0.0° にする */
export function formatBearing(degrees: number): string {
  const rounded = Math.round(degrees * 10) / 10;
  return `${(rounded >= 360 ? 0 : rounded).toFixed(1)}°`;
}

/** 緯度・経度の表示（Google マップと同じ「緯度, 経度」の順。小数 6 桁。例「35.681200, 139.767100」） */
export function formatLatLon(position: readonly number[]): string {
  return `${formatCoord(position[1])}, ${formatCoord(position[0])}`;
}

/** 高さの差がないとみなす値（m）。これより小さければ距離は 1 つだけ表示する */
const SAME_HEIGHT = 0.05;

/**
 * 測定の結果の表示（地図の文字と同じ。改行で複数行）。
 * 距離は、高さの差があるときは地表の距離・直線の距離・高低差を出す
 */
export function formatMeasureResult(kind: MeasureKind, result: MeasureResult): string {
  if (kind === 'bearing') return `真北から ${formatBearing(result.bearing)}`;
  const dh = result.heightDifference;
  if (Math.abs(dh) < SAME_HEIGHT) return `距離 ${formatDistance(result.groundDistance)}`;
  return [
    `地表距離 ${formatDistance(result.groundDistance)}`,
    `直線距離 ${formatDistance(result.slantDistance)}`,
    `高低差 ${dh > 0 ? '+' : '−'}${formatHeight(Math.abs(dh))} m`,
  ].join('\n');
}
