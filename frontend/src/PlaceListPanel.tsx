import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Divider, IconButton, List, ListItem, ListItemButton,
  ListItemIcon, ListItemText, Menu, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import AddLocationAltIcon from '@mui/icons-material/AddLocationAlt';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import ChecklistIcon from '@mui/icons-material/Checklist';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import PlaceIcon from '@mui/icons-material/Place';
import type { usePlaces } from './api/use-places';
import { formatCoord } from './maps';
import { categories, categoryColors, categoryLabels, errorMessage, type Category, type PlaceSummary, type SearchFilters } from './places';

function SearchForm({ filters, disabled, onApply }: {
  filters: SearchFilters; disabled: boolean; onApply: (value: SearchFilters) => void;
}) {
  const [q, setQ] = useState(filters.q ?? '');
  const [category, setCategory] = useState<Category | ''>(filters.category ?? '');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!disabled) onApply({ q: q.trim() || undefined, category: category || undefined });
  }
  return (
    <Stack component="form" onSubmit={submit} spacing={1} sx={{ px: 2, py: 1.25 }}>
      <TextField label="キーワード" value={q} onChange={(event) => setQ(event.target.value)}
        size="small" disabled={disabled} slotProps={{ htmlInput: { maxLength: 100 } }} />
      <Stack direction="row" spacing={0.5}>
        <TextField label="カテゴリ" select value={category} size="small" sx={{ flex: 1 }} disabled={disabled}
          onChange={(event) => setCategory(event.target.value as Category | '')}>
          <MenuItem value="">すべて</MenuItem>
          {categories.map((item) => <MenuItem key={item} value={item}>{categoryLabels[item]}</MenuItem>)}
        </TextField>
        <Button type="submit" size="small" variant="outlined" disabled={disabled}>検索</Button>
        <Button size="small" disabled={disabled} onClick={() => { setQ(''); setCategory(''); onApply({}); }}>クリア</Button>
      </Stack>
    </Stack>
  );
}

type Props = {
  query: ReturnType<typeof usePlaces>;
  filters: SearchFilters;
  selectedId?: number;
  busy: boolean;
  onSearch: (filters: SearchFilters) => void;
  onSelect: (place: PlaceSummary) => void;
  onDetails: (id: number) => void;
  onAdd: () => void;
  onPick: () => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
};

export function PlaceListPanel(props: Props) {
  const { query, filters, selectedId, busy, onSearch, onSelect, onDetails, onAdd, onPick, onEdit, onDelete } = props;
  const [addMenu, setAddMenu] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; id: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector(`[data-place-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, query.data]);

  function run(action: (id: number) => void) {
    if (menu) action(menu.id);
    setMenu(null);
  }

  return (
    <Box component="section" aria-labelledby="place-list-title" sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, py: 1.25 }}>
        <Typography id="place-list-title" component="h2" variant="subtitle1" sx={{ fontWeight: 600 }}>場所</Typography>
        {query.isSuccess && <Chip label={query.data.length} size="small" />}
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" size="small" startIcon={<AddLocationAltIcon />} endIcon={<ArrowDropDownIcon />}
          aria-haspopup="menu" aria-expanded={Boolean(addMenu)} onClick={(event) => setAddMenu(event.currentTarget)}
          disabled={busy}>
          追加
        </Button>
      </Stack>
      <Divider />
      <SearchForm key={JSON.stringify(filters)} filters={filters} onApply={onSearch} disabled={busy} />
      <Divider />
      {query.isPending && <CircularProgress size={24} aria-label="場所を取得中" sx={{ m: 2 }} />}
      {query.isError && <Alert severity="error" sx={{ m: 2 }} action={
        <Button color="inherit" onClick={() => void query.refetch()}>再試行</Button>
      }>{errorMessage(query.error)}</Alert>}
      {query.isSuccess && query.data.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>条件に一致する場所がありません。</Typography>
      )}
      {query.isSuccess && (
        <List dense ref={listRef} disablePadding sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {query.data.map((place) => (
            <ListItem key={place.id} data-place-id={place.id} disablePadding secondaryAction={
              <IconButton edge="end" aria-label={place.name + ' のメニュー'}
                disabled={busy} onClick={(event) => setMenu({ anchor: event.currentTarget, id: place.id })}>
                <MoreVertIcon fontSize="small" />
              </IconButton>
            }>
              <ListItemButton selected={place.id === selectedId} disabled={busy} onClick={() => onSelect(place)}>
                <ListItemIcon sx={{ minWidth: 32 }}>
                  <PlaceIcon fontSize="small" sx={{ color: categoryColors[place.category] }} />
                </ListItemIcon>
                <ListItemText primary={place.name}
                  secondary={formatCoord(place.latitude) + ', ' + formatCoord(place.longitude)}
                  slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } }, secondary: { sx: { fontVariantNumeric: 'tabular-nums' } } }} />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      )}
      <Menu anchorEl={addMenu} open={Boolean(addMenu)} onClose={() => setAddMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={() => { setAddMenu(null); onAdd(); }}>
          <ListItemIcon><AddLocationAltIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="新規作成" secondary="地図で位置を指定して作る" />
        </MenuItem>
        <MenuItem onClick={() => { setAddMenu(null); onPick(); }}>
          <ListItemIcon><ChecklistIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="リストから選択" secondary="候補地点から複数選んで追加" />
        </MenuItem>
      </Menu>
      <Menu anchorEl={menu?.anchor} open={Boolean(menu)} onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={() => run(onDetails)}>
          <ListItemIcon><InfoOutlinedIcon fontSize="small" /></ListItemIcon>詳細
        </MenuItem>
        <MenuItem onClick={() => run(onEdit)}>
          <ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon>編集
        </MenuItem>
        <MenuItem onClick={() => run(onDelete)} sx={{ color: 'error.main' }}>
          <ListItemIcon sx={{ color: 'inherit' }}><DeleteOutlinedIcon fontSize="small" /></ListItemIcon>削除
        </MenuItem>
      </Menu>
    </Box>
  );
}
