import { Alert, Box, Button, Divider, List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material';
import { useMap } from '../maps';
import type { useRouteFiles } from './routeFiles';

export function RoutePanel({ query, onSelect }: { query: ReturnType<typeof useRouteFiles>; onSelect: () => void }) {
  const { focus } = useMap();
  return (
    <Box component="section" aria-labelledby="route-title" sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.25 }}>
        <Typography id="route-title" variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>経路</Typography>
        <Button size="small" onClick={() => void query.refetch()} disabled={query.isFetching}>再読み込み</Button>
      </Stack>
      <Divider />
      {query.isPending && <Typography role="status" sx={{ p: 2 }}>経路ファイルを読み込み中…</Typography>}
      {query.isError && <Alert severity="error" sx={{ m: 2 }}>{query.error.message}</Alert>}
      {!!query.data?.unreadable.length && (
        <Alert severity="warning" sx={{ m: 2, overflowWrap: 'anywhere' }}>
          表示できない経路データがあります。{query.data.unreadable.join('、')}
        </Alert>
      )}
      {query.isSuccess && query.data.routeFiles.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>mockData/paths に経路の JSON ファイルを置いてください。</Typography>
      )}
      <List dense disablePadding sx={{ overflowY: 'auto' }}>
        {query.data?.routeFiles.map(({ name, routes }) => (
          <ListItemButton key={name} onClick={() => {
            const [longitude, latitude] = routes[0].geometry.coordinates[0];
            focus([longitude, latitude], { zoom: 7 });
            onSelect();
          }}>
            <ListItemText primary={name} secondary={routes.length + ' 本'}
              slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }} />
          </ListItemButton>
        ))}
      </List>
    </Box>
  );
}
