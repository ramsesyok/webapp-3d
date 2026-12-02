import { offset } from 'ol/sphere';
import { useMemo } from 'react';
import { useMapLayers, type MapLayer } from '../maps';
import type { SensorCoverageConfig } from './sensorCoverageService';

const SEGMENTS = 48;
const RADIANS_PER_DEGREE = Math.PI / 180;

/** センサーの方位・開き角・探知距離から、2D地図用の扇形の外周を作る。 */
function sectorRing(sensor: SensorCoverageConfig) {
  const origin = [sensor.position.longitude, sensor.position.latitude];
  const firstBearing = sensor.bearing - sensor.azimuthAngle / 2;
  const arc = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
    const bearing = firstBearing + sensor.azimuthAngle * i / SEGMENTS;
    const [longitude, latitude] = offset(origin, sensor.range, bearing * RADIANS_PER_DEGREE);
    // 経度をセンサーの周辺にそろえ、日付変更線をまたぐ扇形が世界を横切るのを防ぐ。
    const delta = ((longitude - origin[0] + 540) % 360) - 180;
    return [origin[0] + delta, latitude];
  });
  // 全周は円弧の端同士をつなぎ、扇形はセンサー位置を通って外周を閉じる。
  return sensor.azimuthAngle === 360
    ? [...arc.slice(0, -1), arc[0]]
    : [origin, ...arc, origin];
}

/** 地図の塗り色と SensorPanel の凡例に使うCSS色。塗りの透過率は別に設定する。 */
export function sensorColor(sensor: SensorCoverageConfig) {
  const { red, green, blue } = sensor.color;
  return `rgb(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)})`;
}

function outlineColor(sensor: SensorCoverageConfig) {
  if (!sensor.outlineColor) return sensorColor(sensor);
  const { red, green, blue, alpha } = sensor.outlineColor;
  return `rgba(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)}, ${alpha})`;
}

/**
 * useSensors が読み込んだ設定を、MapCanvas の2Dレイヤーとして登録する。
 * 3Dでは CesiumMap が同じ設定を SensorCoveragePrimitive に渡す。
 */
export function CoverageLayer({ sensors }: { sensors: readonly SensorCoverageConfig[] }) {
  // 設定の参照が同じ間は MapLayer を使い回し、パネル操作によるレイヤーの再生成を防ぐ。
  const layers = useMemo<MapLayer[]>(() => {
    if (sensors.length === 0) return [];
    return [{
      id: 'coverage',
      visibleIn: '2d',
      data: {
        type: 'FeatureCollection',
        features: sensors.map((sensor) => ({
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [sectorRing(sensor)] },
          properties: {
            name: sensor.name ?? sensor.id,
            fill: sensorColor(sensor),
            'fill-opacity': sensor.color.alpha,
            stroke: outlineColor(sensor),
            'stroke-width': sensor.showOutline ? (sensor.outlineWidth ?? 1.5) : 0,
          },
        })),
      },
    }];
  }, [sensors]);
  useMapLayers(layers, {});
  return null;
}
