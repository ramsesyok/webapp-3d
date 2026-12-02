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

/** 確定した複数の経路をまとめて描く。データの取得・変換や時系列での更新は呼び出し側が扱う。 */
export class StaticFlightPath {
  private current: PathBatch[] = [];
  private pending: PathBatch[] = [];
  private stopWaiting?: () => void;
  private readonly pathNames = new WeakMap<object, string>();

  constructor(private readonly scene: Scene) {}

  get ready(): boolean {
    return this.pending.length === 0;
  }

  /** 表示する配列を一括で差し替える。空配列を渡すと全経路を消す。 */
  setPaths(paths: readonly FlightPath[]): void {
    const batches = this.buildBatches(paths);
    this.cancelPending();
    if (!batches.length) {
      this.remove(this.current);
      this.current = [];
      this.scene.requestRender();
      return;
    }

    this.pending = batches;
    for (const { collection, primitive } of batches) collection.add(primitive);
    // ワーカーの準備中は前の経路を保持し、新しい経路が揃ったフレームで差し替える。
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

  /** Scene.pick の id から、このクラスが描いた経路の名前を引く。 */
  getPathName(pickedId: unknown): string | undefined {
    return pickedId !== null && typeof pickedId === 'object' ? this.pathNames.get(pickedId) : undefined;
  }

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
      const positions = path.positions.map(([lon, lat, height = 0]) => Cartesian3.fromDegrees(lon, lat, height));
      if (positions.every((point) => Cartesian3.equals(point, positions[0]))) continue;
      const hasHeight = path.positions.some((point) => point[2] !== undefined);
      const color = Color.fromCssColorString(path.color ?? '#6636b3') ?? Color.WHITE;
      const width = path.width ?? 3;
      const geometry = hasHeight
        ? new PolylineGeometry({ positions, width, vertexFormat: PolylineColorAppearance.VERTEX_FORMAT })
        : new GroundPolylineGeometry({ positions, width });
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
