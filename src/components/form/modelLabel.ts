import type { AIModel, AIProvider } from '@/types/models'

/** AIModel 只带 provider id，名称从供应商列表中查 */
export function modelLabel(m: AIModel, providers: AIProvider[] = []) {
  const p = providers.find((x) => x.id === m.provider)
  return { name: m.display_name || m.model_name, provider: p?.name ?? '' }
}
