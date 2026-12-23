import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons'
import { App, Button, Form, Input, Modal, Select, Tag } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { assetApi, characterApi, type CharacterPayload } from '@/api/plays'
import { voiceProfileApi } from '@/api/resources'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { useRequest } from '@/hooks/useRequest'
import type { Character } from '@/types/models'
import { CHARACTER_ROLE_LABEL, CHARACTER_ROLE_OPTIONS, initialChar } from '@/utils/labels'
import './characters.css'

const ROLE_COLOR = { PROTAGONIST: 'cyan', SUPPORTING: 'blue', ANTAGONIST: 'red' } as const

export interface CharacterListProps {
  playId: number
  characters: Character[]
  onChanged: () => void
  /** 角色增删改走 PlayScopedViewSet 默认 edit 层（owner/editor）；viewer 只读 */
  canWrite?: boolean
  /** 切剧后旧请求返回的守卫（父级 playIdRef）：晚到结果不得写到新剧 */
  isCurrentPlay?: (id: number) => boolean
}

type FormValues = Omit<CharacterPayload, 'play'>

/** 定妆海报：reference_image 指向 CHARACTER_REF 资产时显示缩略图，否则显示「待定妆」占位 */
function CharacterPoster({ character }: { character: Character }) {
  const { data: asset } = useRequest(
    () => (character.reference_image ? assetApi.get(character.reference_image) : Promise.resolve(null)),
    [character.reference_image],
  )
  const url = asset?.thumbnail_url || asset?.artifact_url || ''

  return (
    <div className={`sp-char__poster${url ? '' : ' is-empty'}`}>
      {url ? (
        <img src={url} alt={`${character.name} 的定妆照`} loading="lazy" />
      ) : (
        <span className="sp-char__placeholder" aria-hidden="true">
          <span className="sp-char__initial">{initialChar(character.name)}</span>
          <span className="sp-char__pending">待定妆</span>
        </span>
      )}
      <Tag color={ROLE_COLOR[character.role]} className="sp-char__role">
        {CHARACTER_ROLE_LABEL[character.role]}
      </Tag>
    </div>
  )
}

/** 角色列表 + 增删改：后端不会自动创建角色，对白角色、定妆与声线都依赖这里 */
export function CharacterList({ playId, characters, onChanged, canWrite = true, isCurrentPlay = () => true }: CharacterListProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<FormValues>()
  const [editing, setEditing] = useState<Character | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const saveSeqRef = useRef(0)
  // 换剧时关闭旧角色的编辑弹窗，避免把上一部的角色表单带到新剧
  // oxlint-disable-next-line react/set-state-in-effect -- 换剧时重置编辑中角色（同一路由组件不重挂载）
  useEffect(() => { setEditing(null) }, [playId])
  // 声线目录对已认证创作者只读开放（后端 VoiceProfileViewSet.list），写仍限平台管理员
  const { data: voices = [] } = useRequest(() => voiceProfileApi.list())

  const open = (c: Character | 'new') => {
    if (!canWrite) return
    setEditing(c)
    form.resetFields()
    if (c !== 'new') form.setFieldsValue({ ...c, voice_profile_id: c.voice_profile?.id ?? null })
    else form.setFieldsValue({ role: 'SUPPORTING' })
  }

  const save = async () => {
    if (!canWrite) return message.warning('只读成员不能修改角色')
    const values = await form.validateFields()
    const seq = ++saveSeqRef.current
    setSaving(true)
    try {
      if (editing === 'new') await characterApi.create({ ...values, play: playId })
      else if (editing) await characterApi.update(editing.id, values)
      if (!isCurrentPlay(playId)) return
      message.success('角色已保存')
      setEditing(null)
      onChanged()
    } catch (e) {
      if (!isCurrentPlay(playId)) return
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      if (seq === saveSeqRef.current) setSaving(false)
    }
  }

  const remove = async (c: Character) => {
    if (!canWrite) return message.warning('只读成员不能删除角色')
    try {
      await characterApi.remove(c.id)
      if (!isCurrentPlay(playId)) return
      message.success(`已删除角色「${c.name}」`)
      onChanged()
    } catch (e) {
      if (!isCurrentPlay(playId)) return
      message.error(getErrorMessage(e, '删除失败'))
    }
  }

  return (
    <>
      <div className="sp-char__toolbar">
        <div className="sp-char__toolbar-lead">
          <strong>角色</strong>
          <span>{characters.length}</span>
        </div>
        <span className="sp-char__toolbar-hint">定妆照 · 声线 · 人物设定</span>
      </div>
      {characters.length === 0 && (
        <p className="sp-char__empty-note">暂无角色。添加后可关联分镜对白、定妆照与配音声线。</p>
      )}
      <ul className="sp-char-grid" aria-label="角色列表">
        {characters.map((c) => (
          <li key={c.id} className="sp-char">
            <CharacterPoster character={c} />
            <div className="sp-char__body">
              <div className="sp-char__name-row">
                <strong className="sp-char__name">{c.name}</strong>
                {canWrite && (
                  <span className="sp-char__actions">
                    <Button type="text" size="small" icon={<EditOutlined />} aria-label={`编辑角色 ${c.name}`} onClick={() => open(c)} />
                    <AsyncPopconfirm title={`删除角色「${c.name}」？`} description="引用该角色的对白将变为无角色" okText="删除" okButtonProps={{ danger: true }} cancelText="取消" onConfirm={() => remove(c)}>
                      <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label={`删除角色 ${c.name}`} />
                    </AsyncPopconfirm>
                  </span>
                )}
              </div>
              <span className="sp-char__meta">{c.voice_profile ? `声线：${c.voice_profile.name}` : '未绑定声线'}</span>
              <span className="sp-char__desc" title={c.description}>{c.description || '—'}</span>
            </div>
          </li>
        ))}
        {canWrite && (
          <li className="sp-char sp-char--add">
            <button type="button" className="sp-char__add" aria-label="添加角色" onClick={() => open('new')}>
              <PlusOutlined />
              <span>添加角色</span>
            </button>
          </li>
        )}
      </ul>

      <Modal open={!!editing} title={editing === 'new' ? '添加角色' : '编辑角色'} okText="保存" cancelText="取消" confirmLoading={saving} onOk={() => { void save() }} onCancel={() => setEditing(null)} forceRender>
        <Form form={form} layout="vertical">
          <Form.Item label="角色名" name="name" rules={[{ required: true, message: '请填写角色名' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item label="角色定位" name="role" rules={[{ required: true }]}>
            <Select options={CHARACTER_ROLE_OPTIONS} />
          </Form.Item>
          <Form.Item label="性格背景" name="description">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={500} />
          </Form.Item>
          <Form.Item label="外貌 Prompt" name="appearance_prompt" extra="用于生成定妆照，保证各镜头人物形象一致">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} maxLength={1000} />
          </Form.Item>
          <Form.Item
            label="配音声线"
            name="voice_profile_id"
            extra={
              voices.length
                ? 'cast 会按剧本性别提示自动分配同性别默认声线；这里可手动覆盖，留空则保持未分配'
                : '暂无可选声线（声线由管理员在「声线管理」中维护）'
            }
          >
            <Select allowClear placeholder="选择声线" options={voices.map((v) => ({ value: v.id, label: v.name }))} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
