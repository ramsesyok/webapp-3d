import { Credit, UrlTemplateImageryProvider, WebMercatorTilingScheme } from 'cesium';
import MVT from 'ol/format/MVT';
import {
  COAST, LAND, REFERENCE_LINE, WATER, WORLD_MAP_CREDIT, WORLD_MAP_MAX_ZOOM, WORLD_MAP_PATH, worldMap,
} from '../worldMap';

const TILE_SIZE = 256;
const format = new MVT({ layers: ['countries', 'geolines'] });

/** Cesiumに渡す画像を、OpenLayersと同じPMTilesのベクタータイルから生成する。 */
export class WorldMapImagery extends UrlTemplateImageryProvider {
  constructor() {
    super({
      url: WORLD_MAP_PATH,
      tilingScheme: new WebMercatorTilingScheme(),
      maximumLevel: WORLD_MAP_MAX_ZOOM,
      credit: new Credit(WORLD_MAP_CREDIT, true),
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
      hasAlphaChannel: false,
      enablePickFeatures: false,
    });
  }

  override async requestImage(x: number, y: number, level: number): Promise<HTMLCanvasElement> {
    const result = await worldMap.getZxy(level, x, y);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('地図タイルの描画コンテキストを作成できませんでした。');
    context.fillStyle = WATER;
    context.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    if (!result) return canvas;

    // MVTの座標を左上原点の256pxタイルへ変換する。
    const features = format.readFeatures(result.data, { extent: [0, -TILE_SIZE, TILE_SIZE, 0] });
    for (const layer of ['countries', 'geolines']) {
      for (const feature of features) {
        if (feature.get('layer') !== layer) continue;
        const coordinates = feature.getFlatCoordinates();
        const isLand = layer === 'countries';
        context.beginPath();
        let start = 0;
        for (const end of feature.getEnds() ?? []) {
          context.moveTo(coordinates[start], -coordinates[start + 1]);
          for (let i = start + 2; i < end; i += 2) {
            context.lineTo(coordinates[i], -coordinates[i + 1]);
          }
          if (isLand) context.closePath();
          start = end;
        }
        if (isLand) {
          context.fillStyle = LAND;
          context.fill('evenodd');
        }
        context.strokeStyle = isLand ? COAST : REFERENCE_LINE;
        context.lineWidth = isLand ? 0.85 : 0.65;
        context.setLineDash(isLand ? [] : [4, 5]);
        context.stroke();
      }
    }
    return canvas;
  }
}
