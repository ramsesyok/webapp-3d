import { useMemo } from 'react';
import { useMapLayers, type MapLayer } from '../maps';
import type { RouteFile } from './routeFiles';

export function RouteLayer({ files }: { files: RouteFile[] }) {
  const layers = useMemo<MapLayer[]>(() => files.length ? [{
    id: 'geojson-routes',
    data: { type: 'FeatureCollection', features: files.flatMap((file) => file.routes) },
  }] : [], [files]);
  useMapLayers(layers, {});
  return null;
}
