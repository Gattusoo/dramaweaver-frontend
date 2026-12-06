/**
 * 本机/CI Edge 可执行文件路径（所有浏览器测试统一从这里取，禁止再各自硬编码）。
 *
 * 默认：本机 Windows Edge 固定安装路径。
 * 覆盖：环境变量 EDGE_PATH（CI / Edge 装在别处的机器上设它，不改代码）。
 * 未找到时启动会失败并提示设置 EDGE_PATH——这是预期行为，不要静默换浏览器。
 */
export const EDGE_PATH =
  process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
