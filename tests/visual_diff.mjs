#!/usr/bin/env node
/**
 * 视觉回归 diff：对比两次 visual_audit 截图。
 *
 * 用法：
 *   npm run visual:full                         # 先产出当前截图 + manifest
 *   node tests/visual_diff.mjs --update         # 首次建立/显式接受当前基线
 *   node tests/visual_diff.mjs                  # 对比 tests/visual-baseline.json
 *   node tests/visual_diff.mjs --current test-results/visual-<change> --subset
 *   node tests/visual_diff.mjs --threshold 2    # 调整灰度 MAD 阈值（默认 1）
 *   node tests/visual_diff.mjs --json
 *
 * 判定：
 * - SHA-256 相同 → 未变化（快速路径）。
 * - SHA 不同但 32×32 灰度签名平均差（MAD）≤ 阈值 → 视为渲染噪声（不失败，列出供复核）。
 * - 尺寸变化 / MAD 超阈值 / 页面失败或空白 → 失败。
 * - 基线只存哈希 + 签名，不存图片；截图目录 test-results/ 仍在 gitignore。
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pngjs from 'pngjs'

const { PNG } = pngjs
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const valueOf = (name, fallback = null) => {
  const i = argv.indexOf(name)
  return i >= 0 ? (argv[i + 1] ?? fallback) : fallback
}
const has = (name) => argv.includes(name)
const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
const c = useColor
  ? {
      red: (s) => `\x1b[31m${s}\x1b[0m`,
      green: (s) => `\x1b[32m${s}\x1b[0m`,
      yellow: (s) => `\x1b[33m${s}\x1b[0m`,
      dim: (s) => `\x1b[2m${s}\x1b[0m`,
      bold: (s) => `\x1b[1m${s}\x1b[0m`,
    }
  : { red: (s) => s, green: (s) => s, yellow: (s) => s, dim: (s) => s, bold: (s) => s }

const currentDir = resolve(ROOT, valueOf('--current') ?? 'test-results/visual-full')
const baselinePath = resolve(ROOT, valueOf('--baseline') ?? 'tests/visual-baseline.json')
const manifestPath = join(currentDir, 'manifest.json')
const threshold = Number(valueOf('--threshold', '1'))
const subset = has('--subset')
const SIGNATURE_SIZE = 32

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** 32×32 灰度签名：容忍亚像素抗锯齿噪声，仍能捕捉布局/颜色/文案块变化 */
function grayscaleSignature(file) {
  const png = PNG.sync.read(readFileSync(file))
  const { width, height, data } = png
  const sums = new Float64Array(SIGNATURE_SIZE * SIGNATURE_SIZE)
  const counts = new Uint32Array(SIGNATURE_SIZE * SIGNATURE_SIZE)
  for (let y = 0; y < height; y += 1) {
    const cy = Math.min(SIGNATURE_SIZE - 1, Math.floor((y * SIGNATURE_SIZE) / height))
    for (let x = 0; x < width; x += 1) {
      const i = (width * y + x) * 4
      const luminance = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      const ci = cy * SIGNATURE_SIZE + Math.min(SIGNATURE_SIZE - 1, Math.floor((x * SIGNATURE_SIZE) / width))
      sums[ci] += luminance
      counts[ci] += 1
    }
  }
  const bytes = Uint8Array.from(sums, (sum, i) => Math.round(sum / Math.max(1, counts[i])))
  return {
    width,
    height,
    signature: Buffer.from(bytes).toString('base64'),
  }
}

const signatureBytes = (value) =>
  typeof value === 'string' ? Buffer.from(value, 'base64') : Buffer.from(value ?? [])

