import { useMemo } from 'react';
import { useMapLayers, type MapLayer } from '../maps';
import type { FlightPath } from './StaticFlightPath';

export function FlightPathLayer({ paths }: { paths: readonly FlightPath[] }) {
  const layers = useMemo<MapLayer[]>(() => paths.length ? [{
    id: 'flight-paths',
    visibleIn: '2d',
    data: {
      type: 'FeatureCollection',
      features: paths.map((path) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: path.positions.map(([longitude, latitude]) => [longitude, latitude]) },
        properties: { name: path.name, stroke: path.color, 'stroke-width': path.width },
      })),
    },
  }] : [], [paths]);
  useMapLayers(layers, {});
  return null;
}
