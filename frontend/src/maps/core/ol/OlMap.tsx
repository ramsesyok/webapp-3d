import { useEffect, useRef } from 'react';
import OlMapInstance from 'ol/Map';
import View from 'ol/View';
import { defaults as defaultControls } from 'ol/control/defaults';
import Translate from 'ol/interaction/Translate';
import type VectorLayer from 'ol/layer/Vector';
import type Point from 'ol/geom/Point';
import type { FeatureLike } from 'ol/Feature';
import type Layer from 'ol/layer/Layer';
import { fromLonLat, toLonLat } from 'ol/proj';
import { unByKey } from 'ol/Observable';
import 'ol/ol.css';
import { useLatest, useRequestedView } from '../engineHooks';
import {
  MAP_READY_ATTR,
  type EngineProps,
  type MapFeatureProperties,
  type MapLayer,
  type MapView,
} from '../types';
import { normalizeDegrees } from '../viewConversion';
import { DRAGGABLE_KEY, LAYER_ID_KEY, createFeatureLayer } from './renderFeatures';
import { createWorldMapLayer } from './worldMapLayer';

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** 2D では使わない pitch を View に預けておくキー（3D に戻したときに傾きを引き継ぐため） */
const PITCH_KEY = 'mapPitch';

// OpenLayers の rotation は heading と逆向き（heading 90°=東が上 のとき rotation は -π/2）
function applyView(view: View, mapView: MapView) {
  view.setCenter(fromLonLat(mapView.center));
  view.setZoom(mapView.zoom);
  view.setRotation(-toRad(mapView.heading));
  view.set(PITCH_KEY, mapView.pitch);
}

function readView(view: View): MapView | undefined {
  const center = view.getCenter();
  const zoom = view.getZoom();
  if (!center || zoom === undefined) return undefined;
  const [lon, lat] = toLonLat(center);
  const pitch = view.get(PITCH_KEY) as number | undefined;
  return {
    center: [lon, lat],
    zoom,
    heading: normalizeDegrees(-toDeg(view.getRotation())),
    ...(pitch === undefined ? {} : { pitch }),
  };
}

