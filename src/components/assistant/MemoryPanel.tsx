import { BookOutlined, EditOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Empty, Input, Skeleton, Space } from 'antd'
import { isAxiosError } from 'axios'
import { useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { useRequest } from '@/hooks/useRequest'
import type { AssistantMemory } from '@/types/assistant'

const MAX_CHARS = 20000

/**
 * 短剧长期记忆：助手跨会话共享的工作笔记（Markdown）。
 * 保存带 revision 乐观锁：期间被助手或他人改过会返回 409，此时展示最新内容，用户合并后再存，不会静默覆盖。
 */
export function MemoryPanel({ playId, canWrite }: { playId: number; canWrite: boolean }) {
  const { message } = App.useApp()
  const mem = useRequest(() => assistantApi.getMemory(playId), [playId])
  const [draft, setDraft] = useState<string | null>(null)
  /** 编辑基于的版本：进入编辑时锁定，避免轮询刷新后悄悄换基线 */
  const [baseRevision, setBaseRevision] = useState('')
  const [conflict, setConflict] = useState<AssistantMemory | null>(null)
  const [saving, setSaving] = useState(false)

  const startEdit = () => {
    if (!mem.data) return
    setDraft(mem.data.content)
    setBaseRevision(mem.data.revision)
    setConflict(null)
  }

  const save = async () => {
    if (draft == null) return
    setSaving(true)
    try {
      await assistantApi.saveMemory(playId, draft, baseRevision)
      setDraft(null)
      setConflict(null)
      await mem.refresh(true)
      message.success('记忆已保存')
    } catch (e) {
      if (isAxiosError(e) && e.response?.status === 409) {
        // 409 携带最新记忆供合并：新后端把 content/revision 透传到错误体顶层（client 归一化后可直接读），
        // 旧后端 / mock 缺失时才回读一次最新记忆，保证合并基线与展示内容都基于服务端最新版本。
        const body = e.response.data as Partial<AssistantMemory> | undefined
        const latest =
          body && typeof body.content === 'string' && typeof body.revision === 'string'
            ? { content: body.content, revision: body.revision, updated_at: body.updated_at ?? null }
            : await mem.refresh(true)
        if (latest) {
          setConflict(latest)
          setBaseRevision(latest.revision)
        } else {
          message.error('记忆已被修改，但最新内容读取失败，请刷新后重试')
        }
      } else {
        message.error(getErrorMessage(e, '保存失败'))
      }
    } finally {
      setSaving(false)
    }
  }

  if (mem.loading && !mem.data) return <Skeleton active paragraph={{ rows: 4 }} />
  if (mem.error && !mem.data) {
    return (
      <Empty description="记忆暂时加载不出来">
        <Button icon={<ReloadOutlined />} onClick={() => void mem.refresh()}>重试</Button>
      </Empty>
    )
  }

  const content = mem.data?.content ?? ''
  return (
    <section className="sp-memory" aria-labelledby="sp-memory-title">
      <header className="sp-memory__head">
        <h3 id="sp-memory-title"><BookOutlined aria-hidden="true" /> 长期记忆</h3>
        {canWrite && draft == null && (
          <Button size="small" icon={<EditOutlined />} onClick={startEdit}>编辑</Button>
        )}
      </header>
      <p className="sp-muted sp-memory__note">
        助手在你确认偏好后记下的要点，所有会话共享。助手需要时才会读取，不会自动带入每次对话。
      </p>

      {draft != null ? (
        <>
          {conflict && (
            <Alert
              type="warning"
              showIcon
              title="记忆在你编辑期间被修改过"
              description={
                <>
                  <p style={{ margin: '0 0 8px' }}>最新内容如下，请把需要的部分合并到你的版本后再保存：</p>
                  <pre className="sp-memory__latest">{conflict.content || '（空）'}</pre>
                  <Button size="small" onClick={() => setDraft(conflict.content)}>用最新内容替换我的草稿</Button>
                </>
              }
              style={{ marginBottom: 12 }}
            />
          )}
          <label htmlFor="sp-memory-input" className="sp-visually-hidden">长期记忆内容（Markdown）</label>
          <Input.TextArea
            id="sp-memory-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_CHARS}
            showCount
            autoSize={{ minRows: 6, maxRows: 20 }}
            className="sp-mono"
          />
          <Space style={{ marginTop: 12 }}>
            <Button type="primary" size="small" loading={saving} onClick={() => void save()}>
              {conflict ? '合并后保存' : '保存'}
            </Button>
            <Button size="small" disabled={saving} onClick={() => { setDraft(null); setConflict(null) }}>取消</Button>
          </Space>
        </>
      ) : content ? (
        <pre className="sp-memory__content">{content}</pre>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有记忆。在对话里说“记住：本剧对白不超过 20 字”，助手确认后会记下来。" />
      )}
    </section>
  )
}
