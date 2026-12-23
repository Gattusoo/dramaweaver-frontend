#!/usr/bin/env node
/** 安装仓库内 git hooks：git config core.hooksPath .githooks */
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const hooks = ['pre-commit', 'commit-msg']

for (const name of hooks) {
  const hook = join(ROOT, '.githooks', name)
  if (!existsSync(hook)) {
    console.error(`缺少 .githooks/${name}`)
    process.exit(1)
  }
}

const res = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], {
  cwd: ROOT,
  stdio: 'inherit',
  shell: false,
})
if (res.status !== 0) {
  console.error('git config core.hooksPath 失败')
  process.exit(res.status ?? 1)
}

for (const name of hooks) {
  try {
    chmodSync(join(ROOT, '.githooks', name), 0o755)
  } catch {
    // Windows 上 chmod 可能无效；Git for Windows 仍能通过 shell 执行 hook
  }
}

console.log('已启用 .githooks/pre-commit（npm run gate，含代码索引检查）')
console.log('已启用 .githooks/commit-msg（Conventional Commits 首行校验）')
console.log('如从 Windows 提交后发现 hook 未执行，请在 WSL/Git Bash 中运行：')
for (const name of hooks) console.log(`  git update-index --chmod=+x .githooks/${name}`)