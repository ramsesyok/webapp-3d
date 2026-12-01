import { offset } from 'ol/sphere';
import { useMemo } from 'react';
import { useMapLayers, type MapLayer } from '../maps';
import type { SensorCoverageConfig } from './sensorCoverageService';

const SEGMENTS = 48;
const RADIANS_PER_DEGREE = Math.PI / 180;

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
  return sensor.azimuthAngle === 360
    ? [...arc.slice(0, -1), arc[0]]
    : [origin, ...arc, origin];
}

export function sensorColor(sensor: SensorCoverageConfig) {
  const { red, green, blue } = sensor.color;
  return `rgb(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)})`;
}

function outlineColor(sensor: SensorCoverageConfig) {
  if (!sensor.outlineColor) return sensorColor(sensor);
  const { red, green, blue, alpha } = sensor.outlineColor;
  return `rgba(${Math.round(red * 255)}, ${Math.round(green * 255)}, ${Math.round(blue * 255)}, ${alpha})`;
}

export function CoverageLayer({ sensors }: { sensors: readonly SensorCoverageConfig[] }) {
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
