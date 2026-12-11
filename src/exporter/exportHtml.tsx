import JSZip from 'jszip'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Presentation } from '../core/model'
import { defaultTheme, getThemeCss, type PresentationTheme } from '../project/domain/theme'
import type { ReusableComponent } from '../project/domain/reusableComponent'
import { SlideView } from '../renderer/SlideView'

export interface ExportAssets {
  fonts: Record<string, string>
  katexCss: string
  highlightCss: string
}

const playerCss = `
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;font-family:Inter,"Noto Sans SC",system-ui,sans-serif;background:#111827;color:#f8fafc}
body{min-height:100vh;display:flex;flex-direction:column}
.player-toolbar{height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 20px;background:#0b1220;border-bottom:1px solid #293447}
.player-toolbar button,.player-controls button{border:1px solid #526178;border-radius:8px;background:#1f2937;color:#f8fafc;padding:8px 13px;font:inherit;cursor:pointer}
.player-toolbar button:hover,.player-controls button:hover{background:#334155}
.player-status{color:#cbd5e1;font-size:14px}
.player-main{flex:1;display:grid;place-items:center;padding:24px}
.slide{display:none;width:min(94vw,calc((100vh - 112px)*16/9));aspect-ratio:16/9;overflow:auto;background:var(--slide-background,#fff);color:var(--slide-foreground,#172033);box-shadow:0 24px 80px #0006;padding:0;font-family:var(--slide-body-font,Inter,"Noto Sans SC",system-ui,sans-serif);font-size:clamp(16px,2vw,28px)}
.slide.active{display:flex;flex-direction:column;justify-content:center}
.layout-canvas{position:relative;overflow:hidden;padding:0!important;container-type:size}
.layout-element{box-sizing:border-box;border:1px solid transparent;user-select:none}
.layout-element-html{display:block!important;padding:1.2%!important;overflow:auto!important}
.layout-element-html>:first-child{margin-top:0}.layout-element-html>:last-child{margin-bottom:0}
.layout-element-html .toc-list{padding-left:1.2em;line-height:1.6}.layout-element-html .toc-list button{color:inherit;font-size:inherit}
.layout-two-column .layout-element-html{column-count:2;column-gap:5%}
.layout-focus{text-align:center}
.slide h1,.slide h2,.slide h3{line-height:1.2;font-family:var(--slide-heading-font,var(--slide-body-font))}
.slide pre{max-height:48%;overflow:auto;padding:1em;background:var(--slide-code-background,#f3f4f6);border-radius:10px;font-size:.72em}
.slide code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.slide table{border-collapse:collapse}.slide th,.slide td{padding:.35em .6em;border:1px solid var(--slide-border,#ccd4df)}.slide th,.slide blockquote{background:var(--slide-surface,#f4f7fb)}.slide a{color:var(--slide-accent,#2563c9)}.slide blockquote{margin-left:0;padding:.5em .9em;border-left:4px solid var(--slide-accent,#2563c9);color:var(--slide-muted,#667085)}
.layout-two-column>div{column-count:2;column-gap:5%}
.layout-two-column h1,.layout-two-column h2,.layout-two-column h3,.layout-two-column pre,.layout-two-column table{break-inside:avoid}
.layout-focus{align-items:center;justify-items:center;text-align:center;font-size:clamp(18px,2.2vw,30px)}
.slide.active.layout-focus{display:grid}
.layout-focus>div{width:82%}
.toc-list{line-height:1.8}
.toc-list li{margin-left:calc(var(--depth,1)*18px)}
.toc-list button{border:0;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer}
.player-controls{height:64px;display:flex;align-items:center;justify-content:center;gap:16px}
.player-controls button:disabled{opacity:.45;cursor:default}
.toc-level-1{margin-left:0}.toc-level-2{margin-left:1.4em}.toc-level-3{margin-left:2.8em}.toc-level-4{margin-left:4.2em}
html:fullscreen,html:fullscreen body{width:100%;height:100%;overflow:hidden;margin:0;padding:0}
html:fullscreen .player-toolbar{display:none}
html:fullscreen .player-main{padding:0;min-height:100vh;display:flex;align-items:center;justify-content:center}
html:fullscreen .slide{width:100vw;height:100vh;max-height:100vh;max-width:100vw;box-shadow:none}
html:fullscreen .player-controls{display:none}
@media(max-width:700px){.player-main{padding:10px}.slide{width:96vw;padding:5%;font-size:16px}.player-toolbar{padding:0 10px}}
`

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[character] ?? character
  })
}

function embedKatexFonts(css: string, fonts: Record<string, string>): string {
  const withWoff2 = css.replace(/url\(fonts\/([^)]+\.woff2)\)/g, (_url, filename: string) => {
    const dataUri = fonts[filename]
    if (!dataUri) throw new Error(`Missing KaTeX font asset: ${filename}`)
    return `url("${dataUri}")`
  })
  return withWoff2.replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("(?:woff|truetype)"\)/g, '')
}

