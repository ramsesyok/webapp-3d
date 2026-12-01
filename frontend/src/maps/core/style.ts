import type { MapFeatureProperties } from './types';

/** 地物のスタイル既定値。プロパティは simplestyle-spec に準拠する */
export const DEFAULT_STYLE = {
  markerColor: '#d32f2f',
  stroke: '#1976d2',
  strokeWidth: 4,
  fill: '#1976d2',
  fillOpacity: 0.3,
} as const;

/** marker-size ごとの点の半径（px） */
export const MARKER_RADIUS = { small: 6, medium: 8, large: 11 } as const;

export function resolveStyle(props: MapFeatureProperties | null | undefined) {
  return {
    markerColor: props?.['marker-color'] ?? DEFAULT_STYLE.markerColor,
    markerRadius: MARKER_RADIUS[props?.['marker-size'] ?? 'medium'],
    stroke: props?.stroke ?? DEFAULT_STYLE.stroke,
    strokeWidth: props?.['stroke-width'] ?? DEFAULT_STYLE.strokeWidth,
    fill: props?.fill ?? DEFAULT_STYLE.fill,
    fillOpacity: props?.['fill-opacity'] ?? DEFAULT_STYLE.fillOpacity,
  };
}
