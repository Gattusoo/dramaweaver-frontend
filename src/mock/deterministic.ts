/**
 * 确定性 mock 模式（仅视觉审计/截图回归使用）。
 *
 * VITE_MOCK_DETERMINISTIC=true 时：
 * - 冻结 mock 时间，避免相对时间文案在两次截图之间变化；
 * - 固定随机值，避免统计抖动 / 剧集状态随机推进；
 * - 延迟归零，避免异步渲染未稳定。
 *
 * 普通开发与 smoke 不设置该变量，行为保持不变。
 */
export const MOCK_DETERMINISTIC = import.meta.env.VITE_MOCK_DETERMINISTIC === 'true'

/** 与 tests/visual_audit.mjs 的 page.clock.setFixedTime 保持一致 */
export const MOCK_FIXED_TIME = Date.parse('2026-12-01T08:00:00Z')

export const mockNow = () => (MOCK_DETERMINISTIC ? MOCK_FIXED_TIME : Date.now())
export const mockNowIso = () => new Date(mockNow()).toISOString()
export const mockRandom = () => (MOCK_DETERMINISTIC ? 0.5 : Math.random())