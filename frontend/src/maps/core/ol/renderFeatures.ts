import GeoJSON from 'ol/format/GeoJSON';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { Circle, Fill, Stroke, Style, Text } from 'ol/style';
import { asArray } from 'ol/color';
import type { FeatureLike } from 'ol/Feature';
import { resolveStyle } from '../style';
import type { MapFeatureProperties, MapLayer } from '../types';

/** OpenLayers のレイヤーに MapLayer の id を持たせるキー */
export const LAYER_ID_KEY = 'mapLayerId';
/** 2D でドラッグできるレイヤー（draggable: true）に付けるキー */
export const DRAGGABLE_KEY = 'mapDraggable';

function withOpacity(color: string, opacity: number): number[] {
  const [r, g, b] = asArray(color);
  return [r, g, b, opacity];
}

/** 点の横に出す文字（properties.label）。見た目は 3D（core/cesium/renderFeatures.ts）とそろえる */
function labelText(text: string, markerRadius: number): Text {
  return new Text({
    text,
    font: '600 13px sans-serif',
    fill: new Fill({ color: '#ffffff' }),
    backgroundFill: new Fill({ color: 'rgba(0, 0, 0, 0.7)' }),
    padding: [3, 6, 3, 6],
    textBaseline: 'bottom',
    offsetY: -(markerRadius + 6),
    overflow: true,
  });
}

function styleFeature(feature: FeatureLike): Style {
  const props = feature.getProperties() as MapFeatureProperties;
  const s = resolveStyle(props);
  switch (feature.getGeometry()?.getType()) {
    case 'Point':
    case 'MultiPoint':
      return new Style({
        image: new Circle({
          radius: s.markerRadius,
          fill: new Fill({ color: s.markerColor }),
          stroke: new Stroke({ color: '#ffffff', width: 2 }),
        }),
        ...(props.label ? { text: labelText(props.label, s.markerRadius) } : {}),
      });
    case 'Polygon':
    case 'MultiPolygon':
      return new Style({
        fill: new Fill({ color: withOpacity(s.fill, s.fillOpacity) }),
        stroke: s.strokeWidth > 0 ? new Stroke({ color: s.stroke, width: s.strokeWidth }) : undefined,
      });
    default:
      return new Style({ stroke: new Stroke({ color: s.stroke, width: s.strokeWidth }) });
  }
}

/** MapLayer（GeoJSON、経度・緯度）を OpenLayers のベクターレイヤーに変換する */
export function createFeatureLayer(layer: MapLayer): VectorLayer {
  const source = new VectorSource({
    features: new GeoJSON().readFeatures(layer.data, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    }),
  });
  return new VectorLayer({
    source,
    style: styleFeature,
    properties: { [LAYER_ID_KEY]: layer.id, [DRAGGABLE_KEY]: layer.draggable === true },
  });
}
