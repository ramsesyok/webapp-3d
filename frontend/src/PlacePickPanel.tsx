import { useEffect, useRef } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, Divider, IconButton, List, ListItem, ListItemButton,
  ListItemIcon, ListItemText, Stack, Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import MapOutlinedIcon from '@mui/icons-material/MapOutlined';
import { formatCoord } from './maps';
import { placeCandidates } from './placeCandidates';

type Props = {
  selected: ReadonlySet<string>;
  activeId?: string;
  added: ReadonlySet<string>;
  loading: boolean;
  saving: boolean;
  error: string;
  onRetry?: () => void;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onCancel: () => void;
  onSave: () => void;
  onShowMap?: () => void;
};

export function PlacePickPanel({ selected, activeId, added, loading, saving, error, onRetry,
  onToggle, onToggleAll, onCancel, onSave, onShowMap }: Props) {
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (activeId) listRef.current?.querySelector(`[data-candidate-id="${CSS.escape(activeId)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const pickable = placeCandidates.length - added.size;
  return (
    <Box component="section" aria-labelledby="pick-title" sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 1, py: 0.75 }}>
        <IconButton aria-label="一覧に戻る（キャンセル）" onClick={onCancel} size="small" disabled={saving}>
          <ArrowBackIcon fontSize="small" />
        </IconButton>
        <Typography id="pick-title" variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>リストから選択</Typography>
        <Chip label={selected.size + ' 件選択'} size="small" color={selected.size ? 'primary' : 'default'} />
      </Stack>
      <Divider />
      <Stack direction="row" sx={{ alignItems: 'center', px: 2, py: 0.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
          追加する地点を選んでください。地図の地点をクリックしても選べます。
        </Typography>
        <Button size="small" onClick={onToggleAll} disabled={loading || saving || Boolean(onRetry) || pickable === 0}>
          {pickable && selected.size === pickable ? 'すべて外す' : 'すべて選択'}
        </Button>
      </Stack>
      <Divider />
      {error && <Alert severity="error" action={onRetry && <Button color="inherit" onClick={onRetry}>再試行</Button>}>{error}</Alert>}
      {loading && <Typography role="status" variant="body2" sx={{ px: 2, py: 1 }}>追加済みの場所を確認中…</Typography>}
      <List dense ref={listRef} disablePadding sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {placeCandidates.map(({ id, input }) => (
          <ListItem key={id} data-candidate-id={id} disablePadding>
            <ListItemButton selected={id === activeId} disabled={added.has(id) || loading || saving || Boolean(onRetry)}
              aria-pressed={added.has(id) || selected.has(id)} onClick={() => onToggle(id)}>
              <ListItemIcon sx={{ minWidth: 36 }}>
                <Checkbox size="small" edge="start" checked={added.has(id) || selected.has(id)}
                  tabIndex={-1} disableRipple sx={{ pointerEvents: 'none' }}
                  slotProps={{ input: { 'aria-hidden': true } }} />
              </ListItemIcon>
              <ListItemText primary={input.name} secondary={added.has(id) ? '追加済み' :
                formatCoord(input.latitude) + ', ' + formatCoord(input.longitude)} />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
      <Divider />
      <Stack direction="row" spacing={0.5} useFlexGap sx={{ justifyContent: 'flex-end', flexWrap: 'wrap', px: 2, py: 1.25 }}>
        {onShowMap && <Button onClick={onShowMap} startIcon={<MapOutlinedIcon />} disabled={saving}>地図で見る</Button>}
        <Button onClick={onCancel} disabled={saving}>キャンセル</Button>
        <Button variant="contained" onClick={onSave}
          disabled={loading || saving || Boolean(onRetry) || selected.size === 0}>
          {saving ? '追加中…' : selected.size ? selected.size + ' 件を追加' : '追加'}
        </Button>
      </Stack>
    </Box>
  );
}
