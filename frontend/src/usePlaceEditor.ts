import { useEffect, useRef, useState } from 'react';
import { formatCoord, parseCoord, useMap } from './maps';
import { errorMessage, latitudeLimit, placeInputSchema, type Place, type PlaceInput } from './places';

type Draft = {
  id?: number;
  fields: Omit<PlaceInput, 'latitude' | 'longitude'> & { latitude: string; longitude: string };
};

function readPosition(fields: Draft['fields']): [number, number] | null {
  const longitude = parseCoord(fields.longitude, 180);
  const latitude = parseCoord(fields.latitude, latitudeLimit);
  return longitude === null || latitude === null ? null : [longitude, latitude];
}

const numericField = (value: string) => value.trim() === '' ? NaN : Number(value);

export type PlaceEditorState = ReturnType<typeof usePlaceEditor>;

export function usePlaceEditor(onSave: (input: PlaceInput, id?: number) => Promise<void>) {
  const { focus, switchModeTemporarily, restoreMode } = useMap();
  const [draft, setDraft] = useState<Draft>();
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [placing, setPlacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const savingRef = useRef(false);

  function startPlacing() {
    setPlacing(true);
    switchModeTemporarily('2d');
  }

  function startAdd() {
    setDraft({ fields: { name: '', category: 'sightseeing', memo: '', latitude: '', longitude: '' } });
    setPosition(null);
    setServerError('');
    startPlacing();
  }

  function startEdit(place: Place) {
    const { id, latitude, longitude, ...fields } = place;
    setDraft({ id, fields: { ...fields, latitude: String(latitude), longitude: String(longitude) } });
    setPosition([longitude, latitude]);
    setPlacing(false);
    setServerError('');
    focus([longitude, latitude]);
  }

  function close() {
    setDraft(undefined);
    setPosition(null);
    setPlacing(false);
    restoreMode();
  }

  function stopPlacing() {
    setPlacing(false);
    restoreMode();
  }

  function change<K extends keyof Draft['fields']>(name: K, value: Draft['fields'][K]) {
    if (!draft) return;
    const fields = { ...draft.fields, [name]: value };
    setDraft({ ...draft, fields });
    if (name === 'latitude' || name === 'longitude') {
      const next = readPosition(fields);
      if (next) {
        setPosition(next);
        setPlacing(false);
      }
    }
  }

  function placeAt([longitude, latitude]: [number, number], end = true) {
    // APIと同じWebメルカトルの範囲にそろえる。ドラッグ中は地図側がマーカーを動かす。
    const lon = ((longitude + 180) % 360 + 360) % 360 - 180;
    const lat = Math.max(-latitudeLimit, Math.min(latitudeLimit, latitude));
    const latitudeText = formatCoord(lat);
    const longitudeText = formatCoord(lon);
    setDraft((current) => current && {
      ...current, fields: { ...current.fields, latitude: latitudeText, longitude: longitudeText },
    });
    if (end) {
      setPosition([Number(longitudeText), Number(latitudeText)]);
      setPlacing(false);
    }
  }

  const result = draft && placeInputSchema.safeParse({
    ...draft.fields,
    longitude: numericField(draft.fields.longitude),
    latitude: numericField(draft.fields.latitude),
  });
  const errors = result && !result.success ? result.error.flatten().fieldErrors : {};

  async function save() {
    if (!draft || !result?.success || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setServerError('');
    try {
      await onSave(result.data, draft.id);
      close();
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const stopOnEscape = useRef(stopPlacing);
  stopOnEscape.current = position ? stopPlacing : close;
  useEffect(() => {
    if (!placing) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) stopOnEscape.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [placing]);

  return {
    draft, position, placing, saving, canSave: Boolean(result?.success), errors, serverError,
    startAdd, startEdit, startPlacing, stopPlacing, change, placeAt, save,
    cancel: () => { if (!savingRef.current) close(); },
  };
}
