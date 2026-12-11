/**
 * 后端英文错误文案兜底回归（mock 模式，无需后端）：
 * - 已知 DRF / SimpleJWT 默认英文 → 中文；
 * - 含中文的消息原样保留（包括 TTS / AI 缩写）；
 * - 未知英文不泄漏，回退到调用方中文 fallback。
 *
 * 用法：node tests/error_message_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH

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
    const { localizeBackendMessage } = await import('/src/api/client.ts')
    const localize = (text, fallback = '操作失败') => localizeBackendMessage(text, fallback)
    return {
      login: localize('No active account found with the given credentials', '用户名或密码错误'),
      auth: localize('Authentication credentials were not provided.', '操作失败'),
      token: localize('Token is invalid', '操作失败'),
      permission: localize('You do not have permission to perform this action.', '操作失败'),
      required: localize('This field is required.', '操作失败'),
      maxLength: localize('Ensure this field has no more than 200 characters.', '操作失败'),
      throttled: localize('Request was throttled. Expected available in 30 seconds.', '操作失败'),
      chinese: localize('作品已被冻结', '操作失败'),
      mixed: localize('TTS 模型不可用', '操作失败'),
      unknownEnglish: localize('Some unexpected backend failure', '操作失败'),
      empty: localize('', '操作失败'),
      nonStringNull: localize(null, '操作失败'),
      nonStringNumber: localize(123, '操作失败'),
      nonStringObject: localize({ detail: 'x' }, '操作失败'),
      nonStringArray: localize([], '操作失败'),
    }
  })

  record('login-invalid-credentials-zh', out.login === '用户名或密码错误', out.login)
  record('auth-required-zh', out.auth === '请先登录', out.auth)
  record('token-invalid-zh', out.token === '登录已过期，请重新登录', out.token)
  record('permission-denied-zh', out.permission === '无权限执行此操作', out.permission)
  record('field-required-zh', out.required === '此项必填', out.required)
  record('field-max-length-zh', out.maxLength === '长度不能超过 200 个字符', out.maxLength)
  record('throttled-zh', out.throttled === '请求过于频繁，请稍后重试', out.throttled)
  record('chinese-preserved', out.chinese === '作品已被冻结', out.chinese)
  record('mixed-chinese-preserved', out.mixed === 'TTS 模型不可用', out.mixed)
  record('unknown-english-falls-back', out.unknownEnglish === '操作失败', out.unknownEnglish)
  record('empty-falls-back', out.empty === '操作失败', out.empty)
  record('non-string-null-falls-back', out.nonStringNull === '操作失败', out.nonStringNull)
  record('non-string-number-falls-back', out.nonStringNumber === '操作失败', out.nonStringNumber)
  record('non-string-object-falls-back', out.nonStringObject === '操作失败', out.nonStringObject)
  record('non-string-array-falls-back', out.nonStringArray === '操作失败', out.nonStringArray)
} finally {
  await browser.close()
}

const failed = results.filter((item) => !item.ok)
console.log(`PASS ${results.length - failed.length}/${results.length}`)
if (failed.length) process.exit(1)
