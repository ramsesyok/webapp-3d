// ============================================================
// センサ覆域描画モジュール（Cesium Primitive API / Electron非依存）
//
// 【頂点生成の考え方】
//   センサ位置を原点とするローカルENU座標系で、最大探知距離 range の
//   球面パッチを azimuthSegments × elevationSegments に分割する。
//   球面パッチの外周をセンサ中心へ三角形ファンで接続し、中心点を含む
//   閉じた3Dボリュームとして描画する。
//
//   body座標では +Y を中心方位（北基準で bearing=0）として生成し、
//   heading(bearing), pitch, roll を適用してから
//   Transforms.eastNorthUpToFixedFrame(position) で地球固定座標へ変換する。
// ============================================================

import {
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
  Primitive,
  PrimitiveType,
  Scene,
  Transforms,
} from 'cesium';
import type { SensorCoverageConfig } from './sensorCoverageService';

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
  lineIndices: Uint32Array;
}

const DEFAULT_AZIMUTH_SEGMENTS = 24;
const DEFAULT_ELEVATION_SEGMENTS = 12;
const DEG_TO_RAD = Math.PI / 180;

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

  addSensor(sensor: SensorCoverageConfig): void {
    const scene = this.alive();
    if (!sensor?.id) return;
    if (this.primitives.has(sensor.id)) {
      this.removeById(sensor.id);
    }

    const mesh = this.buildMesh(sensor);
    const color = new Color(sensor.color.red, sensor.color.green, sensor.color.blue, sensor.color.alpha);

    const solidGeometry = this.createGeometry(mesh.flatPositions, mesh.triangleIndices, PrimitiveType.TRIANGLES, mesh.positions);
    const solidInstance = new GeometryInstance({
      geometry: solidGeometry,
      id: sensor.id,
      attributes: {
        color: ColorGeometryInstanceAttribute.fromColor(color),
      },
    });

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
      const outlineColor = new Color(color.red, color.green, color.blue, Math.min(1, color.alpha + 0.45));
      const outlineGeometry = this.createGeometry(mesh.flatPositions, mesh.lineIndices, PrimitiveType.LINES, mesh.positions);
      const outlineInstance = new GeometryInstance({
        geometry: outlineGeometry,
        id: `${sensor.id}:outline`,
        attributes: {
          color: ColorGeometryInstanceAttribute.fromColor(outlineColor),
        },
      });
      outline = new Primitive({
        geometryInstances: outlineInstance,
        appearance: new PerInstanceColorAppearance({
          flat: true,
          translucent: outlineColor.alpha < 1,
        }),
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

  clear(): void {
    const scene = this.alive();
    for (const entry of this.primitives.values()) {
      scene.primitives.remove(entry.solid);
      if (entry.outline) scene.primitives.remove(entry.outline);
    }
    this.primitives.clear();
  }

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
    const lineIndices = this.buildLineIndices();

    return {
      positions,
      flatPositions: new Float64Array(flatPositions),
      triangleIndices: new Uint32Array(triangleIndices),
      lineIndices: new Uint32Array(lineIndices),
    };
  }

  private createRotatedLocalPoint(sensor: SensorCoverageConfig, azimuth: number, elevation: number): Cartesian3 {
    const range = sensor.range;

    // 指定式と同じ北基準角度系。ここでは中心方位を +Y とした body 座標で作り、
    // 後段の bearing 回転で ENU の北基準方位へ向ける。
    const xRight = range * Math.cos(elevation) * Math.sin(azimuth);
    const yForward = range * Math.cos(elevation) * Math.cos(azimuth);
    const zUp = range * Math.sin(elevation);

    const pitch = sensor.pitch * DEG_TO_RAD;
    const roll = sensor.roll * DEG_TO_RAD;
    const bearing = sensor.bearing * DEG_TO_RAD;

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

    for (let azIndex = 0; azIndex < this.azimuthSegments; azIndex += 1) {
      for (let elIndex = 0; elIndex < this.elevationSegments; elIndex += 1) {
        const a = this.gridIndex(azIndex, elIndex);
        const b = this.gridIndex(azIndex + 1, elIndex);
        const c = this.gridIndex(azIndex + 1, elIndex + 1);
        const d = this.gridIndex(azIndex, elIndex + 1);
        indices.push(a, b, c, a, c, d);
      }
    }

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

  private buildLineIndices(): number[] {
    const indices: number[] = [];

    for (let azIndex = 0; azIndex <= this.azimuthSegments; azIndex += 1) {
      for (let elIndex = 0; elIndex < this.elevationSegments; elIndex += 1) {
        indices.push(this.gridIndex(azIndex, elIndex), this.gridIndex(azIndex, elIndex + 1));
      }
    }

    for (let elIndex = 0; elIndex <= this.elevationSegments; elIndex += 1) {
      for (let azIndex = 0; azIndex < this.azimuthSegments; azIndex += 1) {
        indices.push(this.gridIndex(azIndex, elIndex), this.gridIndex(azIndex + 1, elIndex));
      }
    }

    indices.push(
      0, this.gridIndex(0, 0),
      0, this.gridIndex(0, this.elevationSegments),
      0, this.gridIndex(this.azimuthSegments, 0),
      0, this.gridIndex(this.azimuthSegments, this.elevationSegments)
    );

    return indices;
  }

  private createGeometry(
    positions: Float64Array,
    indices: Uint32Array,
    primitiveType: PrimitiveType,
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
      primitiveType,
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
