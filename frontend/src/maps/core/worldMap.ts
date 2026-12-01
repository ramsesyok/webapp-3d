import { PMTiles } from 'pmtiles';

export const WORLD_MAP_PATH = '/map/world.pmtiles';
export const WORLD_MAP_MAX_ZOOM = 6;
export const WORLD_MAP_CREDIT =
  'Rendered with <a href="https://www.maptiler.com/desktop/" target="_blank" rel="noopener">MapTiler Desktop</a>';

export const WATER = '#cfe4e9';
export const LAND = '#ecf0e3';
export const COAST = '#93aa9d';
export const REFERENCE_LINE = '#9bb8bd';

export const worldMap = new PMTiles(new URL(WORLD_MAP_PATH, window.location.origin).href);
