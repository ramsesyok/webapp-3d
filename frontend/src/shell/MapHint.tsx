import type { ReactNode } from 'react';
import { Box, Paper, Snackbar, Button, Stack } from '@mui/material';
import { formatMeasureResult, type MapContextMenu } from '../maps';

/**
 * 地図の下に出す案内とボタン（地図で位置を指定している最中など）。
 * スマホ幅では Drawer をよけて地図を見せるので、終了などの操作はここに置く
 */
export function MapHint({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <Paper
      elevation={3}
      role="status"
      sx={{
        position: 'absolute',
        zIndex: 20,
        // left: 50% だと使える幅が地図の半分になるので、左右を決めて fit-content で中央に寄せる
        left: 12,
        right: 12,
        mx: 'auto',
        width: 'fit-content',
        bottom: 40,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        justifyContent: 'center',
        columnGap: 1.5,
        pl: 2,
        pr: 1,
        py: 0.5,
        fontSize: 14,
      }}
    >
      <span>{children}</span>
      {actions && (
        <Stack direction="row" spacing={0.5}>
          {actions}
        </Stack>
      )}
    </Paper>
  );
}

/** 削除の「元に戻す」。地図の枠の中に出し、下端の出典表示と重ならないよう上げる */
export function UndoSnackbar({
  deletedName,
  onUndo,
  onClose,
  disabled,
}: {
  /** 削除したものの名前。null のときは出さない */
  deletedName: string | null;
  onUndo: () => void;
  onClose: () => void;
  disabled: boolean;
}) {
  return (
    <Snackbar
      open={deletedName !== null}
      autoHideDuration={6000}
      onClose={(_, reason) => reason !== 'clickaway' && onClose()}
      message={deletedName !== null ? `「${deletedName}」を削除しました` : ''}
      action={
        <Button color="inherit" size="small" onClick={onUndo} disabled={disabled}>
          元に戻す
        </Button>
      }
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ position: 'absolute', bottom: 40 }}
    />
  );
}

/** 測定の終点を決めているあいだの案内（右クリックのメニュー。useMapContextMenu の measuring） */
export function MeasureHint({ contextMenu }: { contextMenu: MapContextMenu }) {
  const { measurement, measuring, result } = contextMenu;
  if (!measurement || !measuring) return null;
  const what = measurement.kind === 'distance' ? '距離' : '角度';
  return (
    <MapHint
      actions={
        <Button size="small" onClick={contextMenu.clear}>
          やめる
        </Button>
      }
    >
      {measurement.originName ? `${measurement.originName}から` : ''}
      {what}を測る：終点をクリック（Esc でやめる）
      {result && (
        <Box component="span" sx={{ ml: 1, fontWeight: 600 }}>
          {formatMeasureResult(measurement.kind, result).replaceAll('\n', ' / ')}
        </Box>
      )}
    </MapHint>
  );
}
