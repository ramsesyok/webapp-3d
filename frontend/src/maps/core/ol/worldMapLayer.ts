import TileState from 'ol/TileState';
import VectorTile from 'ol/VectorTile';
import MVT from 'ol/format/MVT';
import VectorTileLayer from 'ol/layer/VectorTile';
import VectorTileSource from 'ol/source/VectorTile';
import { Fill, Stroke, Style } from 'ol/style';
import {
  COAST, LAND, REFERENCE_LINE, WATER, WORLD_MAP_CREDIT, WORLD_MAP_MAX_ZOOM, worldMap,
} from '../worldMap';

const land = new Style({
  fill: new Fill({ color: LAND }),
  stroke: new Stroke({ color: COAST, width: 0.85 }),
});
const referenceLine = new Style({
  stroke: new Stroke({ color: REFERENCE_LINE, width: 0.65, lineDash: [4, 5] }),
});

export function createWorldMapLayer() {
  const format = new MVT({ layers: ['countries', 'geolines'] });
  const source = new VectorTileSource({
    format,
    attributions: WORLD_MAP_CREDIT,
    maxZoom: WORLD_MAP_MAX_ZOOM,
    tileSize: 256,
    wrapX: false,
    tileUrlFunction: (coordinates) => coordinates?.join('/'),
    tileLoadFunction: (tile) => {
      if (!(tile instanceof VectorTile)) return;
      const [z, x, y] = tile.getTileCoord();
      tile.setLoader((extent, _resolution, projection) => {
        void worldMap.getZxy(z, x, y)
          .then((result) => {
            tile.setFeatures(result ? format.readFeatures(result.data, { extent, featureProjection: projection }) : []);
          })
          .catch(() => tile.setState(TileState.ERROR));
      });
    },
  });
  return new VectorTileLayer({
    source,
    background: WATER,
    style: (feature) => feature.get('layer') === 'countries' ? land : referenceLine,
  });
}
