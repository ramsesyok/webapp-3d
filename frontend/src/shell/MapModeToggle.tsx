import { Paper, ToggleButton, ToggleButtonGroup, type SxProps, type Theme } from '@mui/material';
import { useMap, type MapMode } from '../maps';

/** 2D/3D 切り替えボタンの参考実装。useMap() で地図の表示を読み書きする（MapProvider の中に置く） */
export function MapModeToggle({ sx, placing }: { sx?: SxProps<Theme>; placing: boolean }) {
  const { mode, setMode } = useMap();
  return (
    <Paper elevation={3} sx={sx}>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={mode}
        onChange={(_, v: MapMode | null) => v && setMode(v)}
        aria-label="2D/3D 切り替え"
      >
        <ToggleButton value="2d" sx={{ px: 2 }}>
          2D
        </ToggleButton>
        <ToggleButton value="3d" sx={{ px: 2 }} disabled={placing}>
          3D
        </ToggleButton>
      </ToggleButtonGroup>
    </Paper>
  );
}