function loadCurrent() {
  if (!existsSync(manifestPath)) {
    console.error(
      c.red(`找不到 ${relative(ROOT, manifestPath)}；先运行 npm run visual:full`),
    )
    process.exit(1)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const entries = {}
  const unreadable = []
  for (const result of manifest.results ?? []) {
    const file = resolve(currentDir, result.file)
    const key = `${result.viewport}|${result.route}`
    if (!existsSync(file)) {
      unreadable.push(`${key}（截图缺失）`)
      continue
    }
    try {
      const image = grayscaleSignature(file)
      entries[key] = {
        file: relative(currentDir, file).replace(/\\/g, '/'),
        hash: sha256(file),
        width: image.width,
        height: image.height,
        signature: image.signature,
        ok: result.ok,
      }
    } catch (error) {
      unreadable.push(`${key}（PNG 解码失败：${error.message}）`)
    }
  }
  return { manifest, entries, unreadable }
}

function compare(before, after) {
  if (before.hash === after.hash) return { state: 'same' }
  if (before.width !== after.width || before.height !== after.height) {
    return { state: 'changed', reason: `尺寸 ${before.width}×${before.height} → ${after.width}×${after.height}` }
  }
  if (!before.signature || !after.signature) return { state: 'changed', reason: '基线缺少灰度签名' }
  const beforeBytes = signatureBytes(before.signature)
  const afterBytes = signatureBytes(after.signature)
  if (beforeBytes.length !== afterBytes.length) return { state: 'changed', reason: '灰度签名长度不一致' }
  let sum = 0
  let max = 0
  for (let i = 0; i < afterBytes.length; i += 1) {
    const diff = Math.abs(beforeBytes[i] - afterBytes[i])
    sum += diff
    if (diff > max) max = diff
  }
  const mad = sum / afterBytes.length
  return mad <= threshold
    ? { state: 'noise', mad, max }
    : { state: 'changed', mad, max }
}

function main() {
  const { manifest, entries, unreadable } = loadCurrent()
  const failed = manifest.summary?.failed ?? 0
  const blank = manifest.summary?.blank ?? 0

  if (has('--update') || has('--init')) {
    if (failed || blank || unreadable.length) {
      console.error(
        c.red(
          `拒绝更新视觉基线：manifest 失败 ${failed}、空白 ${blank}、截图缺失 ${unreadable.length}。先修复再更新。`,
        ),
      )
      process.exit(1)
    }
    const baseline = {
      generatedAt: new Date().toISOString(),
      source: relative(ROOT, manifestPath).replace(/\\/g, '/'),
      base: manifest.base,
      hash: 'sha256',
      signature: `${SIGNATURE_SIZE}x${SIGNATURE_SIZE}-gray`,
      threshold,
      deterministic: Boolean(manifest.deterministicMock),
      entries,
    }
    writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n', 'utf8')
    console.log(
      c.green(`已更新视觉基线：${relative(ROOT, baselinePath)}（${Object.keys(entries).length} 张）`),
    )
    return
  }

  if (!existsSync(baselinePath)) {
    console.log(
      c.yellow(
        `SKIP 无视觉基线（${relative(ROOT, baselinePath)}）。` +
          '首次运行用 node tests/visual_diff.mjs --update 建立基线。',
      ),
    )
    return
  }

  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'))
  const baseEntries = baseline.entries ?? {}
  const modeMismatch = Boolean(baseline.deterministic) !== Boolean(manifest.deterministicMock)
  const keys = new Set([...Object.keys(baseEntries), ...Object.keys(entries)])
  const added = []
  const removed = []
  const changed = []
  const noise = []
  for (const key of [...keys].sort()) {
    const before = baseEntries[key]
    const after = entries[key]
    if (!before) added.push(key)
    else if (!after) {
      if (!subset) removed.push(key)
    } else {
      const result = compare(before, after)
      if (result.state === 'changed') {
        changed.push({ key, reason: result.reason ?? null, mad: result.mad ?? null, max: result.max ?? null })
      } else if (result.state === 'noise') {
        noise.push({ key, mad: result.mad, max: result.max })
      }
    }
  }

  const ok =
    !failed && !blank && !unreadable.length && !added.length && !removed.length && !changed.length
  if (has('--json')) {
    process.stdout.write(
      JSON.stringify(
        {
          ok,
          baseline: relative(ROOT, baselinePath).replace(/\\/g, '/'),
          current: relative(ROOT, manifestPath).replace(/\\/g, '/'),
          total: Object.keys(entries).length,
          threshold,
          subset,
          failed,
          blank,
          unreadable,
          deterministic: {
            baseline: Boolean(baseline.deterministic),
            current: Boolean(manifest.deterministicMock),
            mismatch: modeMismatch,
          },
          added,
          removed,
          changed,
          noise,
        },
        null,
        2,
      ) + '\n',
    )
  } else {
    console.log(c.bold('\nvisual diff'))
    console.log(`  total: ${Object.keys(entries).length}；基线 ${Object.keys(baseEntries).length}${subset ? '（子集模式）' : ''}`)
    if (modeMismatch) {
      console.log(
        c.yellow(
          `  确定性模式不一致：基线 ${baseline.deterministic ? '开' : '关'} / 当前 ${manifest.deterministicMock ? '开' : '关'}；` +
            '动态页面可能误报，建议用默认自动启动的确定性 mock 重跑。',
        ),
      )
    }
    if (failed) console.log(c.red(`  截图失败: ${failed}`))
    if (blank) console.log(c.red(`  空白页: ${blank}`))
    for (const x of unreadable) console.log(c.red(`  截图缺失: ${x}`))
    for (const x of added) console.log(c.yellow(`  + 新增: ${x}`))
    for (const x of removed) console.log(c.yellow(`  - 移除: ${x}`))
    for (const x of changed) {
      const detail = x.reason ?? `MAD ${x.mad.toFixed(2)} / max ${x.max}`
      console.log(c.yellow(`  ~ 变化: ${x.key}（${detail}）`))
    }
    for (const x of noise) {
      console.log(c.dim(`  ≈ 渲染噪声: ${x.key}（MAD ${x.mad.toFixed(2)} / max ${x.max}，阈值 ${threshold}）`))
    }
    console.log(
      ok
        ? c.green('\nPASS 与基线一致（或仅有低于阈值的渲染噪声）')
        : c.red('\nFAIL 视觉有变化；确认后用 --update 接受基线'),
    )
  }
  process.exit(ok ? 0 : 1)
}

main()