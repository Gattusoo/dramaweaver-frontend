import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, Form, Input, InputNumber, Modal, Space } from 'antd'
import { useState } from 'react'
import { subtitleApi } from '@/api/distribution'
import { getErrorMessage } from '@/api/client'
import type { SubtitleCue, SubtitleTrack } from '@/types/distribution'

interface Values { language: string; cues: SubtitleCue[] }

/** 字幕条目保持完整精度，以秒为单位；不把自由 JSON 编辑当作字幕工作流。 */
export function SubtitleEditor({ track, episodeId, onClose, onSaved }: {
  track: SubtitleTrack | null
  episodeId: number
  onClose: () => void
  onSaved: () => void
}) {
  const [form] = Form.useForm<Values>()
  const { message } = App.useApp()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const save = async (values: Values) => {
    setSaving(true)
    setError(undefined)
    try {
      const data = { language: values.language.trim(), subtitle_data: values.cues }
      if (track) await subtitleApi.update(track.id, data)
      else await subtitleApi.create({ ...data, episode: episodeId, source_type: 'MANUAL' })
      message.success(track ? '字幕已保存，请审核通过后使用' : '字幕轨已创建，请审核通过后使用')
      onSaved()
    } catch (e) {
      setError(getErrorMessage(e, '字幕保存失败'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal open title={track ? `编辑 ${track.language} 字幕` : '新建字幕轨'} width={920}
      onCancel={() => !saving && onClose()} onOk={() => form.submit()} confirmLoading={saving}
      cancelButtonProps={{ disabled: saving }} closable={!saving} mask={{ closable: !saving }} keyboard={!saving}
      okText="保存字幕" cancelText="取消">
      <Form form={form} layout="vertical" initialValues={{ language: track?.language ?? 'zh-CN', cues: track?.subtitle_data ?? [{ start: 0, end: 2, text: '' }] }} onFinish={(values: Values) => { void save(values) }} disabled={saving}>
        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
        <Form.Item label="语言代码" name="language" extra="同一分集每种语言只能有一条字幕轨，例如 zh-CN、en-US。"
          rules={[{ required: true, whitespace: true, message: '请输入语言代码' }, { max: 20 }]}>
          <Input maxLength={20} style={{ maxWidth: 240 }} />
        </Form.Item>
        <p className="sp-muted">时间单位为秒。结束时间必须晚于开始时间，字幕按时间顺序排列；重叠对白可使用重叠时间段。</p>
        <Form.List name="cues" rules={[{ validator: async (_, cues: SubtitleCue[] | undefined) => {
          if (!cues?.length) throw new Error('请至少添加一条字幕')
          if (cues.some((cue, i) => {
            const prev = cues[i - 1]
            return i > 0 && prev !== undefined && cue.start < prev.start
          })) throw new Error('字幕须按开始时间升序排列')
        } }]}>
          {(fields, { add, remove }, { errors }) => <>
            <div className="sp-subtitle-cues">
              {fields.map(({ key, name, ...rest }, index) => <div className="sp-subtitle-cue" key={key}>
                <span className="sp-muted sp-subtitle-cue__index" aria-label={`第 ${index + 1} 条`}>{index + 1}</span>
                <Form.Item {...rest} name={[name, 'start']} label="开始（秒）" rules={[{ required: true, type: 'number', min: 0, message: '请输入非负秒数' }]}>
                  <InputNumber min={0} precision={3} step={0.1} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item {...rest} name={[name, 'end']} label="结束（秒）" dependencies={[["cues", name, 'start']]}
                  rules={[{ required: true, type: 'number', min: 0, message: '请输入结束时间' }, { validator: async (_, end: number | null) => {
                    const start = form.getFieldValue(['cues', name, 'start'])
                    if (end != null && typeof start === 'number' && end <= start) throw new Error('须晚于开始时间')
                  } }]}>
                  <InputNumber min={0} precision={3} step={0.1} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item {...rest} name={[name, 'text']} label="字幕内容" className="sp-subtitle-cue__text"
                  rules={[{ required: true, whitespace: true, message: '请输入字幕内容' }]}>
                  <Input.TextArea autoSize={{ minRows: 1, maxRows: 5 }} />
                </Form.Item>
                <Button danger type="text" icon={<DeleteOutlined />} aria-label={`删除第 ${index + 1} 条字幕`} onClick={() => remove(name)} />
              </div>)}
            </div>
            <Form.ErrorList errors={errors} />
            <Space style={{ marginTop: 12 }}>
              <Button icon={<PlusOutlined />} onClick={() => {
                const cues = form.getFieldValue('cues') as SubtitleCue[] | undefined
                const start = cues?.at(-1)?.end ?? 0
                add({ start, end: start + 2, text: '' })
              }}>添加字幕</Button>
            </Space>
          </>}
        </Form.List>
      </Form>
    </Modal>
  )
}
