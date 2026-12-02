// SensorCoverageConfig を受け取り、CesiumのSceneに立体覆域を描く。
// 探知距離を半径とする球面の一部を格子に分け、その外周をセンサー位置につないで立体を閉じる。
// 頂点は +Y を正面とするセンサー座標で作り、姿勢を反映したローカルENU座標（東・北・上）を経て、
// Cesiumで描画できる地球固定座標に変換する。

import {
  ArcType,
  BoundingSphere,
  Cartesian3,
  Color,
  ColorGeometryInstanceAttribute,
  ComponentDatatype,
  Geometry,
  GeometryAttribute,
  GeometryAttributes,
  GeometryInstance,
  Matrix4,
  PerInstanceColorAppearance,
  PolylineColorAppearance,
  PolylineGeometry,
  Primitive,
  PrimitiveType,
  Scene,
  Transforms,
} from 'cesium';
import type { SensorCoverageConfig } from './sensorCoverageService';

/** 球面の分割数。増やすと滑らかになり、メッシュの頂点と輪郭の線分が増える。 */
export interface SensorCoveragePrimitiveOptions {
  azimuthSegments?: number;
  elevationSegments?: number;
}

interface SensorPrimitiveEntry {
  solid: Primitive;
  outline?: Primitive;
}

interface MeshBuildResult {
  positions: Cartesian3[];
  flatPositions: Float64Array;
  triangleIndices: Uint32Array;
}

const DEFAULT_AZIMUTH_SEGMENTS = 24;
const DEFAULT_ELEVATION_SEGMENTS = 12;
const DEG_TO_RAD = Math.PI / 180;

/**
 * センサーIDごとに塗りと輪郭のPrimitiveを管理する。
 * CesiumMap は設定の変更時に clear と addSensors を呼び、Viewer の破棄前に destroy を呼ぶ。
 */
export class SensorCoveragePrimitive {
  private scene: Scene | null;
  private readonly primitives: Map<string, SensorPrimitiveEntry>;
  private readonly azimuthSegments: number;
  private readonly elevationSegments: number;

  constructor(scene: Scene, options: SensorCoveragePrimitiveOptions = {}) {
    if (!scene) {
      throw new Error('[SensorCoveragePrimitive] Cesium Scene が必要です。');
    }
    this.scene = scene;
    this.primitives = new Map<string, SensorPrimitiveEntry>();
    this.azimuthSegments = Math.max(1, Math.floor(options.azimuthSegments ?? DEFAULT_AZIMUTH_SEGMENTS));
    this.elevationSegments = Math.max(1, Math.floor(options.elevationSegments ?? DEFAULT_ELEVATION_SEGMENTS));
  }

  addSensors(sensors: readonly SensorCoverageConfig[]): void {
    this.alive();
    if (!Array.isArray(sensors)) return;
    for (const sensor of sensors) {
      this.addSensor(sensor);
    }
  }

  /** 覆域を追加する。同じIDがあれば、塗りと輪郭を新しい設定で置き換える。 */
  addSensor(sensor: SensorCoverageConfig): void {
    const scene = this.alive();
    if (!sensor?.id) return;
    if (this.primitives.has(sensor.id)) {
      this.removeById(sensor.id);
    }

    const mesh = this.buildMesh(sensor);
    const color = new Color(sensor.color.red, sensor.color.green, sensor.color.blue, sensor.color.alpha);

    const solidGeometry = this.createGeometry(mesh.flatPositions, mesh.triangleIndices, mesh.positions);
    const solidInstance = new GeometryInstance({
      geometry: solidGeometry,
      id: sensor.id,
      attributes: {
        color: ColorGeometryInstanceAttribute.fromColor(color),
      },
    });

    // 生成済みの三角形メッシュを同期で渡す。3D覆域は表示専用なのでピッキングを無効にする。
    const solid = new Primitive({
      geometryInstances: solidInstance,
      appearance: new PerInstanceColorAppearance({
        flat: true,
        translucent: color.alpha < 1,
        closed: true,
      }),
      asynchronous: false,
      allowPicking: false,
    });

    scene.primitives.add(solid);

    let outline: Primitive | undefined;
    if (sensor.showOutline) {
      const rgba = sensor.outlineColor;
      const outlineColor = rgba
        ? new Color(rgba.red, rgba.green, rgba.blue, rgba.alpha)
        : color.withAlpha(Math.min(1, color.alpha + 0.45));
      // ArcType.NONE で地球に沿う補間を省き、ポリラインをメッシュの辺に合わせる。
      const geometryInstances = this.buildOutlinePaths(mesh.positions).map((positions) => new GeometryInstance({
        geometry: new PolylineGeometry({
          positions,
          arcType: ArcType.NONE,
          width: sensor.outlineWidth ?? 1,
          vertexFormat: PolylineColorAppearance.VERTEX_FORMAT,
        }),
        attributes: {
          color: ColorGeometryInstanceAttribute.fromColor(outlineColor),
        },
      }));
      outline = new Primitive({
        geometryInstances,
        appearance: new PolylineColorAppearance({ translucent: outlineColor.alpha < 1 }),
        asynchronous: false,
        allowPicking: false,
      });
      scene.primitives.add(outline);
    }

    this.primitives.set(sensor.id, { solid, ...(outline ? { outline } : {}) });
  }