export function buildExportHtml(
  presentation: Presentation,
  assets: ExportAssets,
  theme: PresentationTheme = defaultTheme,
  projectAssets: Record<string, string> = {},
  components: ReusableComponent[] = [],
): string {
  const fontFaceCss = `
@font-face {
  font-family: 'Microsoft YaHei';
  src: url('fonts/msyh.ttc') format('truetype-variations');
  font-weight: normal;
}
@font-face {
  font-family: 'Noto Sans SC';
  src: url('fonts/noto-sans-regular.ttf') format('truetype');
  font-weight: 400;
}
@font-face {
  font-family: 'Noto Sans SC';
  src: url('fonts/noto-sans-bold.ttf') format('truetype');
  font-weight: 700;
}
`
  const css = `${fontFaceCss}\n${playerCss}\n${getThemeCss(theme)}\n${embedKatexFonts(assets.katexCss, assets.fonts)}\n${assets.highlightCss}`
  const slides = presentation.slides
    .map((slide) => renderToStaticMarkup(
      <SlideView
        slide={slide}
        presentation={presentation}
        theme={theme}
        assets={projectAssets}
        components={components}
      />,
    ))
    .join('\n')
  const title = escapeHtml(presentation.metadata.title)
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style></head>
<body>
<header class="player-toolbar"><strong>MarkDeck</strong><span id="player-status" class="player-status" aria-live="polite"></span><button id="fullscreen" type="button">全屏播放</button></header>
<main class="player-main">${slides}</main>
<nav class="player-controls" aria-label="幻灯片导航"><button id="previous" type="button">上一页</button><span id="page-count" aria-live="polite"></span><button id="next" type="button">下一页</button></nav>
<script>
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const count = document.getElementById('page-count');
  const previous = document.getElementById('previous');
  const next = document.getElementById('next');
  const status = document.getElementById('player-status');
  let current = 0;
  const show = (index) => {
    current = Math.max(0, Math.min(index, slides.length - 1));
    slides.forEach((slide, i) => slide.classList.toggle('active', i === current));
    count.textContent = (current + 1) + ' / ' + slides.length;
    previous.disabled = current === 0;
    next.disabled = current === slides.length - 1;
  };
  previous.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  document.querySelectorAll('[data-slide]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = slides.findIndex((slide) => slide.dataset.id === button.dataset.slide);
      if (target >= 0) show(target);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input,textarea,select'))) return;
    if (event.key === 'ArrowRight' || event.code === 'Space') { event.preventDefault(); show(current + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); show(current - 1); }
    if (event.key === 'Home') show(0);
    if (event.key === 'End') show(slides.length - 1);
  }, true);
  document.getElementById('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => { status.textContent = '无法退出网页全屏，请按 Esc。'; });
      return;
    }
    if (!document.documentElement.requestFullscreen) {
      status.textContent = '此浏览器不支持网页全屏，可使用浏览器自身的全屏功能。';
      return;
    }
    const fullscreenOptions = {
      navigationUI: 'hide'
    };
    document.documentElement.requestFullscreen(fullscreenOptions).catch((error) => {
      console.warn('Fullscreen with navigationUI:hide failed, retrying...', error);
      document.documentElement.requestFullscreen().catch((err) => {
        status.textContent = '网页全屏未获允许；请使用浏览器全屏功能，或继续普通播放。';
        console.error('Fullscreen request failed:', err);
      });
    });
  });
  document.addEventListener('fullscreenchange', () => {
    document.getElementById('fullscreen').textContent = document.fullscreenElement ? '退出全屏' : '全屏播放';
    if (document.fullscreenElement) {
      status.textContent = '';
      document.body.style.margin = '0';
      document.body.style.padding = '0';
    }
  });
  show(0);
})();
</script>
</body>
</html>`
}

export async function buildPresentationArchive(
  presentation: Presentation,
  assets: ExportAssets,
  theme: PresentationTheme = defaultTheme,
  projectAssets: Record<string, string> = {},
  components: ReusableComponent[] = [],
): Promise<Blob> {
  const zip = new JSZip()
  zip.file('index.html', buildExportHtml(presentation, assets, theme, projectAssets, components))
  
  // 添加字体文件到 fonts 目录
  const fontFiles = ['msyh.ttc', 'noto-sans-regular.ttf', 'noto-sans-bold.ttf']
  for (const fontFile of fontFiles) {
    const response = await fetch(`${import.meta.env.BASE_URL}fonts/${fontFile}`)
    if (response.ok) {
      const blob = await response.blob()
      zip.file(`fonts/${fontFile}`, blob)
    }
  }
  
  return zip.generateAsync({ type: 'blob' })
}

export async function downloadPresentation(
  presentation: Presentation,
  theme: PresentationTheme = defaultTheme,
  projectAssets: Record<string, string> = {},
  components: ReusableComponent[] = [],
): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}generated/export-assets.json`)
  if (!response.ok) {
    throw new Error(`无法加载离线导出资源（${response.status}）。请重新启动开发服务或构建应用。`)
  }
  const assets = (await response.json()) as ExportAssets
  const archive = await buildPresentationArchive(presentation, assets, theme, projectAssets, components)
  const url = URL.createObjectURL(archive)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'markdeck-presentation.zip'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
