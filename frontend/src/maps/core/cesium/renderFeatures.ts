import {
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ConstantPositionProperty,
  CustomDataSource,
  EllipsoidalOccluder,
  Entity,
  LabelStyle,
  PolygonHierarchy,
  VerticalOrigin,
  type DataSource,
  type Scene,
} from 'cesium';
import type { Geometry, Position } from 'geojson';
import { resolveStyle } from '../style';
import type { MapFeatureProperties, MapLayer } from '../types';

/** エンティティ → 元のレイヤー ID と地物プロパティ（クリック時に使う） */
export const entityProperties = new WeakMap<
  Entity,
  { layerId: string; properties: MapFeatureProperties; draggable: MapLayer['draggable'] }
>();

/** 高さをドラッグできる点（draggable: 'height'）。ドラッグ中はこの値を書き換えると、点・縦線・高さの表示が追従する */
export interface HeightHandle {
  lon: number;
  lat: number;
  height: number;
  position: ConstantPositionProperty;
}
export const heightHandles = new WeakMap<Entity, HeightHandle>();

type PointVisibility = (position: Cartesian3) => boolean;

/** 高さをドラッグできる点：点・地面からの縦線・高さの表示をまとめて 1 つのエンティティにする */
function heightHandleOptions(p: Position, color: Color, pixelSize: number, isPointVisible: PointVisibility) {
  const handle: HeightHandle = {
    lon: p[0],
    lat: p[1],
    height: p[2] ?? 0,
    position: new ConstantPositionProperty(toCartesian(p)),
  };
  const visibilityPosition = new Cartesian3();
  const show = new CallbackProperty(
    (time) => isPointVisible(handle.position.getValue(time, visibilityPosition)),
    false,
  );
  const options: Entity.ConstructorOptions = {
    position: handle.position,
    point: {
      show,
      pixelSize,
      color,
      outlineColor: Color.WHITE,
      outlineWidth: 2,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    // ドラッグ中に作り直さずに済むよう、縦線と高さの表示は CallbackProperty で毎フレーム読む
    polyline: {
      positions: new CallbackProperty(
        () => [
          Cartesian3.fromDegrees(handle.lon, handle.lat, 0),
          Cartesian3.fromDegrees(handle.lon, handle.lat, handle.height),
        ],
        false,
      ),
      width: 2,
      material: color.withAlpha(0.9),
    },
    label: {
      show,
      text: new CallbackProperty(() => `${Math.round(handle.height)} m`, false),
      font: '600 13px sans-serif',
      fillColor: Color.WHITE,
      outlineColor: Color.BLACK,
      outlineWidth: 3,
      style: LabelStyle.FILL_AND_OUTLINE,
      showBackground: true,
      backgroundColor: Color.BLACK.withAlpha(0.55),
      verticalOrigin: VerticalOrigin.BOTTOM,
      pixelOffset: new Cartesian2(0, -pixelSize),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  };
  return { handle, options };
}

/** 点の横に出す文字（properties.label）。見た目は 2D（core/ol/renderFeatures.ts）とそろえる */
function labelOptions(text: string, markerRadius: number, show: CallbackProperty): Entity.ConstructorOptions['label'] {
  return {
    show,
    text,
    font: '600 13px sans-serif',
    fillColor: Color.WHITE,
    showBackground: true,
    backgroundColor: Color.BLACK.withAlpha(0.7),
    backgroundPadding: new Cartesian2(6, 3),
    verticalOrigin: VerticalOrigin.BOTTOM,
    pixelOffset: new Cartesian2(0, -(markerRadius + 6)),
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  };
}

/** 座標の 3 番目の値（地表からの高さ m）を使う。height を指定するとそれで置き換える */
const toCartesian = (p: Position, height = p[2] ?? 0) => Cartesian3.fromDegrees(p[0], p[1], height);
const toCartesians = (ps: Position[], height?: number) => ps.map((p) => toCartesian(p, height));
const hasHeight = (ps: Position[]) => ps.some((p) => (p[2] ?? 0) > 0);

function addGeometry(
  source: CustomDataSource,
  geometry: Geometry,
  props: MapFeatureProperties,
  layer: MapLayer,
  isPointVisible: PointVisibility,
): void {
  const s = resolveStyle(props);
  const stroke = Color.fromCssColorString(s.stroke);
  const add = (options: Entity.ConstructorOptions) => {
    const entity = source.entities.add(new Entity(options));
    entityProperties.set(entity, { layerId: layer.id, properties: props, draggable: layer.draggable });
    return entity;
  };

  switch (geometry.type) {
    case 'Point':
    case 'MultiPoint': {
      const points = geometry.type === 'Point' ? [geometry.coordinates] : geometry.coordinates;
      for (const p of points) {
        if (layer.draggable === 'height') {
          const { handle, options } = heightHandleOptions(
            p,
            Color.fromCssColorString(s.markerColor),
            s.markerRadius * 2,
            isPointVisible,
          );
          heightHandles.set(add(options), handle);
          continue;
        }
        const position = toCartesian(p);
        const show = new CallbackProperty(() => isPointVisible(position), false);
        add({
          position,
          point: {
            show,
            pixelSize: s.markerRadius * 2,
            color: Color.fromCssColorString(s.markerColor),
            outlineColor: Color.WHITE,
            outlineWidth: 2,
            // 手前の点を地表や立ち上げた多角形の中でも表示し、地球による遮蔽は show で判定する。
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          ...(props.label ? { label: labelOptions(props.label, s.markerRadius, show) } : {}),
        });
      }
      break;
    }
    case 'LineString':
    case 'MultiLineString': {
      const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
      for (const line of lines) {
        if (layer.live) {
          // 頻繁に作り直す線は、毎フレーム読む値（CallbackProperty）にして、作り終わるのを待たずに描く
          const positions = toCartesians(line);
          add({
            polyline: {
              positions: new CallbackProperty(() => positions, false),
              width: s.strokeWidth,
              material: stroke,
              // 地表（高さ 0）の線が地面に隠れないようにする
              depthFailMaterial: stroke,
            },
          });
          continue;
        }
        // 高さを持つ線は各点の高さで描き、持たない線は地表に貼り付ける
        const hasAltitude = line.some((position) => position[2] !== undefined);
        add({
          polyline: {
            positions: toCartesians(line),
            width: s.strokeWidth,
            material: stroke,
            clampToGround: !hasAltitude,
          },
        });
      }
      break;
    }
    case 'Polygon':
    case 'MultiPolygon': {
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      for (const [outer, ...holes] of polygons) {
        const rings = [outer, ...holes];
        const raised = rings.some(hasHeight);
        const material = Color.fromCssColorString(s.fill).withAlpha(s.fillOpacity);
        if (!raised) {
          add({
            polygon: {
              hierarchy: new PolygonHierarchy(
                toCartesians(outer, 0),
                holes.map((h) => new PolygonHierarchy(toCartesians(h, 0))),
              ),
              material,
            },
          });
        } else {
          // 上面を各点の高さに置き、地表まで立ち上げる。outline は側面の縦の辺も描く（太さは 1px 固定）
          add({
            polygon: {
              hierarchy: new PolygonHierarchy(
                toCartesians(outer),
                holes.map((h) => new PolygonHierarchy(toCartesians(h))),
              ),
              material,
              perPositionHeight: true,
              extrudedHeight: 0,
              outline: true,
              outlineColor: stroke,
            },
          });
        }
        // 地表に貼り付けたポリゴンは outline を描けないため、外周を線で描く。立ち上げたものは上面にも描く
        for (const ring of rings) {
          add({
            polyline: {
              positions: toCartesians(ring, 0),
              width: s.strokeWidth,
              material: stroke,
              clampToGround: true,
            },
          });
          if (raised) {
            add({ polyline: { positions: toCartesians(ring), width: s.strokeWidth, material: stroke } });
          }
        }
      }
      break;
    }
    case 'GeometryCollection':
      for (const g of geometry.geometries) addGeometry(source, g, props, layer, isPointVisible);
      break;
  }
}

/** MapLayer（GeoJSON、経度・緯度）を Cesium のエンティティに変換する */
export function createFeatureDataSource(layer: MapLayer, scene: Scene): DataSource {
  const source = new CustomDataSource(layer.id);
  const occluder = new EllipsoidalOccluder(scene.globe.ellipsoid, scene.camera.positionWC);
  const isPointVisible = (position: Cartesian3) => {
    const cameraPosition = scene.camera.positionWC;
    if (!Cartesian3.equals(cameraPosition, occluder.cameraPosition)) occluder.cameraPosition = cameraPosition;
    return occluder.isPointVisible(position);
  };
  for (const feature of layer.data.features) {
    if (feature.geometry) addGeometry(source, feature.geometry, feature.properties ?? {}, layer, isPointVisible);
  }
  return source;
}
