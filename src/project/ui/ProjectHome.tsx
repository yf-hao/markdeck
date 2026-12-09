import { useState, type FormEvent } from 'react'
import { FolderOpen, Plus, X } from 'lucide-react'

interface ProjectHomeProps {
  isBusy: boolean
  error: string
  projectAccessAvailable?: boolean
  isDialog?: boolean
  onCreate: (name: string) => void
  onOpen: () => void
  onContinueExample?: () => void
  onClose?: () => void
}

export function ProjectHome({
  isBusy,
  error,
  projectAccessAvailable = true,
  isDialog = false,
  onCreate,
  onOpen,
  onContinueExample,
  onClose,
}: ProjectHomeProps) {
  const [name, setName] = useState('')

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onCreate(name)
  }

  const content = (
    <section className={`project-home-card${isDialog ? ' project-home-dialog' : ''}`}>
      {isDialog && (
        <button className="dialog-close" type="button" aria-label="关闭" onClick={onClose}>
          <X size={18} />
        </button>
      )}
      <span className="brand-mark project-home-mark">M</span>
      <h1>{isDialog ? '切换项目' : '欢迎使用 MarkDeck'}</h1>
      <p>创建一个演示项目，或打开已有项目。项目文件保存在你选择的位置。</p>
      <form className="project-home-form" onSubmit={submit}>
        <label htmlFor="project-name">新项目名称</label>
        <input
          id="project-name"
          value={name}
          maxLength={64}
          onChange={(event) => setName(event.target.value)}
          placeholder="例如：物理课第一章"
          disabled={isBusy || !projectAccessAvailable}
        />
        <button className="button button-primary" type="submit" disabled={isBusy || !projectAccessAvailable || !name.trim()}>
          <Plus size={16} /> 新建项目
        </button>
      </form>
      <div className="project-home-divider"><span>或者</span></div>
      <button className="button button-secondary project-open-button" type="button" disabled={isBusy || !projectAccessAvailable} onClick={onOpen}>
        <FolderOpen size={16} /> 打开已有项目
      </button>
      {isBusy && <p className="project-home-message" role="status">正在处理项目…</p>}
      {error && <p className="project-home-error" role="alert">{error}</p>}
      {onContinueExample && (
        <button className="button button-secondary project-open-button project-example-button" type="button" onClick={onContinueExample}>
          继续使用浏览器示例
        </button>
      )}
      <p className="project-home-hint">MarkDeck 项目由 project.yaml 和 lesson.md 组成</p>
    </section>
  )

  if (isDialog) {
    return <div className="project-dialog-backdrop">{content}</div>
  }

  return <main className="project-home-page">{content}</main>
}
