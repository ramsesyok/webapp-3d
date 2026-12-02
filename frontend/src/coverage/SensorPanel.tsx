import { Alert, Box, Button, Chip, Divider, List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material';
import { useMap } from '../maps';
import { sensorColor } from './CoverageLayer';
import type { useSensors } from './useSensors';

/**
 * 地図側と共有している useSensors の取得結果を、一覧と読み込み状態として表示する。
 * 選択時は useMap の共通操作でセンサー位置へ移動し、パネルを閉じるなどの画面側の処理は onSelect に委ねる。
 */
export function SensorPanel({ query, onSelect }: { query: ReturnType<typeof useSensors>; onSelect: () => void }) {
  const { focus } = useMap();

  return (
    <Box component="section" aria-labelledby="sensor-title" sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', px: 2, py: 1.25 }}>
        <Typography id="sensor-title" variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>センサー覆域</Typography>
        {query.isSuccess && <Chip label={query.data.length + ' 件'} size="small" />}
      </Stack>
      <Divider />
      <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
        センサー覆域はサンプルデータです。
      </Typography>
      <Divider />
      {query.isPending && <Typography role="status" sx={{ p: 2 }}>データを取得中…</Typography>}
      {query.isError && <Alert severity="error" sx={{ m: 2 }} action={
        <Button color="inherit" onClick={() => void query.refetch()}>再試行</Button>
      }>{query.error.message}</Alert>}
      {query.isSuccess && query.data.length === 0 && <Typography sx={{ p: 2 }}>センサーがありません。</Typography>}
      {query.isSuccess && query.data.length > 0 && (
        <List dense disablePadding sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {query.data.map((sensor) => (
            <ListItemButton key={sensor.id} onClick={() => {
              focus([sensor.position.longitude, sensor.position.latitude], { zoom: 6 });
              onSelect();
            }}>
              <Box aria-hidden="true" sx={{ width: 10, height: 10, mr: 2, borderRadius: '50%', bgcolor: sensorColor(sensor) }} />
              <ListItemText primary={sensor.name ?? sensor.id} />
            </ListItemButton>
          ))}
        </List>
      )}
    </Box>
  );
}
