import type { Asset } from '@/types/models'

/** 取列表中版本号最大的资产（同位置的最新版本）；列表为空时返回 undefined。
 *  调用方负责先按资产类型 / 状态过滤（如只传 READY 的 OUTLINE）。 */
export function latestAsset(list: Asset[]): Asset | undefined {
  let best: Asset | undefined
  for (const a of list) if (!best || a.version > best.version) best = a
  return best
}

/** 只取 READY 资产中版本号最大的一个 */
export function latestReadyAsset(list: Asset[]): Asset | undefined {
  return latestAsset(list.filter((a) => a.status === 'READY'))
}
