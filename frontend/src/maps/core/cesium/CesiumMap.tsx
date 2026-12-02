import './setupCesium';
import { useEffect, useRef } from 'react';
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  EllipsoidTerrainProvider,
  HeadingPitchRange,
  ImageryLayer,
  Math as CesiumMath,
  Matrix4,
  PerspectiveFrustum,
  PrimitiveCollection,
  ScreenSpaceEventType,
  Viewer,
  defined,
  type DataSource,
  type Entity,
} from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { SensorCoveragePrimitive } from '../../../coverage/SensorCoveragePrimitive';
import { StaticFlightPath } from '../../../flightpath/StaticFlightPath';
import { useLatest, useRequestedView } from '../engineHooks';
import { MAP_READY_ATTR, type EngineProps, type MapLayer, type MapView } from '../types';
import { heightToZoom, normalizeDegrees, zoomToHeight } from '../viewConversion';
import {
  createFeatureDataSource,
  entityProperties,
  heightHandles,
  type HeightHandle,
} from './renderFeatures';
import { WorldMapImagery } from './WorldMapImagery';

/** 2D から来たとき（pitch 未指定）のカメラ俯角。真下 */
const DEFAULT_PITCH = -90;

function viewportInfo(viewer: Viewer) {
  const canvas = viewer.scene.canvas;
  const frustum = viewer.camera.frustum;
  const fovy = frustum instanceof PerspectiveFrustum && frustum.fovy ? frustum.fovy : Math.PI / 3;
  return { width: canvas.clientWidth, height: Math.max(canvas.clientHeight, 1), fovy };
}

function applyView(viewer: Viewer, view: MapView) {
  const { height, fovy } = viewportInfo(viewer);
  const range = zoomToHeight(view.zoom, view.center[1], height, fovy);
  const target = Cartesian3.fromDegrees(view.center[0], view.center[1]);
  viewer.camera.lookAt(
    target,
    new HeadingPitchRange(
      CesiumMath.toRadians(view.heading),
      CesiumMath.toRadians(view.pitch ?? DEFAULT_PITCH),
      range,
    ),
  );
  // lookAt で固定された回転中心を解除し、通常の操作に戻す
  viewer.camera.lookAtTransform(Matrix4.IDENTITY);
}

function readView(viewer: Viewer): MapView {
  const camera = viewer.camera;
  const { width, height, fovy } = viewportInfo(viewer);
  const heading = normalizeDegrees(CesiumMath.toDegrees(camera.heading));
  const pitch = CesiumMath.toDegrees(camera.pitch);

  // 画面中央が指す地表の点を中心とする。空を向いている場合はカメラ直下を使う
  const target = camera.pickEllipsoid(new Cartesian2(width / 2, height / 2));
  if (target) {
    const c = Cartographic.fromCartesian(target);
    const lat = CesiumMath.toDegrees(c.latitude);
    const range = Cartesian3.distance(camera.positionWC, target);
    return {
      center: [CesiumMath.toDegrees(c.longitude), lat],
      zoom: heightToZoom(range, lat, height, fovy),
      heading,
      pitch,
    };
  }
  const c = camera.positionCartographic;
  const lat = CesiumMath.toDegrees(c.latitude);
  return {
    center: [CesiumMath.toDegrees(c.longitude), lat],
    zoom: heightToZoom(c.height, lat, height, fovy),
    heading,
    pitch: DEFAULT_PITCH,
  };
}

/**
 * 画面上の位置に対応する、点の真上の高さ（m）を求める。
 * 点を通る鉛直線と、カメラから画面上の位置へ向かう視線とが最も近づく点の高さ。真上から見ているときは求まらない
 */
function heightAt(viewer: Viewer, handle: HeightHandle, position: Cartesian2): number | undefined {
  const ray = viewer.camera.getPickRay(position);
  if (!ray) return undefined;
  const base = Cartesian3.fromDegrees(handle.lon, handle.lat, 0);
  const up = viewer.scene.globe.ellipsoid.geodeticSurfaceNormal(base, new Cartesian3());
  const toCamera = Cartesian3.subtract(ray.origin, base, new Cartesian3());
  const b = Cartesian3.dot(ray.direction, up);
  const denom = 1 - b * b;
  if (denom < 1e-4) return undefined;
  return (Cartesian3.dot(up, toCamera) - b * Cartesian3.dot(ray.direction, toCamera)) / denom;
}

