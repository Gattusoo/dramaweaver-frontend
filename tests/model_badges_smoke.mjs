/**
 * 模型分类标签派生规则回归（mock 模式，无需后端）：
 * - 类型来自 model_type；
 * - 多模态只认 supports_vision === true；
 * - 免费只认显式 is_free === true，零价/空 cost_config 不推断；
 * - 上下文只认显式正数，缺失/0/非法值不展示；128000 → 128K，1000000 → 1M。
 *
 * 用法：node tests/model_badges_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const page = await browser.newPage()
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })

  const out = await page.evaluate(async () => {
    const { modelBadges } = await import('/src/utils/modelBadges.ts')
    const labels = (model, options) => modelBadges(model, options).map((b) => b.label)
    return {
      typeImage: labels({ model_type: 'IMAGE' }),
      multimodal: labels({ model_type: 'LLM', capabilities: { supports_vision: true } }),
      multimodalFalse: labels({ model_type: 'LLM', capabilities: { supports_vision: false } }),
      freeExplicit: labels({ model_type: 'IMAGE', capabilities: { is_free: true } }),
      freeInCost: labels({ model_type: 'IMAGE', cost_config: { is_free: true } }),
      zeroPrice: labels({ model_type: 'IMAGE', cost_config: { cost_per_image: 0 } }),
      emptyCost: labels({ model_type: 'IMAGE', cost_config: {} }),
      context128: labels({ model_type: 'LLM', capabilities: { context_window: 128000 } }),
      contextString: labels({ model_type: 'LLM', capabilities: { context_length: '32768' } }),
      context1m: labels({ model_type: 'LLM', capabilities: { context_window: 1000000 } }),
      contextMissing: labels({ model_type: 'LLM', capabilities: {} }),
      contextZero: labels({ model_type: 'LLM', capabilities: { context_window: 0 } }),
      contextInvalid: labels({ model_type: 'LLM', capabilities: { context_window: 'lots' } }),
      typeHidden: labels({ model_type: 'IMAGE' }, { showType: false }),
    }
  })

  const has = (arr, label) => arr.includes(label)
  record('type-image', has(out.typeImage, '图像'), out.typeImage.join(','))
  record('multimodal-true', has(out.multimodal, '多模态'), out.multimodal.join(','))
  record('multimodal-false-not-tagged', !has(out.multimodalFalse, '多模态'), out.multimodalFalse.join(','))
  record('free-explicit-capabilities', has(out.freeExplicit, '免费'), out.freeExplicit.join(','))
  record('free-explicit-cost-config', has(out.freeInCost, '免费'), out.freeInCost.join(','))
  record('zero-price-not-free', !has(out.zeroPrice, '免费'), out.zeroPrice.join(','))
  record('empty-cost-not-free', !has(out.emptyCost, '免费'), out.emptyCost.join(','))
  record('context-128k', has(out.context128, '128K 上下文'), out.context128.join(','))
  record('context-string-number', has(out.contextString, '32.8K 上下文'), out.contextString.join(','))
  record('context-1m', has(out.context1m, '1M 上下文'), out.context1m.join(','))
  record('context-missing-hidden', !out.contextMissing.some((l) => l.includes('上下文')), out.contextMissing.join(','))
  record('context-zero-hidden', !out.contextZero.some((l) => l.includes('上下文')), out.contextZero.join(','))
  record('context-invalid-hidden', !out.contextInvalid.some((l) => l.includes('上下文')), out.contextInvalid.join(','))
  record('show-type-false', !has(out.typeHidden, '图像'), out.typeHidden.join(','))
} finally {
  await browser.close()
}

const failed = results.filter((item) => !item.ok)
console.log(`PASS ${results.length - failed.length}/${results.length}`)
if (failed.length) process.exit(1)
