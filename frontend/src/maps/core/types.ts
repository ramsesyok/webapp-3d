import type { CSSProperties } from 'react';
import type { FeatureCollection, Geometry } from 'geojson';
import type { SensorCoverageConfig } from '../../coverage/sensorCoverageService';
import type { FlightPath } from '../../flightpath/StaticFlightPath';
import type { MapViewHandle } from './viewSnapshot';

export type MapMode = '2d' | '3d';

/**
 * 2D/3D で共通の表示位置。
 * 地図ライブラリごとの表現（OpenLayers のズーム、Cesium のカメラ高度）はここから換算する。
 */
export interface MapView {
  /** 中心座標 [経度, 緯度]（度） */
  center: [number, number];
  /** Web メルカトル（256px タイル）基準のズームレベル。小数可 */
  zoom: number;
  /** 画面上方向の方位（度、北=0、時計回り） */
  heading: number;
  /** カメラの俯角（度、真下=-90）。3D のみで使用し、2D では無視する */
  pitch?: number;
}

/**
 * 地物のプロパティ。スタイルは simplestyle-spec のキーで指定する。
 * https://github.com/mapbox/simplestyle-spec
 */
export interface MapFeatureProperties {
  /** 既定の吹き出しに表示する名前 */
  name?: string;
  /** 既定の吹き出しで名前の下に表示する説明 */
  description?: string;
  'marker-color'?: string;
  /** 点の大きさ */
  'marker-size'?: 'small' | 'medium' | 'large';
  stroke?: string;
  'stroke-width'?: number;
  fill?: string;
  'fill-opacity'?: number;
  /** 点の横に表示する文字（改行で複数行）。点の地物のみ */
  label?: string;
  /** 部品ごとの任意の値（元データの ID など） */
  [key: string]: unknown;
}

/**
 * 地物の集まり。座標は [経度, 緯度, 高さ?]。高さ（地表からの m）は 3D でのみ使い、
 * 線は指定した高さで描き、高さをすべて省略した線は地表に貼り付ける。
 * 多角形は上面をその高さに置いて地表まで立ち上げる。高さがすべて 0 か省略の多角形は地表に貼り付ける。
 */
export type MapFeatureCollection = FeatureCollection<Geometry, MapFeatureProperties>;

/**
 * 地図に重ねるデータ 1 枚分。
 * 地図は同じオブジェクト（参照）の MapLayer を作り直さずに使い回すので、変わらないレイヤーは同じ参照を保つこと
 */
export interface MapLayer {
  id: string;
  data: MapFeatureCollection;
  /** 片方の地図でだけ表示するレイヤーのモード */
  visibleIn?: MapMode;
  /**
   * 点をドラッグで動かせるようにする。
   * - true: 2D で位置（経度・緯度）を動かす（3D では動かせない）
   * - 'height': 3D で高さだけを上下に動かす（2D では動かせない）。点に地面からの縦線と高さ（m）を表示する
   */
  draggable?: boolean | 'height';
  /**
   * マウスの動きに合わせて頻繁に作り直すレイヤー（測定中の線など）。
   * 3D で、前の表示を新しい表示の準備ができるまで残さずにすぐ置き換え、線を待たずに描く
   */
  live?: boolean;
}

/** 地物のクリック */
export interface FeatureClickEvent {
  layerId: string;
  properties: MapFeatureProperties;
  /** 地図内の画面座標（px） */
  x: number;
  y: number;
}

/** クリックした位置にある地物 */
export interface MapClickFeature {
  layerId: string;
  properties: MapFeatureProperties;
  /** 点の地物のとき、その点の位置 [経度, 緯度, 高さ（地表からの m）] */
  position?: [number, number, number];
}

/** 地図のクリック・右クリック（地物の上かどうかにかかわらず呼ばれる） */
export interface MapClickEvent {
  /** クリックした地点 [経度, 緯度]。3D で空をクリックしたときは null */
  coordinates: [number, number] | null;
  /** クリックした位置にある地物 */
  feature?: MapClickFeature;
  /** 地図内の画面座標（px） */
  x: number;
  y: number;
}

/** 地物のドラッグ（draggable なレイヤーの点のみ） */
export interface FeatureDragEvent {
  layerId: string;
  properties: MapFeatureProperties;
  /** 移動先 [経度, 緯度] */
  coordinates: [number, number];
  /** 高さ（地表からの m）。draggable: 'height' のレイヤーのときだけ */
  height?: number;
  /** true はドラッグの終了（指を離した）。false はドラッグ中 */
  end: boolean;
}

/** 地図（BaseMap、内部用）の表示に関する props。MapCanvas が MapProvider の値を渡す */
export interface CommonMapProps {
  /** 2D/3D。既定は '2d'（表示位置は切り替えても引き継ぐ） */
  mode?: MapMode;
  /** 表示位置。値が変わったときにその位置へ移動する */
  view?: MapView;
  /** 初期表示位置 */
  defaultView?: MapView;
  /** 地図の移動が終わったときに呼ばれる */
  onViewChange?: (view: MapView) => void;
  /** 地図の外枠に付ける class。大きさは親要素いっぱいに広がる */
  className?: string;
  style?: CSSProperties;
}

/** 地図の描画完了を示す属性（スクショ撮影スクリプトが待機に使う） */
export const MAP_READY_ATTR = 'data-map-ready';

/** 2D/3D それぞれの地図エンジン（内部用）の props */
export interface EngineProps {
  layers: MapLayer[];
  sensors: readonly SensorCoverageConfig[];
  flightPaths: readonly FlightPath[];
  onViewHandleChange?: (handle: MapViewHandle | null) => void;
  onBasemapError: () => void;
  /** マウント時の表示位置 */
  initialView: MapView;
  /** 値が変わったときに移動する表示位置 */
  view?: MapView;
  onViewChange: (view: MapView) => void;
  onFeatureClick: (event: FeatureClickEvent | null) => void;
  /** 地図のクリック。true を返すとクリックを処理済みとし、地物のクリックとして扱わない */
  onMapClick: (event: MapClickEvent) => boolean;
  onFeatureDrag: (event: FeatureDragEvent) => void;
  /** 地図の右クリック。true を返すと処理済みとし、ブラウザのメニューを出さない */
  onMapContextMenu: (event: MapClickEvent) => boolean;
  /** 地図の上でマウスを動かしたとき。地図の外（3D の空）では null */
  onPointerMove: (coordinates: [number, number] | null) => void;
  /** 地図上のカーソル（CSS の cursor）。省略時は地物の上で pointer */
  cursor?: string;
}
