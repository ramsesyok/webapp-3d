import {
  Cartesian3,
  Color,
  ColorGeometryInstanceAttribute,
  GeometryInstance,
  GroundPolylineGeometry,
  GroundPolylinePrimitive,
  PolylineColorAppearance,
  PolylineGeometry,
  Primitive,
  type PrimitiveCollection,
  type Scene,
} from 'cesium';

/** [経度, 緯度, 高さ(m)]。高さはWGS 84楕円体基準。経度・緯度の単位は度。 */
export type FlightPathPosition = readonly [longitude: number, latitude: number, height?: number];

/** 確定した経路1本分。頂点は始点から終点の順に並べ、線幅はpxで指定する。 */
export interface FlightPath {
  name?: string;
  positions: readonly FlightPathPosition[];
  color?: string;
  width?: number;
}

interface PathBatch {
  collection: PrimitiveCollection;
  primitive: Primitive | GroundPolylinePrimitive;
}

/**
 * 確定した複数の経路を Cesium Primitive API でまとめて描画する。
 * このアプリでは flightPathService がGeoJSONを座標列に変換し、CesiumMap が描画と破棄を指示する。
 * 転用時は Scene と座標列を渡せば使える。更新時はバッチを作り直すため、更新頻度の低い経路に適する。
 */
export class StaticFlightPath {
  // 表示中のバッチと準備中のバッチを分け、差し替えの途中で経路が消えるのを防ぐ。
  private current: PathBatch[] = [];
  private pending: PathBatch[] = [];
  private stopWaiting?: () => void;
  private readonly pathNames = new WeakMap<object, string>();

  constructor(private readonly scene: Scene) {}

  /** 経路の差し替えが完了したかを、地図側の描画完了判定に渡す。 */
  get ready(): boolean {
    return this.pending.length === 0;
  }

  /** 表示する配列を一括で差し替える。空配列を渡すと全経路を消す。 */
  setPaths(paths: readonly FlightPath[]): void {
    const batches = this.buildBatches(paths);
    // 準備中に再更新された場合は、前の準備を取り消して最新の経路を使う。
    this.cancelPending();
    if (!batches.length) {
      this.remove(this.current);
      this.current = [];
      this.scene.requestRender();
      return;
    }

    this.pending = batches;
    for (const { collection, primitive } of batches) collection.add(primitive);
    // 地表用と高度付きの両方が描画可能になったフレームの後処理で、前のバッチを外す。
    this.stopWaiting = this.scene.postRender.addEventListener(() => {
      if (!this.pending.every(({ primitive }) => primitive.ready)) return;
      this.remove(this.current);
      this.current = this.pending;
      this.pending = [];
      this.stopWaiting?.();
      this.stopWaiting = undefined;
      this.scene.requestRender();
    });
    this.scene.requestRender();
  }

  /** CesiumMap が吹き出しを表示できるよう、Scene.pick の id から経路名を引く。 */
  getPathName(pickedId: unknown): string | undefined {
    return pickedId !== null && typeof pickedId === 'object' ? this.pathNames.get(pickedId) : undefined;
  }

  /** Sceneの破棄前に呼び出す。描画待ちのリスナーと登録済みのバッチを取り除く。 */
  destroy(): void {
    this.cancelPending();
    this.remove(this.current);
    this.current = [];
    this.scene.requestRender();
  }

  private cancelPending(): void {
    this.stopWaiting?.();
    this.stopWaiting = undefined;
    this.remove(this.pending);
    this.pending = [];
  }

  private remove(batches: PathBatch[]): void {
    for (const { collection, primitive } of batches) collection.remove(primitive);
  }

  private buildBatches(paths: readonly FlightPath[]): PathBatch[] {
    const elevated = { instances: [] as GeometryInstance[], translucent: false };
    const ground = { instances: [] as GeometryInstance[], translucent: false };
    for (const path of paths) {
      if (path.positions.length < 2) continue;
      // 一部の頂点だけ高さを省略した場合は、その頂点を楕円体上の0mに置く。
      const positions = path.positions.map(([lon, lat, height = 0]) => Cartesian3.fromDegrees(lon, lat, height));
      if (positions.every((point) => Cartesian3.equals(point, positions[0]))) continue;
      // 全点で高さを省略した経路は地表に沿わせる。明示された0mは高さ指定として扱う。
      const hasHeight = path.positions.some((point) => point[2] !== undefined);
      const color = Color.fromCssColorString(path.color ?? '#6636b3') ?? Color.WHITE;
      const width = path.width ?? 3;
      const geometry = hasHeight
        ? new PolylineGeometry({ positions, width, vertexFormat: PolylineColorAppearance.VERTEX_FORMAT })
        : new GroundPolylineGeometry({ positions, width });
      // 表示名と独立したピッキング用IDとして、経路ごとに別のオブジェクトを割り当てる。
      const id = {};
      if (path.name !== undefined) this.pathNames.set(id, path.name);
      const batch = hasHeight ? elevated : ground;
      batch.instances.push(new GeometryInstance({
        geometry,
        id,
        attributes: { color: ColorGeometryInstanceAttribute.fromColor(color) },
      }));
      batch.translucent ||= color.alpha < 1;
    }

    // 種類ごとに1つのPrimitiveへまとめ、ジオメトリの準備をCesiumのワーカーに任せる。
    const result: PathBatch[] = [];
    if (elevated.instances.length) {
      result.push({
        collection: this.scene.primitives,
        primitive: new Primitive({
          geometryInstances: elevated.instances,
          appearance: new PolylineColorAppearance({ translucent: elevated.translucent }),
          asynchronous: true,
        }),
      });
    }
    if (ground.instances.length) {
      result.push({
        collection: this.scene.groundPrimitives,
        primitive: new GroundPolylinePrimitive({
          geometryInstances: ground.instances,
          appearance: new PolylineColorAppearance({ translucent: ground.translucent }),
          asynchronous: true,
        }),
      });
    }
    return result;
  }
}
