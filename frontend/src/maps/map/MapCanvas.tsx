import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { BaseMap } from '../core/BaseMap';
import { DefaultPopup } from '../core/DefaultPopup';
import type {
  EngineProps,
  FeatureClickEvent,
  FeatureDragEvent,
  MapClickEvent,
  MapLayer,
} from '../core/types';
import { useMapContext } from './MapProvider';

/** レイヤー部品が地図に渡すもの（内部用） */
export interface LayerHandlers {
  onFeatureClick?: (event: FeatureClickEvent) => void;
  /** 吹き出しの中身。null を返すと出さない。省略時は name と description を表示する */
  renderPopup?: (event: FeatureClickEvent) => ReactNode;
  /** 地図のクリック。true を返すと処理済みとし、地物のクリック・吹き出しにしない */
  onMapClick?: (event: MapClickEvent) => boolean | void;
  onFeatureDrag?: (event: FeatureDragEvent) => void;
  /** 地図の右クリック。true を返すと処理済みとし、ほかのレイヤーには渡さない */
  onMapContextMenu?: (event: MapClickEvent) => boolean | void;
  /** 地図の上でマウスを動かしたとき。地図の外（3D の空）では null */
  onPointerMove?: (coordinates: [number, number] | null) => void;
  /** 地図の移動が終わったとき（地図の上に重ねた表示を閉じるときなど） */
  onViewChange?: () => void;
}

interface Registration {
  layers: MapLayer[];
  cursor?: string;
  handlers: { current: LayerHandlers };
}

type Register = (id: string, registration: Registration | null) => void;

const CanvasContext = createContext<Register | null>(null);
const emptyFlightPaths: EngineProps['flightPaths'] = [];
const OverlayContext = createContext<HTMLElement | null>(null);

export function useMapOverlay() {
  return useContext(OverlayContext);
}

/**
 * レイヤー部品（PointEditLayer など）が、表示するデータとイベントの受け口を MapCanvas に登録する（内部用）。
 * layers は useMemo などで同じ参照を保つこと。レイヤーの id は地図の中で重ならないようにする
 */
export function useMapLayers(layers: MapLayer[], handlers: LayerHandlers, cursor?: string) {
  const register = useContext(CanvasContext);
  if (!register) throw new Error('レイヤーの部品は <MapCanvas> の中に置いてください');
  const id = useId();
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    register(id, { layers, cursor, handlers: handlersRef });
  }, [register, id, layers, cursor]);
  useEffect(() => () => register(id, null), [register, id]);
}

export interface MapCanvasProps {
  /** 地図に重ねるレイヤー部品（PointEditLayer など） */
  children?: ReactNode;
  sensors: EngineProps['sensors'];
  flightPaths?: EngineProps['flightPaths'];
  /** 地図の初期化後に操作を公開し、エンジンを破棄するときに null を渡す。 */
  onViewHandleChange?: EngineProps['onViewHandleChange'];
  /** 地図の外枠に付ける class。大きさは親要素いっぱいに広がる */
  className?: string;
  style?: CSSProperties;
}

/**
 * 地図そのもの。<MapProvider> の中の、画面の地図を置く場所に 1 つ置く。
 * 2D/3D と表示位置は MapProvider が持つので、切り替えても表示位置は引き継がれる
 */
export function MapCanvas({ children, className, style, sensors, flightPaths = emptyFlightPaths,
  onViewHandleChange }: MapCanvasProps) {
  const map = useMapContext();
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [registrations, setRegistrations] = useState<ReadonlyMap<string, Registration>>(new Map());

  const register = useCallback<Register>((id, registration) => {
    setRegistrations((prev) => {
      const next = new Map(prev);
      if (registration) next.set(id, registration);
      else next.delete(id);
      return next;
    });
  }, []);

  const entries = useMemo(() => [...registrations.values()], [registrations]);
  // 中身が同じなら前と同じ配列を使う（カーソルだけが変わったときなどに、地図がレイヤーを見直さないように）
  const prevLayers = useRef<MapLayer[]>([]);
  const layers = useMemo(() => {
    const next = entries.flatMap((r) => r.layers).filter((layer) => !layer.visibleIn || layer.visibleIn === map.mode);
    const prev = prevLayers.current;
    if (next.length === prev.length && next.every((l, i) => l === prev[i])) return prev;
    prevLayers.current = next;
    return next;
  }, [entries, map.mode]);
  const cursor = entries.find((r) => r.cursor)?.cursor;

  /** layerId を持つレイヤー部品のイベントの受け口 */
  const ownerOf = (layerId: string) =>
    entries.find((r) => r.layers.some((l) => l.id === layerId))?.handlers.current;

  return (
    <CanvasContext.Provider value={register}>
      <BaseMap
        rootRef={setOverlay}
        className={className}
        style={style}
        mode={map.mode}
        view={map.requestedView}
        defaultView={map.defaultView}
        onViewChange={(v) => {
          map.reportView(v);
          entries.forEach((r) => r.handlers.current.onViewChange?.());
        }}
        layers={layers}
        sensors={sensors}
        flightPaths={flightPaths}
        onViewHandleChange={onViewHandleChange}
        cursor={cursor}
        onFeatureClick={(e) => ownerOf(e.layerId)?.onFeatureClick?.(e)}
        renderPopup={(e) => {
          const owner = ownerOf(e.layerId);
          if (owner?.renderPopup) return owner.renderPopup(e);
          const { name, description } = e.properties;
          return name ? <DefaultPopup title={name} description={description} /> : null;
        }}
        onMapClick={(e) => entries.some((r) => r.handlers.current.onMapClick?.(e) === true)}
        onFeatureDrag={(e) => ownerOf(e.layerId)?.onFeatureDrag?.(e)}
        onMapContextMenu={(e) => entries.some((r) => r.handlers.current.onMapContextMenu?.(e) === true)}
        onPointerMove={(c) => entries.forEach((r) => r.handlers.current.onPointerMove?.(c))}
      />
      <OverlayContext.Provider value={overlay}>{children}</OverlayContext.Provider>
    </CanvasContext.Provider>
  );
}