  removeById(id: string): boolean {
    const scene = this.alive();
    const entry = this.primitives.get(id);
    if (!entry) return false;
    scene.primitives.remove(entry.solid);
    if (entry.outline) scene.primitives.remove(entry.outline);
    this.primitives.delete(id);
    return true;
  }

  /** 描画オブジェクトをSceneから外し、次の設定を同じインスタンスに追加できるようにする。 */
  clear(): void {
    const scene = this.alive();
    for (const entry of this.primitives.values()) {
      scene.primitives.remove(entry.solid);
      if (entry.outline) scene.primitives.remove(entry.outline);
    }
    this.primitives.clear();
  }

  /** Sceneの破棄前に呼び、管理している描画オブジェクトとSceneへの参照を解放する。 */
  destroy(): void {
    if (!this.scene) return;
    this.clear();
    this.scene = null;
  }

  private buildMesh(sensor: SensorCoverageConfig): MeshBuildResult {
    const origin = Cartesian3.fromDegrees(
      sensor.position.longitude,
      sensor.position.latitude,
      sensor.position.height
    );
    const enuToFixed = Transforms.eastNorthUpToFixedFrame(origin);
    const azimuthHalf = sensor.azimuthAngle * 0.5 * DEG_TO_RAD;
    const elevationStart = -sensor.elevationAngle * 0.5 * DEG_TO_RAD;
    const elevationEnd = sensor.elevationAngle * 0.5 * DEG_TO_RAD;

    // 頂点0をセンサー位置に割り当て、残りに方位角・仰角の格子を並べる。
    const center = Matrix4.multiplyByPoint(enuToFixed, Cartesian3.ZERO, new Cartesian3());
    const positions: Cartesian3[] = [center];
    const flatPositions: number[] = [center.x, center.y, center.z];

    for (let azIndex = 0; azIndex <= this.azimuthSegments; azIndex += 1) {
      const tAz = azIndex / this.azimuthSegments;
      const azimuth = -azimuthHalf + (azimuthHalf * 2 * tAz);

      for (let elIndex = 0; elIndex <= this.elevationSegments; elIndex += 1) {
        const tEl = elIndex / this.elevationSegments;
        const elevation = elevationStart + ((elevationEnd - elevationStart) * tEl);
        const local = this.createRotatedLocalPoint(sensor, azimuth, elevation);
        const fixed = Matrix4.multiplyByPoint(enuToFixed, local, new Cartesian3());
        positions.push(fixed);
        flatPositions.push(fixed.x, fixed.y, fixed.z);
      }
    }

    const triangleIndices = this.buildTriangleIndices();

    return {
      positions,
      flatPositions: new Float64Array(flatPositions),
      triangleIndices: new Uint32Array(triangleIndices),
    };
  }

