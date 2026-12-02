import { Component, Suspense, lazy, useCallback, useRef, useState, type ReactNode, type Ref } from 'react';
import { DefaultPopup } from './DefaultPopup';
import type {
  CommonMapProps,
  EngineProps,
  FeatureClickEvent,
  FeatureDragEvent,
  MapClickEvent,
  MapLayer,
  MapMode,
  MapView,
} from './types';
import './maps.css';

// 地図ライブラリは大きいので、使うときに読み込む
const OlMap = lazy(() => import('./ol/OlMap'));
const CesiumMap = lazy(() => import('./cesium/CesiumMap'));

class MapErrorBoundary extends Component<{ mode: MapMode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="maps-warning" role="alert">
        {this.props.mode === '3d'
          ? '3D地図を開始できませんでした。WebGL 2 の設定を確認するか、2Dに切り替えてください。'
          : '2D地図を開始できませんでした。ページを再読み込みしてください。'}
      </p>
    );
  }
}

export interface BaseMapProps extends Omit<CommonMapProps, 'defaultView'> {
  /** 初期表示位置（各部品が既定値を渡す） */
  defaultView: MapView;
  /** 重ねて表示するデータ。配列は useMemo などで同じ参照を保つこと */
  layers: MapLayer[];
  sensors: EngineProps['sensors'];
  flightPaths: EngineProps['flightPaths'];
  onViewHandleChange?: EngineProps['onViewHandleChange'];
  onFeatureClick?: (event: FeatureClickEvent) => void;
  /** 吹き出しの中身。null を返すと吹き出しを出さない。省略時は name と description を表示する */
  renderPopup?: (event: FeatureClickEvent) => ReactNode;
  /** 地図のクリック。true を返すと処理済みとし、地物のクリック・吹き出しにしない */
  onMapClick?: (event: MapClickEvent) => boolean | void;
  /** draggable なレイヤーの点のドラッグ（2D のみ） */
  onFeatureDrag?: (event: FeatureDragEvent) => void;
  /** 地図の右クリック。true を返すと処理済みとし、吹き出しを閉じてブラウザのメニューを出さない */
  onMapContextMenu?: (event: MapClickEvent) => boolean | void;
  /** 地図の上でマウスを動かしたとき。地図の外（3D の空）では null */
  onPointerMove?: (coordinates: [number, number] | null) => void;
  /** 地図上のカーソル（CSS の cursor）。省略時は地物の上で pointer */
  cursor?: string;
  rootRef?: Ref<HTMLDivElement>;
}

const defaultRenderPopup = (e: FeatureClickEvent) =>
  e.properties.name ? (
    <DefaultPopup title={e.properties.name} description={e.properties.description} />
  ) : null;

/**
 * 2D（OpenLayers）/3D（Cesium）を切り替えて表示する地図の土台（内部用）。
 * 各機能の完成品コンポーネントはこれにデータを渡して作る。
 */
export function BaseMap({
  mode = '2d',
  view,
  defaultView,
  onViewChange,
  className,
  style,
  layers,
  sensors,
  flightPaths,
  onViewHandleChange,
  onFeatureClick,
  renderPopup = defaultRenderPopup,
  onMapClick,
  onFeatureDrag,
  onMapContextMenu,
  onPointerMove,
  cursor,
  rootRef,
}: BaseMapProps) {
  // 2D/3D を切り替えたときに引き継ぐため、最後に報告された表示位置を覚えておく
  const lastView = useRef<MapView | undefined>(undefined);
  // view が変わってから地図が移動を報告するまでは、view を優先して引き継ぐ
  // （2D/3D の切り替えと同時に view を変えたとき、切り替え後の地図をその位置で始めるため）
  const pendingView = useRef<MapView | undefined>(undefined);
  const prevView = useRef(view);
  if (view !== prevView.current) {
    prevView.current = view;
    pendingView.current = view;
  }
  const [selected, setSelected] = useState<FeatureClickEvent | null>(null);
  const [basemapError, setBasemapError] = useState(false);
  const [selectedMode, setSelectedMode] = useState(mode);
  if (selectedMode !== mode) {
    setSelectedMode(mode);
    setSelected(null);
    setBasemapError(false);
  }

  const handleViewChange = useCallback(
    (v: MapView) => {
      lastView.current = v;
      pendingView.current = undefined;
      setSelected(null);
      onViewChange?.(v);
    },
    [onViewChange],
  );
  const handleFeatureClick = useCallback(
    (e: FeatureClickEvent | null) => {
      setSelected(e);
      if (e) onFeatureClick?.(e);
    },
    [onFeatureClick],
  );
  const handleMapClick = useCallback(
    (e: MapClickEvent) => {
      const handled = onMapClick?.(e) === true;
      if (handled) setSelected(null);
      return handled;
    },
    [onMapClick],
  );
  const handleContextMenu = useCallback(
    (e: MapClickEvent) => {
      const handled = onMapContextMenu?.(e) === true;
      if (handled) setSelected(null);
      return handled;
    },
    [onMapContextMenu],
  );
  const handlePointerMove = useCallback(
    (coordinates: [number, number] | null) => onPointerMove?.(coordinates),
    [onPointerMove],
  );
  const handleFeatureDrag = useCallback(
    (e: FeatureDragEvent) => {
      setSelected(null);
      onFeatureDrag?.(e);
    },
    [onFeatureDrag],
  );

  const Engine = mode === '3d' ? CesiumMap : OlMap;
  const popup = selected ? renderPopup(selected) : null;

  return (
    <div ref={rootRef} className={['maps-root', className].filter(Boolean).join(' ')} style={style}>
      <MapErrorBoundary key={mode} mode={mode}>
        <Suspense fallback={<div className="maps-loading">地図を読み込み中…</div>}>
          <Engine
            layers={layers}
            sensors={sensors}
            flightPaths={flightPaths}
            onViewHandleChange={onViewHandleChange}
            onBasemapError={() => setBasemapError(true)}
            initialView={pendingView.current ?? lastView.current ?? view ?? defaultView}
            view={view}
            onViewChange={handleViewChange}
            onFeatureClick={handleFeatureClick}
            onMapClick={handleMapClick}
            onFeatureDrag={handleFeatureDrag}
            onMapContextMenu={handleContextMenu}
            onPointerMove={handlePointerMove}
            cursor={cursor}
          />
        </Suspense>
      </MapErrorBoundary>
      {basemapError && <p className="maps-warning" role="alert">背景地図を取得できませんでした。</p>}
      {selected && popup && (
        <div
          className="maps-popup-anchor"
          style={{ left: selected.x, top: selected.y }}
          onClick={() => setSelected(null)}
        >
          {popup}
        </div>
      )}
    </div>
  );
}
