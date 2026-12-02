import type { MapView } from './types';

type Vector3 = [number, number, number];

/** 3D 同士では世界座標のカメラ姿勢を使い、2D が関わるときは共通の MapView を使う。 */
export type ViewSnapshot =
  | { mode: '2d'; view: MapView }
  | { mode: '3d'; view: MapView; camera: { position: Vector3; direction: Vector3; up: Vector3 } };

/** 画面を離れた処理から、表示中の地図をその場で読み取り・更新する。 */
export interface MapViewHandle {
  read(): ViewSnapshot | undefined;
  apply(snapshot: ViewSnapshot): void;
}
