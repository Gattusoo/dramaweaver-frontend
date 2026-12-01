import { theme, type ThemeConfig } from 'antd'

/**
 * 设计系统：中性石墨 + 暖琥珀（影像工作室质感，去 AI 味）
 * - 底色偏暖中性灰（不带蓝紫），卡片两层，1px 描边分层
 * - 品牌：暖琥珀 #D9A441，实色无渐变无发光；状态色压饱和
 * - antd 走 darkAlgorithm，CSS 变量见 src/index.css，两边保持一致
 * - 字体：系统中文字体，数字等宽
 */
export const colors = {
  primary: '#D9A441',
  primaryHover: '#E2B769',
  accent: '#E2B769',
  background: '#121316',
  card: '#17181C',
  elevated: '#1D1F24',
  foreground: '#E6E7EA',
  muted: '#1B1C20',
  mutedForeground: '#8E9199',
  border: '#26282E',
  success: '#4CAF82',
  warning: '#D9A441',
  error: '#E07A6E',
  info: '#8E9199',
} as const

/** 数据可视化分类色（按 provider_type 区分）：降低饱和，避免彩虹面板感 */
export const providerTypeColor = {
  LLM: '#E2B769',
  TTS: '#8E9199',
  IMAGE: '#4CAF82',
  VIDEO: '#C99A5B',
} as const

export const fontFamily = [
  '"PingFang SC"',
  '"Microsoft YaHei"',
  '"Noto Sans SC"',
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  'Roboto',
  'sans-serif',
].join(', ')

export const themeConfig: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: colors.primary,
    colorInfo: colors.info,
    colorSuccess: colors.success,
    colorWarning: colors.warning,
    colorError: colors.error,
    colorLink: colors.primary,
    colorTextBase: colors.foreground,
    colorBgBase: colors.background,
    colorBgLayout: colors.background,
    colorBgContainer: colors.card,
    colorBgElevated: colors.elevated,
    colorBorder: colors.border,
    colorBorderSecondary: colors.border,
    borderRadius: 8,
    borderRadiusLG: 12,
    fontFamily,
    fontSize: 14,
    controlHeight: 36,
    wireframe: false,
  },
  components: {
    Layout: {
      siderBg: colors.background,
      headerBg: colors.background,
      bodyBg: colors.background,
      headerHeight: 56,
      headerPadding: '0 24px',
    },
    Card: {
      paddingLG: 20,
    },
    Table: {
      headerBg: colors.elevated,
      rowHoverBg: colors.elevated,
      borderColor: colors.border,
    },
    Button: {
      primaryShadow: 'none',
    },
    Segmented: {
      itemSelectedBg: colors.muted,
      trackBg: colors.card,
    },
    Steps: {
      iconSize: 28,
    },
  },
}
