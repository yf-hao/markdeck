import { useState, type FormEvent } from 'react'
import { ChevronRight, FileText, FolderOpen, Moon, MoreHorizontal, Plus, Sun, X } from 'lucide-react'
import { AppTitleBar } from './AppTitleBar'

export interface RecentProject {
  path: string
  name: string
  lastOpenedAt: number
}

interface ProjectHomeProps {
  isBusy: boolean
  error: string
  projectAccessAvailable?: boolean
  isDialog?: boolean
  recentProjects?: RecentProject[]
  onCreate: (name: string) => void
  onOpen: () => void
  onOpenRecent?: (path: string) => void
  onRemoveRecent?: (path: string) => void
  onContinueExample?: () => void
  appearance?: 'light' | 'dark'
  onToggleAppearance?: () => void
  onClose?: () => void
}

function shortenPath(path: string): string {
  const homePath = path.match(/^\/Users\/[^/]+(\/.*)$/)
  if (homePath) return `~${homePath[1]}`
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : path
}

function formatLastOpened(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  const clock = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  const dateKey = (value: Date) => `${value.getFullYear()}-${value.getMonth()}-${value.getDate()}`
  if (dateKey(date) === dateKey(now)) return `今天 ${clock}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (dateKey(date) === dateKey(yesterday)) return `昨天 ${clock}`
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

export function ProjectHome({
  isBusy,
  error,
  projectAccessAvailable = true,
  isDialog = false,
  recentProjects = [],
  onCreate,
  onOpen,
  onOpenRecent,
  onRemoveRecent,
  onContinueExample,
  appearance = 'light',
  onToggleAppearance,
  onClose,
}: ProjectHomeProps) {
  const [name, setName] = useState('')
  const [showAllRecent, setShowAllRecent] = useState(false)
  const [menuPath, setMenuPath] = useState<string | null>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onCreate(name)
  }

  const form = (
    <form className="project-home-form" onSubmit={submit}>
      <label htmlFor={isDialog ? 'project-name-dialog' : 'project-name'}>新项目名称</label>
      <input
        id={isDialog ? 'project-name-dialog' : 'project-name'}
        value={name}
        maxLength={64}
        onChange={(event) => setName(event.target.value)}
        placeholder="例如：物理课第一章"
        disabled={isBusy || !projectAccessAvailable}
      />
      <button className="button button-primary" type="submit" disabled={isBusy || !projectAccessAvailable || !name.trim()}>
        <Plus size={17} /> 新建项目
      </button>
    </form>
  )

  if (isDialog) {
    return (
      <div className="project-dialog-backdrop">
        <section className="project-home-card project-home-dialog">
          <button className="dialog-close" type="button" aria-label="关闭" onClick={onClose}><X size={18} /></button>
          <span className="brand-mark project-home-mark">M</span>
          <h1>切换项目</h1>
          <p>创建一个演示项目，或打开已有项目。项目文件保存在你选择的位置。</p>
          {form}
          <div className="project-home-divider"><span>或者</span></div>
          <button className="button button-secondary project-open-button" type="button" disabled={isBusy || !projectAccessAvailable} onClick={onOpen}>
            <FolderOpen size={16} /> 打开已有项目
          </button>
          {isBusy && <p className="project-home-message" role="status">正在处理项目…</p>}
          {error && <p className="project-home-error" role="alert">{error}</p>}
        </section>
      </div>
    )
  }

  const visibleProjects = showAllRecent ? recentProjects : recentProjects.slice(0, 3)

  return (
    <section className={`project-home-card project-home-welcome appearance-${appearance}`}>
        <AppTitleBar className="home-titlebar">
          <a className="brand" href="#" aria-label="MarkDeck 首页" data-tauri-drag-region>
            <span className="brand-mark">M</span>
            <strong>MarkDeck</strong>
          </a>
        {onToggleAppearance && (
          <button
            className="home-appearance-toggle"
            type="button"
            title={appearance === 'light' ? '切换到暗色界面' : '切换到亮色界面'}
            aria-label={appearance === 'light' ? '切换到暗色界面' : '切换到亮色界面'}
            onClick={onToggleAppearance}
          >
            {appearance === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
        )}
        </AppTitleBar>
        <header className="project-home-header">
          <span className="brand-mark project-home-mark">M</span>
          <h1>欢迎使用 MarkDeck</h1>
          <p>创建一个演示项目，或打开已有项目。项目文件保存在你选择的位置。</p>
        </header>

        <div className="project-home-columns">
          <section className="project-home-create" aria-label="新建或打开项目">
            {form}
            <div className="project-home-divider"><span>或者</span></div>
            <button className="button button-secondary project-open-button" type="button" disabled={isBusy || !projectAccessAvailable} onClick={onOpen}>
              <FolderOpen size={17} /> 打开已有项目
            </button>
            {onContinueExample && (
              <button className="button button-secondary project-open-button project-example-button" type="button" onClick={onContinueExample}>
                继续使用浏览器示例
              </button>
            )}
          </section>

          <section className="project-home-recent" aria-label="最近项目">
            <div className="project-home-recent-heading">
              <h2>最近项目</h2>
              {recentProjects.length > 0 && (
                <button type="button" onClick={() => setShowAllRecent((value) => !value)}>
                  {showAllRecent && recentProjects.length > 3 ? '收起' : '全部'} <ChevronRight size={16} />
                </button>
              )}
            </div>
            {recentProjects.length === 0 ? (
              <p className="project-home-recent-empty">打开过的项目会显示在这里</p>
            ) : (
              <div className="project-home-recent-list">
                {visibleProjects.map((project) => (
                  <div className="project-home-recent-row" key={project.path}>
                    <button
                      className="project-home-recent-open"
                      type="button"
                      disabled={isBusy || !onOpenRecent}
                      onClick={() => onOpenRecent?.(project.path)}
                      title={`打开 ${project.name}`}
                    >
                      <span className="project-home-file-icon"><FileText size={23} /></span>
                      <span className="project-home-recent-copy">
                        <strong>{project.name}</strong>
                        <small title={project.path}>{shortenPath(project.path)}</small>
                      </span>
                      <time dateTime={new Date(project.lastOpenedAt).toISOString()}>{formatLastOpened(project.lastOpenedAt)}</time>
                    </button>
                    <div className="project-home-recent-menu-wrap">
                      <button
                        className="project-home-recent-menu-button"
                        type="button"
                        aria-label={`项目 ${project.name} 的更多操作`}
                        aria-expanded={menuPath === project.path}
                        onClick={() => setMenuPath((current) => current === project.path ? null : project.path)}
                      >
                        <MoreHorizontal size={19} />
                      </button>
                      {menuPath === project.path && (
                        <div className="project-home-recent-menu" role="menu">
                          <button type="button" role="menuitem" onClick={() => {
                            onRemoveRecent?.(project.path)
                            setMenuPath(null)
                          }}>从最近项目中移除</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {isBusy && <p className="project-home-message" role="status">正在处理项目…</p>}
        {error && <p className="project-home-error" role="alert">{error}</p>}
    </section>
  )
}
