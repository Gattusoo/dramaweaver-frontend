import { App, Form, Input, Modal, Select } from 'antd'
import { useEffect, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { sceneApi } from '@/api/plays'
import type { Scene } from '@/types/models'
import { TIME_OF_DAY_OPTIONS } from '@/utils/labels'

type SceneForm = Pick<Scene, 'location' | 'time_of_day' | 'mood' | 'description'>

export interface SceneEditModalProps {
  scene: Scene | null
  onClose: () => void
  onSaved: (scene: Scene) => void
}

export function SceneEditModal({ scene, onClose, onSaved }: SceneEditModalProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<SceneForm>()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (scene) form.setFieldsValue(scene)
  }, [scene, form])

  const save = async () => {
    if (!scene) return
    const values = await form.validateFields()
    setSaving(true)
    try {
      const updated = await sceneApi.update(scene.id, values)
      message.success(`Scene ${scene.scene_number} 已保存`)
      onSaved({ ...scene, ...values, ...updated, shots: scene.shots })
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={!!scene}
      title={scene ? `编辑 Scene ${scene.scene_number}` : ''}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      onOk={() => { void save() }}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item label="地点" name="location" rules={[{ required: true, message: '请填写地点' }]}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item label="时段" name="time_of_day" rules={[{ required: true }]}>
          <Select options={TIME_OF_DAY_OPTIONS} />
        </Form.Item>
        <Form.Item label="情绪" name="mood">
          <Input placeholder="如：紧张对峙、甜蜜温馨" maxLength={50} />
        </Form.Item>
        <Form.Item label="场景描述" name="description">
          <Input.TextArea autoSize={{ minRows: 3, maxRows: 6 }} showCount maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
