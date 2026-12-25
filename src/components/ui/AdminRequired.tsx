import { Result } from 'antd'

/** 仅平台管理员可访问的 hub / 页面提示 */
export function AdminRequired() {
  return (
    <Result
      status="403"
      title="仅平台管理员可访问"
      subTitle="该区域需要平台管理员标记；普通用户访问管理端点会得到 403。"
    />
  )
}

export default AdminRequired
