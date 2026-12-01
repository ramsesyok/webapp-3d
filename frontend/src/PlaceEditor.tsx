import { useEffect, useRef } from 'react';
import { Alert, Box, Button, Divider, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AdsClickIcon from '@mui/icons-material/AdsClick';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { useMap } from './maps';
import { categories, categoryLabels } from './places';
import type { PlaceEditorState } from './usePlaceEditor';

export function PlaceEditor({ editor }: { editor: PlaceEditorState }) {
  const { draft, errors, placing, saving, serverError } = editor;
  const { mode, returnMode } = useMap();
  const nameRef = useRef<HTMLInputElement>(null);
  const wasPlacing = useRef(placing);
  useEffect(() => {
    if (wasPlacing.current && !placing && !draft?.fields.name && matchMedia('(pointer: fine)').matches) {
      nameRef.current?.focus();
    }
    wasPlacing.current = placing;
  }, [placing, draft?.fields.name]);

  if (!draft) return null;
  const { fields, id } = draft;

  return (
    <Box component="form" noValidate aria-labelledby="editor-title"
      onSubmit={(event) => { event.preventDefault(); void editor.save(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !placing && !event.defaultPrevented) editor.cancel();
      }}
      sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 1, py: 0.75 }}>
        <IconButton aria-label="一覧に戻る（キャンセル）" onClick={editor.cancel} size="small" disabled={saving}>
          <ArrowBackIcon fontSize="small" />
        </IconButton>
        <Typography id="editor-title" variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>
          {id === undefined ? '場所を追加' : '場所を編集'}
        </Typography>
      </Stack>
      <Divider />
      <Stack spacing={2} sx={{ p: 2, flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {serverError && <Alert severity="error">{serverError}</Alert>}
        <TextField label="名前" required size="small" value={fields.name} inputRef={nameRef}
          autoFocus={id !== undefined} disabled={saving} onChange={(e) => editor.change('name', e.target.value)}
          error={Boolean(fields.name && errors.name)} helperText={fields.name && errors.name?.[0]} />
        <TextField label="カテゴリ" select size="small" value={fields.category} disabled={saving}
          onChange={(e) => editor.change('category', e.target.value as typeof fields.category)}>
          {categories.map((category) => <MenuItem key={category} value={category}>{categoryLabels[category]}</MenuItem>)}
        </TextField>
        <TextField label="メモ" size="small" multiline minRows={3} value={fields.memo} disabled={saving}
          onChange={(e) => editor.change('memo', e.target.value)}
          error={Boolean(errors.memo)} helperText={errors.memo?.[0]} />
        <Box>
          <Stack direction="row" sx={{ alignItems: 'center', mb: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>位置</Typography>
            <Button
              size="small"
              variant={placing ? 'contained' : 'outlined'}
              startIcon={<AdsClickIcon />}
              onClick={placing ? editor.stopPlacing : editor.startPlacing}
              disabled={saving}
            >
              {placing ? '指定を終了' : '地図で指定'}
            </Button>
          </Stack>
          {placing ? (
            <Alert severity="info" sx={{ mb: 1.5, py: 0 }}>
              地図をクリックするか、緯度・経度を入力してください。
            </Alert>
          ) : (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.5 }}>
              {mode === '3d'
                ? '緯度・経度を入力するか、「地図で指定」で2Dに切り替えてください。'
                : '青いマーカーをドラッグするか、緯度・経度を入力して位置を変更できます。'}
              {returnMode === '3d' && ' 保存かキャンセルで3Dに戻ります。'}
            </Typography>
          )}
          <Stack direction="row" spacing={1}>
            <TextField label="緯度" required size="small" value={fields.latitude} disabled={saving}
              onChange={(e) => editor.change('latitude', e.target.value)}
              error={Boolean(fields.latitude && errors.latitude)} helperText={fields.latitude && errors.latitude?.[0]}
              slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
            <TextField label="経度" required size="small" value={fields.longitude} disabled={saving}
              onChange={(e) => editor.change('longitude', e.target.value)}
              error={Boolean(fields.longitude && errors.longitude)} helperText={fields.longitude && errors.longitude?.[0]}
              slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
          </Stack>
        </Box>
      </Stack>
      <Divider />
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end', px: 2, py: 1.25 }}>
        <Button onClick={editor.cancel} disabled={saving}>キャンセル</Button>
        <Button type="submit" variant="contained" disabled={saving || !editor.canSave}>
          {saving ? '保存中…' : '保存'}
        </Button>
      </Stack>
    </Box>
  );
}
