import { useQuery } from '@tanstack/react-query';
import type { Feature, LineString } from 'geojson';
import { z } from 'zod';

type RouteFeature = Feature<LineString, { name: string; stroke: string; 'stroke-width': number }>;
export type RouteFile = { name: string; routes: RouteFeature[] };

const colors = ['#6636b3', '#0d6770', '#ad4320', '#24529f'];
const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
const position = z.union([z.tuple([longitude, latitude, z.number()]), z.tuple([longitude, latitude])]);
const line = z.array(position).min(2);
const collection = z.object({
  files: z.array(z.object({ name: z.string(), geojson: z.unknown() })),
  unreadable: z.array(z.string()),
});

function readRoutes(value: unknown, fileName: string, stroke: string): { routes: RouteFeature[]; invalid: boolean } {
  const routes: RouteFeature[] = [];
  let invalid = false;

  function appendLine(coordinates: unknown, name: string) {
    const parsed = line.safeParse(coordinates);
    if (!parsed.success) {
      invalid = true;
      return;
    }
    routes.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: parsed.data },
      properties: { name, stroke, 'stroke-width': 3 },
    });
  }

  function visit(node: unknown, name: string): void {
    if (node === null || typeof node !== 'object' || !('type' in node)) return;
    switch (node.type) {
      case 'FeatureCollection':
        if ('features' in node && Array.isArray(node.features)) node.features.forEach((feature) => visit(feature, name));
        break;
      case 'Feature': {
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
  return { routes, invalid };
}

export function useRouteFiles() {
  return useQuery({
    queryKey: ['route-files'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/map/paths.json', { signal, cache: 'no-cache' });
      if (!response.ok) throw new Error('経路ファイルを取得できませんでした。');
      const { files, unreadable } = collection.parse(await response.json());
      const routeFiles: RouteFile[] = [];
      files.forEach(({ name, geojson }, index) => {
        const { routes, invalid } = readRoutes(geojson, name, colors[index % colors.length]);
        if (invalid || routes.length === 0) unreadable.push(name);
        if (routes.length) routeFiles.push({ name, routes });
      });
      return { routeFiles, unreadable };
    },
  });
}
