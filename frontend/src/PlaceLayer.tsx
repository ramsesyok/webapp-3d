import { useMemo } from 'react';
import { Button } from '@mui/material';
import { useMapLayers, type MapLayer } from './maps';
import { placeCandidates } from './placeCandidates';
import { categoryColors, categoryLabels, type PlaceSummary } from './places';
import type { PlaceEditorState } from './usePlaceEditor';

type Props = {
  places: PlaceSummary[];
  selectedId?: number;
  editor: PlaceEditorState;
  picking: boolean;
  picked: ReadonlySet<string>;
  added: ReadonlySet<string>;
  activeId?: string;
  onSelect: (id: number) => void;
  onDetails: (id: number) => void;
  onPick: (id: string) => void;
};

export function PlaceLayer({ places, selectedId, editor, picking, picked, added, activeId, onSelect, onDetails, onPick }: Props) {
  const { draft, position, placing, saving } = editor;
  const editingId = draft?.id;
  const layers = useMemo<MapLayer[]>(() => {
    const result: MapLayer[] = [];
    if (picking) {
      result.push({
        id: 'place-candidates',
        live: true,
        data: {
          type: 'FeatureCollection',
          features: placeCandidates.filter(({ id }) => !added.has(id)).map(({ id, input }) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [input.longitude, input.latitude] },
            properties: {
              name: input.name, candidateId: id,
              'marker-color': picked.has(id) ? '#ef6c00' : '#9e9e9e',
              'marker-size': activeId === id ? 'large' : 'medium',
            },
          })),
        },
      });
    }
    result.push({
      id: 'places',
      live: true,
      data: {
        type: 'FeatureCollection',
        features: places.filter((place) => place.id !== editingId).map((place) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
          properties: {
            name: place.name, placeId: place.id, description: categoryLabels[place.category],
            'marker-color': categoryColors[place.category],
            'marker-size': place.id === selectedId ? 'large' : 'medium',
          },
        })),
      },
    });
    if (position) {
      result.push({
        id: 'place-draft',
        draggable: !saving,
        live: true,
        data: {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            geometry: { type: 'Point', coordinates: position },
            properties: { 'marker-color': '#1565c0', 'marker-size': 'large' },
          }],
        },
      });
    }
    return result;
  }, [places, selectedId, editingId, position, picking, picked, added, activeId, saving]);

  useMapLayers(layers, {
    onFeatureClick({ properties }) {
      if (picking && typeof properties.candidateId === 'string') onPick(properties.candidateId);
      else if (!picking && !draft && typeof properties.placeId === 'number') onSelect(properties.placeId);
    },
    renderPopup({ properties }) {
      const { placeId, name, description } = properties;
      if (picking || draft || typeof placeId !== 'number') return null;
      return (
        <div className="maps-popup">
          <div className="maps-popup-title">{name}</div>
          <div className="maps-popup-description">{description}</div>
          <Button size="small" onClick={() => onDetails(placeId)}>詳細</Button>
        </div>
      );
    },
    onMapClick({ coordinates }) {
      if (!placing) return false;
      if (coordinates && !saving) editor.placeAt(coordinates);
      return true;
    },
    onFeatureDrag({ layerId, coordinates, end }) {
      if (layerId === 'place-draft' && !saving) editor.placeAt(coordinates, end);
    },
  }, placing ? 'crosshair' : undefined);

  return null;
}
