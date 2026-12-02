import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Button, Divider, List, ListItemButton, ListItemIcon, ListItemText, ListSubheader, Snackbar, Stack,
} from '@mui/material';
import CodeIcon from '@mui/icons-material/Code';
import PlaceIcon from '@mui/icons-material/Place';
import RadarIcon from '@mui/icons-material/Radar';
import RouteIcon from '@mui/icons-material/Route';
import SyncIcon from '@mui/icons-material/Sync';
import { useNavigationType, useSearchParams } from 'react-router';
import { usePlace, usePlaceMutations, usePlaces } from './api/use-places';
import { CoverageLayer } from './coverage/CoverageLayer';
import { SensorPanel } from './coverage/SensorPanel';
import type { SensorCoverageConfig } from './coverage/sensorCoverageService';
import { useSensors } from './coverage/useSensors';
import { FlightPathLayer } from './flightpath/FlightPathLayer';
import { FlightPathPanel } from './flightpath/FlightPathPanel';
import { useFlightPaths } from './flightpath/useFlightPaths';
import { MapCanvas, MapContextMenuLayer, MapProvider, useMap, useMapContextMenu, type MapView } from './maps';
import { PlaceDetails } from './PlaceDetails';
import { PlaceEditor } from './PlaceEditor';
import { PlaceLayer } from './PlaceLayer';
import { PlaceListPanel } from './PlaceListPanel';
import { PlacePickPanel } from './PlacePickPanel';
import { getAddedCandidateIds, placeCandidates } from './placeCandidates';
import { errorMessage, getSearchFilters, getSelectedId, type Place, type PlaceInput, type PlaceSummary, type SearchFilters } from './places';
import { AppShell, useDesktopPanels } from './shell/AppShell';
import { MapHint, MeasureHint, UndoSnackbar } from './shell/MapHint';
import { MapModeToggle } from './shell/MapModeToggle';
import { usePlaceEditor } from './usePlaceEditor';
import { useTabViewSync } from './viewSync/useTabViewSync';

const emptyPlaces: PlaceSummary[] = [];
const emptySensors: SensorCoverageConfig[] = [];
const screenLabels = {
  places: { subtitle: '場所の管理', list: '場所一覧' },
  coverage: { subtitle: 'センサー覆域', list: 'センサー一覧' },
  routes: { subtitle: '経路', list: '経路一覧' },
};
type Screen = keyof typeof screenLabels;
type Picker = { ids: string[]; activeId?: string; showMap: boolean; error: string };
type Notice = { severity: 'success' | 'error'; message: string };

function initialMapView(): MapView {
  return {
    center: [135, 36.5],
    zoom: window.matchMedia('(max-width: 530px)').matches ? 4 : 4.7,
    heading: 0,
    pitch: -73,
  };
}

export function App() {
  return <MapProvider defaultView={initialMapView()}><MapWorkspace /></MapProvider>;
}

