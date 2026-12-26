import { App, Form, Input, InputNumber, Modal, Select } from 'antd'
import { useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { inspirationApi } from '@/api/inspiration'
import type { Inspiration, InspirationCategory, InspirationPayload } from '@/types/inspiration'
import type { Play, User } from '@/types/models'
import { canWritePlay } from '@/utils/permissions'
import { countChars } from '@/utils/text'
import { CATEGORY_OPTIONS, SOURCE_LABEL } from './meta'

type PlayChoice = number | 'global'

type FormValues = {
  play: PlayChoice
  category: InspirationCategory
  content: string
  rating: number
}

export interface InspirationFormModalProps {
  /** 'new' 新建；Inspiration 编辑（父组件仅在弹窗打开时挂载，关闭即卸载） */
  target: Inspiration | 'new'
  user: User | null
  plays: Play[]
  /** 新建默认所属：'global'（管理员在全局视图）或 URL 带入的可创建短剧 id；null 时回退（管理员→全局，普通用户→首个可写短剧） */
  defaultPlay: PlayChoice | null
  onCancel: () => void
  onSaved: () => Promise<unknown>
}

const DEFAULTS: Pick<FormValues, 'category' | 'content' | 'rating'> = {
  category: 'other',
  content: '',
  rating: 3,
}

/** 新建默认所属：显式全局（仅管理员）/ 可创建短剧（管理员可代建任意 play）/ 回退（管理员→全局，普通用户→首个可写短剧） */
function resolveNewPlay(isAdmin: boolean, creatablePlays: Play[], defaultPlay: PlayChoice | null): PlayChoice {
  const fallback: PlayChoice = isAdmin ? 'global' : (creatablePlays[0]?.id ?? 'global')
  if (defaultPlay === null) return fallback
  if (defaultPlay === 'global') return isAdmin ? 'global' : fallback
  if (isAdmin || creatablePlays.some((p) => p.id === defaultPlay)) return defaultPlay
  return fallback
}

/**
 * 新建/编辑灵感表单：新建可选所属（可写短剧 + 管理员可见全局）；编辑只 PATCH content/category/rating。
 * 表单初值只在挂载时算一次（父组件按 target 重挂载）：/plays/ 异步返回或 URL 变化都不会清空用户已填内容。
 */
function InspirationFormModal({ target, user, plays, defaultPlay, onCancel, onSaved }: InspirationFormModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)
  const isAdmin = Boolean(user?.is_platform_admin)
  const isNew = target === 'new'
  const editing: Inspiration | null = target === 'new' ? null : target

  // 管理员可代建任意可见短剧的灵感（后端 perform_create：can_write_play 或管理员）；普通用户仅可写短剧
  const creatablePlays = useMemo(
    () => plays.filter((p) => isAdmin || canWritePlay(user, p)),
    [plays, isAdmin, user],
  )
  const playOptions = useMemo(() => {
    const options: { value: PlayChoice; label: string }[] = []
    if (isAdmin) options.push({ value: 'global', label: '全局灵感（全员可读）' })
    for (const p of creatablePlays) options.push({ value: p.id, label: p.title })
    // URL 带入的 play 不在管理员可见列表时（管理员非该剧成员）补占位选项：后端 perform_create 只要求 play 存在
    if (isAdmin && defaultPlay !== null && defaultPlay !== 'global' && !creatablePlays.some((p) => p.id === defaultPlay)) {
      options.push({ value: defaultPlay, label: `短剧 #${defaultPlay}` })
    }
    return options
  }, [isAdmin, creatablePlays, defaultPlay])
  const [initialValues] = useState<FormValues>(() => {
    if (target !== 'new') {
      return {
        play: target.play == null ? 'global' : target.play,
        category: target.category,
        content: target.content,
        rating: target.rating,
      }
    }
    return { ...DEFAULTS, play: resolveNewPlay(isAdmin, creatablePlays, defaultPlay) }
  })

  const editingPlayLabel = editing
    ? editing.play == null
      ? '全局灵感（全员可读）'
      : (plays.find((p) => p.id === editing.play)?.title ?? `短剧 #${editing.play}`)
    : ''

  const submit = async () => {
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const content = values.content.trim()
    setSaving(true)
    try {
      if (isNew) {
        const payload: InspirationPayload = {
          play: values.play === 'global' ? null : values.play,
          category: values.category,
          content,
          rating: values.rating,
        }
        await inspirationApi.create(payload)
        message.success('灵感已创建')
      } else if (editing) {
        // 编辑只提交可写字段：play/source/used_count 只读，避免误发后端不期望修改的字段
        await inspirationApi.update(editing.id, { content, category: values.category, rating: values.rating })
        message.success('灵感已保存')
      }
      await onSaved()
      onCancel()
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title={isNew ? '新建灵感' : '编辑灵感'}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      onOk={() => { void submit() }}
      onCancel={onCancel}
      destroyOnHidden
      width={640}
    >
      <Form form={form} layout="vertical" requiredMark="optional" initialValues={initialValues}>
        {isNew ? (
          <Form.Item
            label="所属"
            name="play"
            rules={[{ required: true, message: '请选择所属短剧或全局' }]}
            extra="普通用户只能为自己可写的短剧（owner/editor）新建；全局灵感仅平台管理员可新建"
          >
            <Select
              aria-label="所属短剧或全局"
              options={playOptions}
              placeholder="选择短剧或全局灵感"
            />
          </Form.Item>
        ) : (
          <Form.Item label="所属" extra="所属短剧、来源与使用次数只读；编辑只更新内容、分类与评分">
            <Input value={editingPlayLabel} disabled readOnly />
          </Form.Item>
        )}
        <Form.Item label="分类" name="category" rules={[{ required: true, message: '请选择分类' }]}>
          <Select aria-label="灵感分类" options={CATEGORY_OPTIONS} />
        </Form.Item>
        <Form.Item
          label="内容"
          name="content"
          rules={[
            {
              validator: (_, value: unknown) => {
                const text = typeof value === 'string' ? value.trim() : ''
                if (!text) return Promise.reject(new Error('灵感内容不能为空'))
                if (countChars(text) > 2000) return Promise.reject(new Error('灵感内容不能超过 2000 字'))
                return Promise.resolve()
              },
            },
          ]}
          extra={
            editing
              ? `来源：${SOURCE_LABEL[editing.source]} · 使用次数：${editing.used_count}（只读）`
              : '最多 2000 字，提交时会去除首尾空白'
          }
        >
          <Input.TextArea
            aria-label="灵感内容"
            autoSize={{ minRows: 4, maxRows: 8 }}
            showCount
            placeholder="写下可复用的创意素材，如一句钩子、一场戏或一段对白"
          />
        </Form.Item>
        <Form.Item
          label="评分"
          name="rating"
          rules={[
            {
              validator: (_, value: unknown) => {
                if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
                  return Promise.reject(new Error('评分须为 1-5 的整数'))
                }
                return Promise.resolve()
              },
            },
          ]}
          extra="1-5 的整数，默认 3；列表按评分与创建时间倒序"
        >
          <InputNumber aria-label="评分" precision={0} style={{ width: 160 }} />
        </Form.Item>
      </Form>
    </Modal>
  )
}

export default InspirationFormModal
