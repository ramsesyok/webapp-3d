import { useMemo } from 'react';
import { useMapLayers, type MapLayer } from '../maps';
import type { FlightPath } from './StaticFlightPath';

/**
 * useFlightPaths が返す座標列を2D地図用の線に変換し、MapCanvas に登録する。
 * 2Dでは経度・緯度を使い、同じ座標列の高さは3Dの StaticFlightPath が利用する。
 */
export function FlightPathLayer({ paths }: { paths: readonly FlightPath[] }) {
  // 座標列が変わるまでレイヤーを使い回し、パネル操作などで全点を変換し直すのを防ぐ。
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