function MapWorkspace() {
  const { focus } = useMap();
  const viewSync = useTabViewSync();
  const desktop = useDesktopPanels();
  const [sidebarOpen, setSidebarOpen] = useState(desktop);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>('places');
  const [params, setParams] = useSearchParams();
  const navigation = useNavigationType();
  const filters = getSearchFilters(params);
  const selectedId = getSelectedId(params);
  const [detailsOpen, setDetailsOpen] = useState(selectedId !== undefined);
  const [shareUrl, setShareUrl] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [deleted, setDeleted] = useState<Place>();
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [picker, setPicker] = useState<Picker>();
  const list = usePlaces(filters);
  const detail = usePlace(selectedId);
  const mutations = usePlaceMutations();
  const sensorQuery = useSensors();
  const { query: flightPathQuery, paths: flightPaths } = useFlightPaths();
  const sensors = sensorQuery.data ?? emptySensors;
  const places = list.data ?? emptyPlaces;
  const allPlaces = usePlaces({}, picker !== undefined);
  const added = useMemo(() => getAddedCandidateIds(allPlaces.data ?? emptyPlaces), [allPlaces.data]);
  const picked = useMemo(() => new Set(picker?.ids.filter((id) => !added.has(id))), [picker?.ids, added]);
  const editor = usePlaceEditor(saveDraft);
  const busy = editor.draft !== undefined || picker !== undefined || pending;
  const contextMenu = useMapContextMenu({ disabled: editor.placing || picker !== undefined });
  const showPickMap = picker?.showMap === true && !desktop;
  const selectedPlace = places.find(({ id }) => id === selectedId) ?? detail.data;

  // 共有URLを開いたときと、履歴を移動したときに詳細と地図を復元する。
  useEffect(() => {
    if (navigation !== 'POP') return;
    setDetailsOpen(selectedId !== undefined);
    if (selectedId !== undefined) setScreen('places');
  }, [navigation, selectedId]);

  useEffect(() => {
    if (navigation === 'POP' && selectedPlace) focus([selectedPlace.longitude, selectedPlace.latitude]);
  }, [focus, navigation, selectedPlace?.longitude, selectedPlace?.latitude]);

  function changeScreen(next: Screen) {
    setScreen(next);
    setDetailsOpen(false);
    setSidebarOpen(false);
    if (!desktop) setItemsOpen(true);
  }

  function writeSelection(id?: number, resetFilters = false) {
    const next = resetFilters ? new URLSearchParams() : new URLSearchParams(params);
    if (id === undefined) next.delete('place');
    else next.set('place', String(id));
    if (next.toString() !== params.toString()) setParams(next);
    setShareUrl('');
  }

  function selectFromList(place: PlaceSummary) {
    writeSelection(place.id);
    setDetailsOpen(false);
    focus([place.longitude, place.latitude]);
    if (!desktop) setItemsOpen(false);
  }

  function showDetails(id: number) {
    if (busy) return;
    writeSelection(id);
    setScreen('places');
    setDetailsOpen(true);
  }

  function applySearch(nextFilters: SearchFilters) {
    const next = new URLSearchParams();
    if (nextFilters.q) next.set('q', nextFilters.q);
    if (nextFilters.category) next.set('category', nextFilters.category);
    if (next.toString() !== params.toString()) setParams(next);
    setDetailsOpen(false);
    setShareUrl('');
  }

  async function saveDraft(input: PlaceInput, id?: number) {
    const place = id === undefined ? await mutations.create(input) : await mutations.update(id, input);
    writeSelection(place.id, id === undefined);
    setDetailsOpen(false);
    setNotice({ severity: 'success', message: id === undefined ? '場所を登録しました。' : '場所を更新しました。' });
  }

  async function runJob(job: () => Promise<void>) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    try {
      await job();
    } catch (error) {
      setNotice({ severity: 'error', message: errorMessage(error) });
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function startEdit(id: number) {
    void runJob(async () => {
      const place = detail.data?.id === id ? detail.data : await mutations.get(id);
      setDetailsOpen(false);
      writeSelection(id);
      editor.startEdit(place);
    });
  }

  function remove(id: number) {
    void runJob(async () => {
      const place = detail.data?.id === id ? detail.data : await mutations.get(id);
      await mutations.remove(id);
      if (selectedId === id) {
        setDetailsOpen(false);
        writeSelection();
      }
      setDeleted(place);
    });
  }

  function undoDelete() {
    if (!deleted) return;
    void runJob(async () => {
      const { id: _deletedId, ...input } = deleted;
      const place = await mutations.create(input);
      setDeleted(undefined);
      writeSelection(place.id, true);
      focus([place.longitude, place.latitude]);
      setNotice({ severity: 'success', message: '場所を元に戻しました。' });
    });
  }

  function startCandidates() {
    setDetailsOpen(false);
    setPicker({ ids: [], showMap: false, error: '' });
    focus([139.769, 35.681], { zoom: 14 });
  }

  function toggleCandidate(id: string) {
    if (pendingRef.current || allPlaces.isFetching || allPlaces.isError || added.has(id)) return;
    setPicker((current) => current && {
      ...current, activeId: id,
      ids: current.ids.includes(id) ? current.ids.filter((value) => value !== id) : [...current.ids, id],
    });
  }

  function saveCandidates() {
    if (!picker || allPlaces.isFetching || allPlaces.isError || !picked.size) return;
    void runJob(async () => {
      try {
        const place = await mutations.createMany(placeCandidates.filter(({ id }) => picked.has(id)).map(({ input }) => input));
        setPicker(undefined);
        if (place) writeSelection(place.id, true);
        setNotice({ severity: 'success', message: picked.size + ' 件の場所を登録しました。' });
      } catch (error) {
        setPicker((current) => current && { ...current, showMap: false, error: errorMessage(error) });
      }
    });
  }

  async function copyLink() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ severity: 'success', message: '場所のURLをコピーしました。' });
    } catch {
      setShareUrl(url);
    }
  }

  const settings = editor.draft ? <PlaceEditor editor={editor} /> : picker ? (
    <PlacePickPanel selected={picked} activeId={picker.activeId} added={added} loading={allPlaces.isFetching} saving={pending}
      error={allPlaces.isError ? errorMessage(allPlaces.error) : picker.error}
      onRetry={allPlaces.isError ? () => void allPlaces.refetch() : undefined}
      onToggle={toggleCandidate}
      onToggleAll={() => setPicker((current) => current && {
        ...current, ids: picked.size === placeCandidates.length - added.size ? []
          : placeCandidates.filter(({ id }) => !added.has(id)).map(({ id }) => id),
      })}
      onCancel={() => setPicker(undefined)} onSave={saveCandidates}
      onShowMap={desktop ? undefined : () => setPicker((current) => current && { ...current, showMap: true })} />
  ) : detailsOpen && screen === 'places' && selectedId !== undefined ? (
    <PlaceDetails detail={detail} busy={pending} shareUrl={shareUrl} onClose={() => setDetailsOpen(false)}
      onEdit={startEdit} onDelete={remove} onCopy={() => void copyLink()} />
  ) : null;

  return (
    <AppShell title="覆域マップ" subtitle={screenLabels[screen].subtitle}
      sidebarOpen={sidebarOpen} onSidebarOpenChange={setSidebarOpen}
      sidebar={
        <>
          <List subheader={<ListSubheader component="div">地図データ</ListSubheader>} sx={{ pt: 0 }}>
            <ListItemButton selected={screen === 'places'} disabled={busy} onClick={() => changeScreen('places')}>
              <ListItemIcon><PlaceIcon /></ListItemIcon><ListItemText primary="場所" />
            </ListItemButton>
            <ListItemButton selected={screen === 'coverage'} disabled={busy} onClick={() => changeScreen('coverage')}>
              <ListItemIcon><RadarIcon /></ListItemIcon><ListItemText primary="センサー覆域" />
            </ListItemButton>
            <ListItemButton selected={screen === 'routes'} disabled={busy} onClick={() => changeScreen('routes')}>
              <ListItemIcon><RouteIcon /></ListItemIcon><ListItemText primary="経路" />
            </ListItemButton>
          </List>
          <Divider />
          <List>
            <ListItemButton component="a" href="/swagger/" target="_blank" rel="noreferrer">
              <ListItemIcon><CodeIcon /></ListItemIcon><ListItemText primary="API リファレンス" />
            </ListItemButton>
          </List>
        </>
      }
      itemPanel={screen === 'places' ? (
        <PlaceListPanel query={list} filters={filters} selectedId={selectedId} busy={busy}
          onSearch={applySearch} onSelect={selectFromList} onDetails={showDetails}
          onAdd={() => { setDetailsOpen(false); writeSelection(); editor.startAdd(); }}
          onPick={startCandidates} onEdit={startEdit} onDelete={remove} />
      ) : screen === 'coverage' ? (
        <SensorPanel query={sensorQuery} onSelect={() => { if (!desktop) setItemsOpen(false); }} />
      ) : <FlightPathPanel query={flightPathQuery} onSelect={() => { if (!desktop) setItemsOpen(false); }} />}
      itemPanelLabel={screenLabels[screen].list}
      itemPanelOpen={itemsOpen} onItemPanelOpenChange={setItemsOpen}
      settingsPanel={settings}
      hidePanels={editor.placing || showPickMap}
      map={
        <>
          <MapCanvas sensors={sensors} flightPaths={flightPaths} onViewHandleChange={viewSync.registerMap}>
            <CoverageLayer sensors={sensors} />
            <FlightPathLayer paths={flightPaths} />
            <PlaceLayer places={places} selectedId={selectedId} editor={editor} picking={picker !== undefined}
              picked={picked} added={added} activeId={picker?.activeId}
              onSelect={(id) => { if (!busy) writeSelection(id); }}
              onDetails={showDetails} onPick={toggleCandidate} />
            <MapContextMenuLayer contextMenu={contextMenu} />
          </MapCanvas>
          <Stack direction="row" spacing={1} sx={{ position: 'absolute', top: 10, right: 10, zIndex: 10 }}>
            <MapModeToggle placing={editor.placing} />
            <Button variant="contained" size="small" startIcon={<SyncIcon />} disabled={!viewSync.supported}
              onClick={() => setNotice(viewSync.sendView()
                ? { severity: 'success', message: '視点を送信しました。' }
                : { severity: 'error', message: '地図の読み込みが完了してから押してください。' })}>
              視点を同期
            </Button>
          </Stack>
          <MeasureHint contextMenu={contextMenu} />
          {editor.placing && (
            <MapHint actions={<Button size="small" onClick={editor.stopPlacing}>指定を終了</Button>}>
              地図をクリックして位置を指定
            </MapHint>
          )}
          {picker && (desktop || showPickMap) && (
            <MapHint actions={showPickMap && (
              <>
                <Button size="small" disabled={pending}
                  onClick={() => setPicker((current) => current && { ...current, showMap: false })}>一覧に戻る</Button>
                <Button size="small" variant="contained" disabled={pending || allPlaces.isFetching || allPlaces.isError || !picked.size}
                  onClick={saveCandidates}>{picked.size ? picked.size + ' 件を追加' : '追加'}</Button>
              </>
            )}>
              地図の地点をクリックして選択
            </MapHint>
          )}
          <UndoSnackbar key={deleted?.id} deletedName={deleted?.name ?? null} onUndo={undoDelete} onClose={() => setDeleted(undefined)}
            disabled={busy} />
          <Snackbar key={notice?.message} open={Boolean(notice)} autoHideDuration={4000}
            onClose={(_, reason) => { if (reason !== 'clickaway') setNotice(undefined); }}
            sx={{ position: 'absolute', bottom: deleted ? 96 : 40 }}>
            <Alert severity={notice?.severity} onClose={() => setNotice(undefined)}>{notice?.message}</Alert>
          </Snackbar>
        </>
      }
    />
  );
}
