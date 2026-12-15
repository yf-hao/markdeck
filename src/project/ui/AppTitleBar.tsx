import { useEffect, useState, type ReactNode } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Minus, Square, X } from 'lucide-react'
import { isTauri } from '@tauri-apps/api/core'

interface AppTitleBarProps {
  children?: ReactNode
  className?: string
}

function isMacPlatform(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform)
}

export function AppTitleBar({ children, className = '' }: AppTitleBarProps) {
  const [desktop] = useState(isTauri)
  const [mac] = useState(isMacPlatform)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!desktop) return
    const window = getCurrentWindow()
    let unlisten: (() => void) | undefined
    void window.isMaximized().then(setMaximized)
    void window.onResized(() => {
      void window.isMaximized().then(setMaximized)
    }).then((dispose) => { unlisten = dispose })
    return () => unlisten?.()
  }, [desktop])

  const minimize = (
      <button type="button" aria-label="最小化窗口" title="最小化" onClick={() => void getCurrentWindow().minimize()}>
        {mac ? <span className="mac-window-dot minimize" /> : <Minus size={14} />}
      </button>
  )
  const maximize = (
      <button type="button" aria-label={maximized ? '还原窗口' : '最大化窗口'} title={maximized ? '还原' : '最大化'} onClick={() => void getCurrentWindow().toggleMaximize()}>
        {mac
          ? <span className={`mac-window-dot maximize${maximized ? ' is-maximized' : ''}`} />
          : maximized ? <Square size={12} /> : <Square size={13} />}
      </button>
  )
  const close = (
      <button type="button" className="close" aria-label="关闭窗口" title="关闭" onClick={() => void getCurrentWindow().close()}>
        {mac ? <span className="mac-window-dot close" /> : <X size={15} />}
      </button>
  )
  const controls = desktop && (
    <div className={`app-window-controls${mac ? ' is-mac' : ''}`}>
      {mac ? <>{close}{minimize}{maximize}</> : <>{minimize}{maximize}{close}</>}
    </div>
  )

  return (
    <div className={`app-titlebar ${className}`} data-tauri-drag-region>
      {mac && controls}
      <div className="app-titlebar-content" data-tauri-drag-region>{children}</div>
      {!mac && controls}
    </div>
  )
}
