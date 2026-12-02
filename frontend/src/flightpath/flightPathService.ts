import { z } from 'zod';
import type { FlightPath } from './StaticFlightPath';

/** 一覧の1行に相当するファイルと、そのファイルから抽出できた経路。 */
type FlightPathFile = { name: string; paths: FlightPath[] };

// 描画色はファイル単位で割り当て、同じファイルに含まれる経路は同じ色で描く。
const colors = ['#6636b3', '#0d6770', '#ad4320', '#24529f'];
const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
const position = z.union([z.tuple([longitude, latitude, z.number()]), z.tuple([longitude, latitude])]);
const line = z.array(position).min(2);
const collection = z.object({
  files: z.array(z.object({ name: z.string(), geojson: z.unknown() })),
  unreadable: z.array(z.string()),
});

/** GeoJSONの線をたどり、1本ずつ座標列にする。複数の線を含む場合は、有効な線を個別に残す。 */
function readPaths(value: unknown, fileName: string, color: string): { paths: FlightPath[]; invalid: boolean } {
  const paths: FlightPath[] = [];
  let invalid = false;

  function appendLine(coordinates: unknown, name: string) {
    const parsed = line.safeParse(coordinates);
    if (!parsed.success) {
      invalid = true;
      return;
    }
    paths.push({ name, positions: parsed.data, color, width: 3 });
  }

  function visit(node: unknown, name: string): void {
    if (node === null || typeof node !== 'object' || !('type' in node)) return;
    switch (node.type) {
      case 'FeatureCollection':
        if ('features' in node && Array.isArray(node.features)) node.features.forEach((feature) => visit(feature, name));
        break;
      case 'Feature': {
        // 地図で表示する経路名は Feature の name を優先し、省略時はファイル名を使う。
        const props = 'properties' in node ? node.properties : null;
        const featureName = props && typeof props === 'object' && 'name' in props && typeof props.name === 'string'
          ? props.name.trim() || name
          : name;
        if ('geometry' in node) visit(node.geometry, featureName);
        break;
      }
      case 'GeometryCollection':
        if ('geometries' in node && Array.isArray(node.geometries)) node.geometries.forEach((geometry) => visit(geometry, name));
        break;
      case 'LineString':
        appendLine('coordinates' in node ? node.coordinates : undefined, name);
        break;
      case 'MultiLineString':
        if ('coordinates' in node && Array.isArray(node.coordinates)) {
          node.coordinates.forEach((coordinates) => appendLine(coordinates, name));
        } else invalid = true;
        break;
    }
  }

  visit(value, fileName);
  return { paths, invalid };
}

/**
 * useFlightPaths が受け取ったレスポンスを、パネルと描画側が扱うデータに変換する。
 * 一覧はファイル単位にまとめ、警告にはサーバー側の読込エラーと座標の検証結果を合わせる。
 */
export function parseFlightPathFiles(data: unknown) {
  const { files, unreadable } = collection.parse(data);
  const pathFiles: FlightPathFile[] = [];
  files.forEach(({ name, geojson }, index) => {
    const { paths, invalid } = readPaths(geojson, name, colors[index % colors.length]);
    if (invalid || paths.length === 0) unreadable.push(name);
    if (paths.length) pathFiles.push({ name, paths });
  });
  return { files: pathFiles, unreadable };
}