/** OpenLayers による 2D 地図（内部用。外からは BaseMap 経由で使う） */
export default function OlMap({
  layers,
  initialView,
  view,
  onViewChange,
  onFeatureClick,
  onMapClick,
  onFeatureDrag,
  onMapContextMenu,
  onPointerMove,
  cursor,
  onBasemapError,
  onViewHandleChange,
}: EngineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<OlMapInstance | null>(null);
  /** 表示中の MapLayer → OpenLayers のレイヤー（同じ参照の MapLayer は作り直さない） */
  const olLayersRef = useRef(new Map<MapLayer, VectorLayer>());
  const lastReported = useRef<MapView | undefined>(undefined);
  const onViewChangeRef = useLatest(onViewChange);
  const onFeatureClickRef = useLatest(onFeatureClick);
  const onMapClickRef = useLatest(onMapClick);
  const onFeatureDragRef = useLatest(onFeatureDrag);
  const onMapContextMenuRef = useLatest(onMapContextMenu);
  const onPointerMoveRef = useLatest(onPointerMove);
  const cursorRef = useLatest(cursor);
  const initialViewRef = useLatest(initialView);
  const onBasemapErrorRef = useLatest(onBasemapError);
  const viewHandleRef = useLatest(onViewHandleChange);

  // 地図の生成と破棄
  useEffect(() => {
    const container = containerRef.current!;
    const olView = new View({ maxZoom: 16 });
    applyView(olView, initialViewRef.current);
    const basemap = createWorldMapLayer();
    const tileErrorKey = basemap.getSource()?.on('tileloaderror', () => onBasemapErrorRef.current());
    const map = new OlMapInstance({
      target: container,
      layers: [basemap],
      controls: defaultControls({ attributionOptions: { collapsible: false } }),
      view: olView,
    });
    mapRef.current = map;

    map.on('loadstart', () => container.setAttribute(MAP_READY_ATTR, 'false'));
    map.on('rendercomplete', () => container.setAttribute(MAP_READY_ATTR, 'true'));
    const reportView = () => {
      const current = readView(olView);
      if (!current) return;
      lastReported.current = current;
      onViewChangeRef.current(current);
    };
    map.on('moveend', reportView);
    viewHandleRef.current?.({
      read() {
        const current = readView(olView);
        return current && { mode: '2d', view: current };
      },
      apply(snapshot) {
        olView.cancelAnimations();
        // このタブが次に3Dへ戻るときの俯角は、2Dの同期では変更しない。
        applyView(olView, { ...snapshot.view, pitch: olView.get(PITCH_KEY) });
        reportView();
      },
    });

    // 上に重なっているレイヤーの地物を優先する（OpenLayers は既定ではクリック位置に近い図形を優先するため、
    // 多角形の中にある点をクリックしても多角形が選ばれてしまう）。同じレイヤーの中では近い図形を優先する
    const featureAt = (pixel: number[]) => {
      let hit: { feature: FeatureLike; layer: Layer } | undefined;
      map.forEachFeatureAtPixel(
        pixel,
        (feature, layer) => {
          if (!hit || (layer.getZIndex() ?? 0) > (hit.layer.getZIndex() ?? 0)) hit = { feature, layer };
        },
        { hitTolerance: 6, layerFilter: (layer) => layer !== basemap },
      );
      if (!hit) return undefined;
      const { geometry: _geometry, ...properties } = hit.feature.getProperties();
      const geometry = hit.feature.getGeometry();
      let position: [number, number, number] | undefined;
      if (geometry?.getType() === 'Point') {
        const c = (geometry as Point).getCoordinates();
        const [lon, lat] = toLonLat(c);
        position = [lon, lat, c[2] ?? 0];
      }
      return {
        layerId: hit.layer.get(LAYER_ID_KEY) as string,
        properties: properties as MapFeatureProperties,
        ...(position ? { position } : {}),
      };
    };

    // 地図のクリックは待たずに知らせる（singleclick はダブルクリックとの区別で 250ms 遅れる）。
    // 処理済みのクリックは、続く singleclick で地物のクリックとして扱わない
    let clickHandled = false;
    map.on('click', (e) => {
      const [lon, lat] = toLonLat(e.coordinate);
      clickHandled = onMapClickRef.current({
        coordinates: [lon, lat],
        feature: featureAt(e.pixel),
        x: e.pixel[0],
        y: e.pixel[1],
      });
    });
    // 処理済みのクリックが続いたときは、ダブルクリックでのズームをしない（頂点を続けて置くときなど）
    map.on('dblclick', (e) => {
      // 地図のイベントで止めると、ダブルクリックでのズーム（interaction）に渡らない
      if (clickHandled) e.stopPropagation();
    });
    map.on('singleclick', (e) => {
      if (clickHandled) return;
      const hit = featureAt(e.pixel);
      onFeatureClickRef.current(hit ? { ...hit, x: e.pixel[0], y: e.pixel[1] } : null);
    });
    // 右クリック。OpenLayers には右クリックのイベントがないので、地図の要素で受け取る
    const viewport = map.getViewport()!;
    const handleContextMenu = (e: MouseEvent) => {
      const pixel = map.getEventPixel(e);
      const coordinate = map.getCoordinateFromPixel(pixel);
      const [lon, lat] = toLonLat(coordinate);
      const handled = onMapContextMenuRef.current({
        coordinates: [lon, lat],
        feature: featureAt(pixel),
        x: pixel[0],
        y: pixel[1],
      });
      if (handled) e.preventDefault();
    };
    viewport.addEventListener('contextmenu', handleContextMenu);

    map.on('pointermove', (e) => {
      if (e.dragging) return;
      const [lon, lat] = toLonLat(e.coordinate);
      onPointerMoveRef.current([lon, lat]);
      container.style.cursor =
        cursorRef.current ?? (map.hasFeatureAtPixel(e.pixel, {
          hitTolerance: 6,
          layerFilter: (layer) => layer !== basemap,
        }) ? 'pointer' : '');
    });

    // draggable なレイヤーの点をドラッグで動かす（カーソルは ol.css の ol-grab / ol-grabbing）
    const translate = new Translate({
      filter: (feature, layer) =>
        !!layer?.get(DRAGGABLE_KEY) && feature.getGeometry()?.getType() === 'Point',
      hitTolerance: 6,
    });
    const reportDrag = (feature: FeatureLike | undefined, end: boolean) => {
      if (!feature) return;
      const layer = map
        .getAllLayers()
        .find((l) => l.get(DRAGGABLE_KEY) && (l as VectorLayer).getSource()?.hasFeature(feature as never));
      const { geometry, ...properties } = feature.getProperties();
      const [lon, lat] = toLonLat((geometry as Point).getCoordinates());
      onFeatureDragRef.current({
        layerId: layer?.get(LAYER_ID_KEY) as string,
        properties: properties as MapFeatureProperties,
        coordinates: [lon, lat],
        end,
      });
    };
    // translateend は動かさずに離したとき（クリック）にも来るので、動かしたときだけ知らせる
    let moved = false;
    translate.on('translatestart', () => (moved = false));
    translate.on('translating', (e) => {
      moved = true;
      reportDrag(e.features.item(0), false);
    });
    translate.on('translateend', (e) => moved && reportDrag(e.features.item(0), true));
    map.addInteraction(translate);

    return () => {
      viewHandleRef.current?.(null);
      if (tileErrorKey) unByKey(tileErrorKey);
      viewport.removeEventListener('contextmenu', handleContextMenu);
      map.dispose();
      mapRef.current = null;
      olLayersRef.current = new Map();
    };
  }, [
    initialViewRef,
    onViewChangeRef,
    onFeatureClickRef,
    onMapClickRef,
    onFeatureDragRef,
    onMapContextMenuRef,
    onPointerMoveRef,
    cursorRef,
    onBasemapErrorRef,
    viewHandleRef,
  ]);

  useEffect(() => {
    containerRef.current!.style.cursor = cursor ?? '';
  }, [cursor]);

  // 地物を描画。前回と同じ参照の MapLayer はそのまま使う（ドラッグ中の点のレイヤーを作り直さないため）
  useEffect(() => {
    const map = mapRef.current!;
    // 次の rendercomplete までは未完了にする
    containerRef.current!.setAttribute(MAP_READY_ATTR, 'false');
    const previous = olLayersRef.current;
    const next = new Map<MapLayer, VectorLayer>();
    layers.forEach((layer, i) => {
      const olLayer = previous.get(layer) ?? createFeatureLayer(layer);
      if (!previous.has(layer)) map.addLayer(olLayer);
      // 背景地図（0）の上に、配列の順に重ねる
      olLayer.setZIndex(i + 1);
      next.set(layer, olLayer);
    });
    previous.forEach((olLayer, layer) => {
      if (!next.has(layer)) map.removeLayer(olLayer);
    });
    olLayersRef.current = next;
  }, [layers]);

  useRequestedView(view, lastReported, (v) => applyView(mapRef.current!.getView(), v));

  return <div ref={containerRef} tabIndex={0} aria-label="2D 地図" style={{ position: 'absolute', inset: 0 }} />;
}
