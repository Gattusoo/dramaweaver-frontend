import { Skeleton } from 'antd'

/** 路由懒加载 / 首屏数据加载占位（骨架屏，避免布局跳动） */
export function PageLoading() {
  return (
    <div aria-busy="true" aria-label="页面加载中">
      <Skeleton.Input active style={{ width: 240, marginBottom: 24 }} />
      <Skeleton active paragraph={{ rows: 6 }} />
    </div>
  )
}

export default PageLoading
