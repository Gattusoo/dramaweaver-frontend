/**
 * 素材库 BGM 授权判定（与后端 apps/creation/bgm.py 同构，页面与 mock 共用单一实现）。
 * 后端：asset_type=BGM 且 is_public=true（缺省按 true）时 license/source/attribution 去空白后均须非空。
 */
export const BGM_LICENSE_FIELDS = ['license', 'source', 'attribution'] as const

export type BgmLicenseField = (typeof BGM_LICENSE_FIELDS)[number]

/** 公开 BGM 判定：is_public 缺省（undefined/null）按后端模型默认 true 处理 */
export function isPublicBgm(assetType: string | null | undefined, isPublic: boolean | null | undefined): boolean {
  return assetType === 'BGM' && isPublic !== false
}

/** 返回缺失的授权字段名（仅公开 BGM 校验；非 BGM 或私有返回空数组） */
export function missingBgmLicenseFields(
  assetType: string | null | undefined,
  isPublic: boolean | null | undefined,
  values: Partial<Record<BgmLicenseField, string | null | undefined>>,
): BgmLicenseField[] {
  if (!isPublicBgm(assetType, isPublic)) return []
  return BGM_LICENSE_FIELDS.filter((field) => !String(values[field] ?? '').trim())
}
