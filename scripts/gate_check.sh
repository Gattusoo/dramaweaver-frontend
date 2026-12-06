#!/usr/bin/env bash
# gate_check.sh — shortplayweb 归档前门禁
# 用法：bash scripts/gate_check.sh <change-name>
set -euo pipefail

CHANGE="${1:-}"
if [[ -z "$CHANGE" ]]; then
  echo "用法: bash scripts/gate_check.sh <change-name>" >&2
  exit 1
fi

echo "== 1/4 归档门禁 =="
npm run gate -- --change "$CHANGE" --require-complete --require-evidence

echo "== 2/4 契约静态对照（后端仓库不可用时 SKIP；不替代真实后端验收）=="
npm run contract:check

echo "== 3/4 全量静态门禁（含代码索引回归 / OpenSpec 校验）=="
npm run gate:full

echo "== 4/4 mock 冒烟 =="
npm run smoke

echo "✅ gate_check 通过：$CHANGE"
echo "注意：本脚本不覆盖真实后端和视觉证据；涉及 consumption/权限/计费/成员/凭证/信封或 UI 改动时，按 .claude/skills/frontend-delivery-quality-gate/SKILL.md 的 R4/R5 另跑。"