  private createRotatedLocalPoint(sensor: SensorCoverageConfig, azimuth: number, elevation: number): Cartesian3 {
    const range = sensor.range;

    // センサー座標では +X が右、+Y が正面、+Z が上。角度は格子の中心を基準にする。
    const xRight = range * Math.cos(elevation) * Math.sin(azimuth);
    const yForward = range * Math.cos(elevation) * Math.cos(azimuth);
    const zUp = range * Math.sin(elevation);

    const pitch = sensor.pitch * DEG_TO_RAD;
    const roll = sensor.roll * DEG_TO_RAD;
    const bearing = sensor.bearing * DEG_TO_RAD;

    // ピッチ、ロール、北を基準とした時計回りの方位の順に回転し、ENU座標を求める。
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const pitchedY = yForward * cosPitch - zUp * sinPitch;
    const pitchedZ = yForward * sinPitch + zUp * cosPitch;

    const cosRoll = Math.cos(roll);
    const sinRoll = Math.sin(roll);
    const rolledX = xRight * cosRoll + pitchedZ * sinRoll;
    const rolledZ = -xRight * sinRoll + pitchedZ * cosRoll;

    const cosBearing = Math.cos(bearing);
    const sinBearing = Math.sin(bearing);
    const xEast = rolledX * cosBearing + pitchedY * sinBearing;
    const yNorth = -rolledX * sinBearing + pitchedY * cosBearing;

    return new Cartesian3(xEast, yNorth, rolledZ);
  }

  private buildTriangleIndices(): number[] {
    const indices: number[] = [];

    // 球面の格子1マスを2枚の三角形に分ける。
    for (let azIndex = 0; azIndex < this.azimuthSegments; azIndex += 1) {
      for (let elIndex = 0; elIndex < this.elevationSegments; elIndex += 1) {
        const a = this.gridIndex(azIndex, elIndex);
        const b = this.gridIndex(azIndex + 1, elIndex);
        const c = this.gridIndex(azIndex + 1, elIndex + 1);
        const d = this.gridIndex(azIndex, elIndex + 1);
        indices.push(a, b, c, a, c, d);
      }
    }

    // 格子の四辺を頂点0につなぐ三角形で、立体の側面を閉じる。
    for (let elIndex = 0; elIndex < this.elevationSegments; elIndex += 1) {
      indices.push(0, this.gridIndex(0, elIndex + 1), this.gridIndex(0, elIndex));
      indices.push(0, this.gridIndex(this.azimuthSegments, elIndex), this.gridIndex(this.azimuthSegments, elIndex + 1));
    }

    for (let azIndex = 0; azIndex < this.azimuthSegments; azIndex += 1) {
      indices.push(0, this.gridIndex(azIndex, 0), this.gridIndex(azIndex + 1, 0));
      indices.push(0, this.gridIndex(azIndex + 1, this.elevationSegments), this.gridIndex(azIndex, this.elevationSegments));
    }

    return indices;
  }

  /** 球面の格子線とセンサー位置から四隅への線に、塗りと同じ頂点を使う。 */
  private buildOutlinePaths(positions: Cartesian3[]): Cartesian3[][] {
    const paths: Cartesian3[][] = [];

    for (let azIndex = 0; azIndex <= this.azimuthSegments; azIndex += 1) {
      paths.push(Array.from({ length: this.elevationSegments + 1 },
        (_, elIndex) => positions[this.gridIndex(azIndex, elIndex)]));
    }

    for (let elIndex = 0; elIndex <= this.elevationSegments; elIndex += 1) {
      paths.push(Array.from({ length: this.azimuthSegments + 1 },
        (_, azIndex) => positions[this.gridIndex(azIndex, elIndex)]));
    }

    for (const azIndex of [0, this.azimuthSegments]) {
      for (const elIndex of [0, this.elevationSegments]) {
        paths.push([positions[0], positions[this.gridIndex(azIndex, elIndex)]]);
      }
    }
    return paths;
  }

  private createGeometry(
    positions: Float64Array,
    indices: Uint32Array,
    boundingPositions: Cartesian3[]
  ): Geometry {
    const attributes = new GeometryAttributes();
    attributes.position = new GeometryAttribute({
      componentDatatype: ComponentDatatype.DOUBLE,
      componentsPerAttribute: 3,
      values: positions,
    });

    return new Geometry({
      attributes,
      indices,
      primitiveType: PrimitiveType.TRIANGLES,
      boundingSphere: BoundingSphere.fromPoints(boundingPositions),
    });
  }

  private gridIndex(azIndex: number, elIndex: number): number {
    return 1 + (azIndex * (this.elevationSegments + 1)) + elIndex;
  }

  private alive(): Scene {
    if (!this.scene) {
      throw new Error('[SensorCoveragePrimitive] 既に破棄されています。');
    }
    return this.scene;
  }
}

export default SensorCoveragePrimitive;
