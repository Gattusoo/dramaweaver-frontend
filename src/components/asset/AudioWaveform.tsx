import { PauseCircleFilled, PlayCircleFilled } from '@ant-design/icons'
import { Button, Tooltip } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatDuration } from '@/utils/labels'

export interface AudioWaveformProps {
  src?: string | undefined
  /** 秒 */
  duration?: number | undefined
  /** 用于生成稳定波形 & 无障碍名称 */
  label?: string
  bars?: number
}

/** 由字符串生成稳定的伪随机柱高（25%~100%） */
function buildBars(key: string, count: number): number[] {
  const out: number[] = []
  let seed = 7
  // 仅作装饰性稳定种子（非展示切分），按 code point 累加保持原视觉结果
  for (const c of key) seed += c.charCodeAt(0)
  for (let i = 0; i < count; i++) {
    seed = (seed * 9301 + 49297) % 233280
    out.push(25 + (seed / 233280) * 75)
  }
  return out
}

/** 简版音频波形：时长 + 播放控制 + 播放进度高亮（波形为装饰性） */
export function AudioWaveform({ src, duration = 0, label = '音频', bars = 32 }: AudioWaveformProps) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)

  const heights = useMemo(() => buildBars(label + duration, bars), [label, duration, bars])

  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    const onTime = () => setProgress(el.duration ? el.currentTime / el.duration : 0)
    const onEnd = () => {
      setPlaying(false)
      setProgress(0)
    }
    el.addEventListener('timeupdate', onTime)
    el.addEventListener('ended', onEnd)
    return () => {
      el.removeEventListener('timeupdate', onTime)
      el.removeEventListener('ended', onEnd)
    }
  }, [src])

  const toggle = async () => {
    const el = audioRef.current
    if (!el) return
    if (playing) {
      el.pause()
      setPlaying(false)
    } else {
      try {
        await el.play()
        setPlaying(true)
      } catch {
        setPlaying(false)
      }
    }
  }

  const disabled = !src
  const button = (
    <Button
      type="text"
      shape="circle"
      size="large"
      disabled={disabled}
      onClick={() => { void toggle() }}
      aria-label={`${playing ? '暂停' : '播放'}${label}`}
      icon={playing ? <PauseCircleFilled /> : <PlayCircleFilled />}
      className="sp-wave__btn"
    />
  )

  return (
    <div className="sp-wave">
      {disabled ? <Tooltip title="暂无可试听音频">{button}</Tooltip> : button}
      <div className="sp-wave__bars" aria-hidden="true">
        {heights.map((h, i) => (
          <span key={i} style={{ height: `${h}%` }} className={i / bars < progress ? 'is-played' : undefined} />
        ))}
      </div>
      <span className="sp-wave__time sp-num">{formatDuration(duration) ?? '0s'}</span>
      {src && <audio ref={audioRef} src={src} preload="none" />}
    </div>
  )
}

export default AudioWaveform