/** 図形（Primitive）がすべて描画できる状態か。図形は Web Worker で非同期に作られ、作り終わるまで ready が false */
function primitivesReady(collection: PrimitiveCollection): boolean {
  for (let i = 0; i < collection.length; i++) {
    const primitive = collection.get(i);
    if (primitive instanceof PrimitiveCollection) {
      if (!primitivesReady(primitive)) return false;
    } else if (primitive.show !== false && primitive.ready === false) {
      return false;
    }
  }
  return true;
}

/** レイヤーを変えてから、新しい図形が作り始められるまで待つフレーム数 */
const SETTLE_FRAMES = 2;

/** CesiumJS による 3D 地図（内部用。外からは BaseMap 経由で使う） */
export default function CesiumMap({
  layers,
  sensors,
  flightPaths,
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
  const viewerRef = useRef<Viewer | null>(null);
  const sensorLayerRef = useRef<SensorCoveragePrimitive | null>(null);
  const flightPathRef = useRef<StaticFlightPath | null>(null);
  /** 表示中の MapLayer → Cesium のデータソース（同じ参照の MapLayer は作り直さない） */
  const sourcesRef = useRef(new Map<MapLayer, DataSource>());
  /** データソースの追加の完了（viewer.dataSources.add は少し後で追加する） */
  const addingRef = useRef(new WeakMap<DataSource, Promise<unknown>>());
  /** レイヤーを変えたあと、図形の生成の完了を確かめ始めるまでのフレーム数 */
  const settleFramesRef = useRef(0);
  /** 外したデータソース。新しいデータソースの描画の準備ができてから消す（作り直したときに一瞬消えないように） */
  const staleSourcesRef = useRef<DataSource[]>([]);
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

  // ビューアーの生成と破棄
  useEffect(() => {
    const container = containerRef.current!;
    const imagery = new WorldMapImagery();
    const removeImageryError = imagery.errorEvent.addEventListener(() => onBasemapErrorRef.current());
    const viewer = new Viewer(container, {
      // Cesium ion を使わない構成（トークン不要）
      baseLayer: new ImageryLayer(imagery),
      terrainProvider: new EllipsoidTerrainProvider(),
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      animation: false,
      timeline: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
    });
    viewerRef.current = viewer;
    sensorLayerRef.current = new SensorCoveragePrimitive(viewer.scene);
    flightPathRef.current = new StaticFlightPath(viewer.scene);
    applyView(viewer, initialViewRef.current);

    const reportView = () => {
      const current = readView(viewer);
      lastReported.current = current;
      onViewChangeRef.current(current);
    };
    const camera = viewer.camera;
    const removeMoveEnd = camera.moveEnd.addEventListener(reportView);
    viewHandleRef.current?.({
      read() {
        return {
          mode: '3d',
          view: readView(viewer),
          camera: {
            position: [camera.positionWC.x, camera.positionWC.y, camera.positionWC.z],
            direction: [camera.directionWC.x, camera.directionWC.y, camera.directionWC.z],
            up: [camera.upWC.x, camera.upWC.y, camera.upWC.z],
          },
        };
      },
      apply(snapshot) {
        camera.cancelFlight();
        if (snapshot.mode === '3d') {
          const { position, direction, up } = snapshot.camera;
          camera.setView({
            destination: new Cartesian3(...position),
            orientation: { direction: new Cartesian3(...direction), up: new Cartesian3(...up) },
          });
        } else {
          applyView(viewer, { ...snapshot.view, pitch: CesiumMath.toDegrees(camera.pitch) });
        }
        reportView();
      },
    });

    const pickEntity = (position: Cartesian2): Entity | undefined => {
      const picked = viewer.scene.pick(position);
      return defined(picked) && entityProperties.has(picked.id) ? picked.id : undefined;
    };
    const featureOf = (entity: Entity | undefined) => {
      const hit = entity && entityProperties.get(entity);
      if (!hit) return undefined;
      // 点の地物は、その点の位置も渡す（高さをドラッグできる点はドラッグ後の高さ）
      const cartesian = entity.point ? entity.position?.getValue(viewer.clock.currentTime) : undefined;
      const c = cartesian && Cartographic.fromCartesian(cartesian);
      return {
        layerId: hit.layerId,
        properties: hit.properties,
        ...(c
          ? {
              position: [
                CesiumMath.toDegrees(c.longitude),
                CesiumMath.toDegrees(c.latitude),
                Math.max(0, c.height),
              ] as [number, number, number],
            }
          : {}),
      };
    };
    const pickFeature = (position: Cartesian2) => {
      const id = viewer.scene.pick(position)?.id;
      if (entityProperties.has(id)) return featureOf(id);
      const name = flightPathRef.current?.getPathName(id);
      return name === undefined ? undefined : { layerId: 'flight-paths', properties: { name } };
    };
    /** 画面上の位置が指す地表の点 [経度, 緯度]。空のときは null */
    const groundAt = (position: Cartesian2): [number, number] | null => {
      const ground = viewer.camera.pickEllipsoid(position);
      const c = ground && Cartographic.fromCartesian(ground);
      return c ? [CesiumMath.toDegrees(c.longitude), CesiumMath.toDegrees(c.latitude)] : null;
    };

    const handler = viewer.cesiumWidget.screenSpaceEventHandler;
    // 既定のダブルクリック（エンティティ追従）を無効化
    handler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    // draggable: 'height' の点を上下にドラッグする。ドラッグ中は地図の回転・移動を止める
    let drag: { entity: Entity; handle: HeightHandle; offset: number; moved: boolean } | null = null;
    let suppressClick = false;
    const reportHeight = (entity: Entity, handle: HeightHandle, end: boolean) => {
      onFeatureDragRef.current({
        ...featureOf(entity)!,
        coordinates: [handle.lon, handle.lat],
        height: handle.height,
        end,
      });
    };
    const endDrag = () => {
      if (!drag) return;
      viewer.scene.screenSpaceCameraController.enableInputs = true;
      if (drag.moved) {
        suppressClick = true;
        reportHeight(drag.entity, drag.handle, true);
      }
      drag = null;
    };
    handler.setInputAction((e: { position: Cartesian2 }) => {
      suppressClick = false;
      const entity = pickEntity(e.position);
      const handle = entity && heightHandles.get(entity);
      if (!entity || !handle) return;
      // つかんだ位置と点の高さの差を覚えておき、最初の動きで点が跳ばないようにする
      const grabbed = heightAt(viewer, handle, e.position);
      drag = { entity, handle, offset: grabbed === undefined ? 0 : grabbed - handle.height, moved: false };
      viewer.scene.screenSpaceCameraController.enableInputs = false;
    }, ScreenSpaceEventType.LEFT_DOWN);
    handler.setInputAction(endDrag, ScreenSpaceEventType.LEFT_UP);

    // マウスを動かしたとき：ドラッグ中は高さを変え、そうでなければ地物の上でカーソルを変える
    let lastHover = 0;
    handler.setInputAction((e: { endPosition: Cartesian2 }) => {
      onPointerMoveRef.current(groundAt(e.endPosition));
      if (drag) {
        const h = heightAt(viewer, drag.handle, e.endPosition);
        if (h === undefined) return;
        const { handle } = drag;
        handle.height = Math.max(0, h - drag.offset);
        handle.position.setValue(Cartesian3.fromDegrees(handle.lon, handle.lat, handle.height));
        drag.moved = true;
        reportHeight(drag.entity, handle, false);
        return;
      }
      if (cursorRef.current) return;
      const now = performance.now();
      if (now - lastHover < 80) return;
      lastHover = now;
      const id = viewer.scene.pick(e.endPosition)?.id;
      const isFeature = entityProperties.has(id) || flightPathRef.current?.getPathName(id) !== undefined;
      container.style.cursor = !isFeature ? '' : heightHandles.has(id) ? 'ns-resize' : 'pointer';
    }, ScreenSpaceEventType.MOUSE_MOVE);

    handler.setInputAction((e: { position: Cartesian2 }) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      const coordinates = groundAt(e.position);
      const feature = pickFeature(e.position);
      if (onMapClickRef.current({ coordinates, feature, x: e.position.x, y: e.position.y })) return;
      onFeatureClickRef.current(feature ? { ...feature, x: e.position.x, y: e.position.y } : null);
    }, ScreenSpaceEventType.LEFT_CLICK);

    // 右クリック（右ドラッグはズームのまま。少し動かすとクリックにならない）。
    // ブラウザのメニューは Cesium が地図の要素で止めている
    handler.setInputAction((e: { position: Cartesian2 }) => {
      onMapContextMenuRef.current({
        coordinates: groundAt(e.position),
        feature: pickFeature(e.position),
        x: e.position.x,
        y: e.position.y,
      });
    }, ScreenSpaceEventType.RIGHT_CLICK);

    container.setAttribute(MAP_READY_ATTR, 'false');
    const removePostRender = viewer.scene.postRender.addEventListener(() => {
      let shapesReady = false;
      if (settleFramesRef.current > 0) settleFramesRef.current--;
      else shapesReady = primitivesReady(viewer.scene.primitives);
      if (staleSourcesRef.current.length && shapesReady) {
        staleSourcesRef.current.forEach((source) => viewer.dataSources.remove(source, true));
        staleSourcesRef.current = [];
      }
      // 背景地図のタイルと、地物（データソース）の描画の準備がそろったら描画完了とみなす
      const ready = String(
        viewer.scene.globe.tilesLoaded && shapesReady && flightPathRef.current?.ready &&
        staleSourcesRef.current.length === 0,
      );
      if (container.getAttribute(MAP_READY_ATTR) !== ready) {
        container.setAttribute(MAP_READY_ATTR, ready);
      }
    });

    return () => {
      viewHandleRef.current?.(null);
      removeImageryError();
      removeMoveEnd();
      removePostRender();
      sensorLayerRef.current?.destroy();
      sensorLayerRef.current = null;
      flightPathRef.current?.destroy();
      flightPathRef.current = null;
      viewer.destroy();
      viewerRef.current = null;
      sourcesRef.current = new Map();
      staleSourcesRef.current = [];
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

  useEffect(() => {
    const layer = sensorLayerRef.current!;
    layer.clear();
    layer.addSensors(sensors);
  }, [sensors]);

  useEffect(() => {
    containerRef.current!.setAttribute(MAP_READY_ATTR, 'false');
    flightPathRef.current?.setPaths(flightPaths);
  }, [flightPaths]);

  // 地物を描画。前回と同じ参照の MapLayer はそのまま使う（ドラッグ中の点を作り直さないため）
  useEffect(() => {
    const viewer = viewerRef.current!;
    // 次に描画の準備がそろうまでは未完了にする（描画に時間がかかると、前の状態のまま完了と見えるため）
    containerRef.current!.setAttribute(MAP_READY_ATTR, 'false');
    settleFramesRef.current = SETTLE_FRAMES;
    const previous = sourcesRef.current;
    const next = new Map<MapLayer, DataSource>();
    for (const layer of layers) {
      const source = previous.get(layer) ?? createFeatureDataSource(layer, viewer.scene);
      if (!previous.has(layer)) addingRef.current.set(source, viewer.dataSources.add(source));
      next.set(layer, source);
    }
    previous.forEach((source, layer) => {
      if (next.has(layer)) return;
      // マウスに合わせて作り直すレイヤーはすぐ消す（新しい表示は待たずに描けるので、一瞬消えることはない）
      // 追加し終わる前（同じタスクで追加と削除が続いたとき）に消すと残ってしまうので、追加を待ってから消す
      if (layer.live) {
        void addingRef.current.get(source)?.then(() => {
          if (!viewer.isDestroyed()) viewer.dataSources.remove(source, true);
        });
      } else staleSourcesRef.current.push(source);
    });
    sourcesRef.current = next;
  }, [layers]);

  useRequestedView(view, lastReported, (v) => applyView(viewerRef.current!, v));

  return <div ref={containerRef} aria-label="3D 地図" style={{ position: 'absolute', inset: 0 }} />;
}
