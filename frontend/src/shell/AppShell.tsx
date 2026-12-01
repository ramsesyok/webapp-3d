import { useState, type ReactNode } from 'react';
import {
  AppBar,
  Box,
  Drawer,
  IconButton,
  Paper,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import ViewListIcon from '@mui/icons-material/ViewList';
import CloseIcon from '@mui/icons-material/Close';

const SIDEBAR_WIDTH = 280;
const ITEM_PANEL_WIDTH = 320;
const SETTINGS_PANEL_WIDTH = 360;

export function useDesktopPanels() {
  const theme = useTheme();
  return useMediaQuery(theme.breakpoints.up('lg'), { noSsr: true });
}

export interface AppShellProps {
  title: string;
  subtitle?: string;
  /** サイドバーの中身（機能の切り替えなど） */
  sidebar: ReactNode;
  /**
   * サイドバーを開いているか（ハンバーガーで開閉する）。省略時は AppShell の中で管理し、PC 幅では開いた状態で始める。
   * 画面を切り替えても開閉の状態を保つときや、項目を選んだら閉じるときは、画面側で持つ
   */
  sidebarOpen?: boolean;
  onSidebarOpenChange?: (open: boolean) => void;
  /** アイテム選択 Drawer の中身。省略すると列ごと出さない */
  itemPanel?: ReactNode;
  /** 狭い画面で、アイテム選択 Drawer を開くボタンの名前 */
  itemPanelLabel?: string;
  /** アイテム設定 Drawer の中身。null / undefined のときは閉じる */
  settingsPanel?: ReactNode;
  /** 狭い画面で Drawer を地図の外へよける（地図で位置を指定しているときなど） */
  hidePanels?: boolean;
  /** 狭い画面でアイテム選択 Drawer を開いているか（省略時は AppShell の中で管理する） */
  itemPanelOpen?: boolean;
  onItemPanelOpenChange?: (open: boolean) => void;
  /** 地図エリアの中身（MapCanvas と、地図の上に重ねるボタンなど） */
  map: ReactNode;
}

/**
 * 画面レイアウトの参考実装：左から サイドバー｜アイテム選択 Drawer｜アイテム設定 Drawer｜地図。
 * サイドバーはハンバーガーで開閉する（PC 幅では列ごと出し入れし、スマホ幅では画面の上に重ねる）。
 * 幅が狭い画面では、2 つの Drawer も地図の上に重ねる。
 */
export function AppShell({
  title,
  subtitle,
  sidebar,
  sidebarOpen: sidebarOpenProp,
  onSidebarOpenChange,
  itemPanel,
  itemPanelLabel = '一覧',
  settingsPanel,
  hidePanels = false,
  itemPanelOpen,
  onItemPanelOpenChange,
  map,
}: AppShellProps) {
  const isDesktop = useDesktopPanels();
  const [innerSidebarOpen, setInnerSidebarOpen] = useState(isDesktop);
  const sidebarOpen = sidebarOpenProp ?? innerSidebarOpen;
  const setSidebarOpen = (open: boolean) => {
    if (sidebarOpenProp === undefined) setInnerSidebarOpen(open);
    onSidebarOpenChange?.(open);
  };
  const [innerItemOpen, setInnerItemOpen] = useState(false);
  const itemOpen = itemPanelOpen ?? innerItemOpen;
  const setItemOpen = (open: boolean) => {
    if (itemPanelOpen === undefined) setInnerItemOpen(open);
    onItemPanelOpenChange?.(open);
  };

  const hasSettings = settingsPanel !== null && settingsPanel !== undefined && settingsPanel !== false;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100dvh', overflow: 'hidden' }}>
      <AppBar position="static" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
        <Toolbar variant="dense">
          <IconButton
            color="inherit"
            edge="start"
            aria-label={sidebarOpen ? 'メニューを閉じる' : 'メニューを開く'}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
            sx={{ mr: 1 }}
          >
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" component="h1" noWrap sx={{ fontSize: '1.05rem' }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" noWrap sx={{ ml: 2, opacity: 0.85, flex: 1 }}>
              {subtitle}
            </Typography>
          )}
          {!isDesktop && itemPanel && (
            <IconButton
              color="inherit"
              edge="end"
              aria-label={itemOpen ? `${itemPanelLabel}を閉じる` : `${itemPanelLabel}を開く`}
              aria-pressed={itemOpen}
                onClick={() => setItemOpen(!itemOpen)}
              sx={{ ml: 'auto' }}
            >
              {itemOpen ? <CloseIcon /> : <ViewListIcon />}
            </IconButton>
          )}
        </Toolbar>
      </AppBar>

      <Box sx={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {isDesktop ? (
          // 列の幅を 0 にして隠す（中身は幅を保ったまま、はみ出した分を隠す）
          <Box
            component="nav"
            aria-hidden={!sidebarOpen}
            inert={!sidebarOpen}
            sx={{
              width: sidebarOpen ? SIDEBAR_WIDTH : 0,
              flexShrink: 0,
              overflow: 'hidden',
              borderRight: sidebarOpen ? 1 : 0,
              borderColor: 'divider',
              transition: (t) => t.transitions.create('width', { duration: t.transitions.duration.shorter }),
            }}
          >
            <Box sx={{ width: SIDEBAR_WIDTH, height: '100%', overflowY: 'auto' }}>{sidebar}</Box>
          </Box>
        ) : (
          <Drawer
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            ModalProps={{ keepMounted: true }}
            slotProps={{ paper: { sx: { width: SIDEBAR_WIDTH } } }}
          >
            <Box component="nav">{sidebar}</Box>
          </Drawer>
        )}

        {isDesktop && itemPanel && (
          <Box sx={{ ...panelColumn, width: ITEM_PANEL_WIDTH }}>{itemPanel}</Box>
        )}
        {isDesktop && hasSettings && (
          <Box sx={{ ...panelColumn, width: SETTINGS_PANEL_WIDTH }}>{settingsPanel}</Box>
        )}

        <Box component="main" sx={{ position: 'relative', flex: 1, minWidth: 0 }}>
          {map}

          {!isDesktop && itemPanel && (
            <Paper
              elevation={4}
              square
              aria-hidden={!itemOpen || hidePanels || hasSettings}
              inert={!itemOpen || hidePanels || hasSettings}
              sx={{ ...overlayPanel, transform: itemOpen && !hidePanels && !hasSettings ? 'none' : 'translateX(-105%)' }}
            >
              {itemPanel}
            </Paper>
          )}
          {!isDesktop && hasSettings && (
            <Paper
              elevation={6}
              square
              aria-hidden={hidePanels}
              inert={hidePanels}
              sx={{ ...overlayPanel, zIndex: 31, transform: hidePanels ? 'translateX(-105%)' : 'none' }}
            >
              {settingsPanel}
            </Paper>
          )}
        </Box>
      </Box>
    </Box>
  );
}

const panelColumn = {
  flexShrink: 0,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  borderRight: 1,
  borderColor: 'divider',
  bgcolor: 'background.paper',
} as const;

const overlayPanel = {
  position: 'absolute',
  zIndex: 30,
  top: 0,
  bottom: 0,
  left: 0,
  width: 'min(340px, 88%)',
  display: 'flex',
  flexDirection: 'column',
  transition: 'transform 200ms ease',
} as const;
