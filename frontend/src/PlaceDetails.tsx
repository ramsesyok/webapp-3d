import { Alert, Box, Button, CircularProgress, Divider, IconButton, Stack, TextField, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import type { usePlace } from './api/use-places';
import { formatCoord } from './maps';
import { categoryLabels, errorMessage } from './places';

type Props = {
  detail: ReturnType<typeof usePlace>;
  busy: boolean;
  shareUrl: string;
  onClose: () => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
  onCopy: () => void;
};

export function PlaceDetails({ detail, busy, shareUrl, onClose, onEdit, onDelete, onCopy }: Props) {
  const place = detail.data;
  return (
    <Box component="section" aria-labelledby="detail-title" sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', px: 1, py: 0.75 }}>
        <IconButton aria-label="詳細を閉じる" onClick={onClose} size="small"><ArrowBackIcon fontSize="small" /></IconButton>
        <Typography id="detail-title" variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>場所の詳細</Typography>
      </Stack>
      <Divider />
      <Stack spacing={1.5} sx={{ p: 2, overflowY: 'auto' }}>
        {detail.isPending && <CircularProgress size={24} aria-label="詳細を取得中" />}
        {detail.isError && <Alert severity="error">{errorMessage(detail.error)}</Alert>}
        {place && (
          <>
            <Typography variant="h6" component="h3" sx={{ overflowWrap: 'anywhere' }}>{place.name}</Typography>
            <Typography variant="body2" color="text.secondary">
              {categoryLabels[place.category]} ・ {formatCoord(place.latitude)}, {formatCoord(place.longitude)}
            </Typography>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
              {place.memo || 'メモはありません。'}
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button size="small" variant="outlined" disabled={busy} onClick={() => onEdit(place.id)}>編集</Button>
              <Button size="small" color="error" disabled={busy} onClick={() => onDelete(place.id)}>削除</Button>
              <Button size="small" startIcon={<ContentCopyIcon />} onClick={onCopy}>URLをコピー</Button>
            </Stack>
            {shareUrl && <TextField label="共有URL" size="small" value={shareUrl} onFocus={(e) => e.target.select()}
              slotProps={{ input: { readOnly: true } }} />}
          </>
        )}
      </Stack>
    </Box>
  );
}
