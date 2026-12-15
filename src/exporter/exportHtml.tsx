import JSZip from 'jszip'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Presentation } from '../core/model'
import { defaultTheme, getThemeCss, type PresentationTheme } from '../project/domain/theme'
import type { ReusableComponent } from '../project/domain/reusableComponent'
import {
  createEmptyMotionDocument,
  motionDocumentSchema,
  type MotionDocument,
} from '../project/domain/motion'
import { buildMotionPlaybackGroups } from '../project/domain/motionTimeline'
import {
  createEmptyShapeGraphicDocument,
  type ShapeGraphicDocument,
} from '../project/domain/shapeGraphic'
import { SlideView } from '../renderer/SlideView'
import { getWaapiKeyframes } from '../renderer/motion/waapiMotionEngine'
import { validateMotionTargets } from '../renderer/motion/slideMotionPlayback'
import slideContentCss from '../renderer/slideContent.css?raw'

export interface ExportAssets {
  fonts: Record<string, string>
  katexCss: string
  highlightCss: string
}

const playerCss = `
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;font-family:Inter,"Noto Sans SC",system-ui,sans-serif;background:#111827;color:#f8fafc}
body{min-height:100vh;display:flex;flex-direction:column}
.player-toolbar{height:56px;flex:0 0 56px;display:flex;align-items:center;justify-content:space-between;padding:0 20px;background:#0b1220;border-bottom:1px solid #293447}
.player-toolbar button,.player-controls button{border:1px solid #526178;border-radius:8px;background:#1f2937;color:#f8fafc;padding:8px 13px;font:inherit;cursor:pointer}
.player-toolbar button:hover,.player-controls button:hover{background:#334155}
.player-status{color:#cbd5e1;font-size:14px}
.player-main{position:relative;flex:1;display:grid;place-items:center;padding:24px;overflow:hidden}
.slide{display:none;width:min(94vw,calc((100vh - 112px)*16/9));aspect-ratio:16/9;overflow:auto;background:var(--slide-background,#fff);color:var(--slide-foreground,#172033);box-shadow:0 24px 80px #0006;padding:0;font-size:clamp(16px,2vw,28px)}
.slide.active{display:flex;flex-direction:column;justify-content:center}
.player-main>.slide:not(.active){display:none}
.player-main>.slide.page-transition-enter,.player-main>.slide.page-transition-exit{position:absolute!important;inset:0;margin:auto}
.player-main>.slide.page-transition-exit{display:flex;flex-direction:column;justify-content:center;z-index:1}
.player-controls{position:fixed;z-index:20;bottom:12px;left:50%;display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:260px;padding:6px 9px;transform:translateX(-50%);border:1px solid #53627a;border-radius:8px;color:#f8fafc;background:rgb(23 35 56 / 94%);box-shadow:0 4px 18px rgb(0 0 0 / 28%);font-size:12px}
.player-controls span{min-width:110px;color:#cbd5e1;text-align:center;font-size:12px}
.player-controls button:disabled{opacity:.45;cursor:default}
html:fullscreen,html:fullscreen body{width:100%;height:100%;overflow:hidden;margin:0;padding:0}
html:fullscreen .player-toolbar{display:none}
html:fullscreen .player-main{padding:0;min-height:100vh;display:flex;align-items:center;justify-content:center}
html:fullscreen .slide{width:100vw;height:100vh;max-height:100vh;max-width:100vw;box-shadow:none}
html:fullscreen body>.player-controls{position:fixed;z-index:1000;right:auto;bottom:16px;left:50%;display:flex;visibility:visible;opacity:1;transform:translateX(-50%)}
@media(max-width:700px){.player-main{padding:10px}.slide{width:96vw;padding:5%;font-size:16px}.player-toolbar{gap:8px;padding:0 10px}.player-controls{gap:4px;min-width:240px}.player-controls button{padding:6px 8px}.player-controls span{min-width:72px;font-size:12px}}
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

function colorWithOpacity(color: string, opacity: number): string {
  const match = color.match(/^#([0-9a-f]{6})$/i)
  if (!match?.[1]) throw new Error(`无效的动效背景颜色：${color}`)
  const value = Number.parseInt(match[1], 16)
  const red = value >> 16
  const green = (value >> 8) & 255
  const blue = value & 255
  return `rgba(${red}, ${green}, ${blue}, ${opacity / 100})`
}

function serializeInlineScriptData(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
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
  shapeGraphics: ShapeGraphicDocument = createEmptyShapeGraphicDocument(),
  motionDocument: MotionDocument = createEmptyMotionDocument(),
): string {
  const validatedMotionDocument = motionDocumentSchema.parse(motionDocument)
  const motionBySlide = Object.fromEntries(presentation.slides.map((slide) => {
    const motion = validatedMotionDocument.slides[slide.id] ?? { steps: [], decorations: {} }
    validateMotionTargets(slide, motion.steps, motion.decorations)
    return [slide.id, {
      steps: motion.steps.map((step) => ({
        ...step,
        keyframes: getWaapiKeyframes(step),
      })),
      groups: buildMotionPlaybackGroups(motion.steps),
      decorations: Object.fromEntries(Object.entries(motion.decorations).map(([blockId, decoration]) => [
        blockId,
        {
          ...decoration,
          backgroundColor: colorWithOpacity(
            decoration.customColor ?? theme.colors[decoration.colorToken],
            decoration.opacity,
          ),
        },
      ])),
    }]
  }))
  const serializedContentBlockPositions = serializeInlineScriptData(
    validatedMotionDocument.contentPositions,
  )
  const serializedPageTransition = serializeInlineScriptData(
    theme.pageTransition ?? defaultTheme.pageTransition,
  )
  const serializedMotionBySlide = serializeInlineScriptData(motionBySlide)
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
  const css = `${fontFaceCss}\n${playerCss}\n${slideContentCss}\n${getThemeCss(theme)}\n${embedKatexFonts(assets.katexCss, assets.fonts)}\n${assets.highlightCss}`
  const slides = presentation.slides
    .map((slide) => renderToStaticMarkup(
      <SlideView
        slide={slide}
        presentation={presentation}
        theme={theme}
        assets={projectAssets}
        components={components}
        shapeGraphicInstances={shapeGraphics.slides[slide.id]?.instances}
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
  const contentBlockPositions = ${serializedContentBlockPositions};
  const pageTransition = ${serializedPageTransition};
  const motionBySlide = ${serializedMotionBySlide};
  slides.forEach((slide) => {
    const positions = contentBlockPositions[slide.dataset.id];
    if (!positions) return;
    const blocks = new Map([...slide.querySelectorAll('[data-markdeck-id]')].map((block) => [block.dataset.markdeckId, block]));
    Object.entries(positions).forEach(([blockId, position]) => {
      const block = blocks.get(blockId);
      if (!block) return;
      block.classList.add('has-content-position');
      block.style.setProperty('--markdeck-content-offset-x', position.offsetX + '%');
      block.style.setProperty('--markdeck-content-offset-y', position.offsetY + '%');
      if (block.tagName === 'PRE' && position.heightPercent !== undefined) {
        block.classList.add('has-code-block-height');
        block.style.setProperty('--markdeck-code-height', position.heightPercent + 'cqh');
      }
    });
  });
  const prepareSlidePlayback = (slide) => {
    const config = motionBySlide[slide.dataset.id] || { steps: [], groups: [], decorations: {} };
    const elements = new Map([...slide.querySelectorAll('[data-markdeck-id]')].map((element) => [element.dataset.markdeckId, element]));
    Object.entries(config.decorations).forEach(([blockId, decoration]) => {
      const element = elements.get(blockId);
      if (!element) return;
      element.classList.add('has-motion-background');
      element.style.setProperty('--markdeck-motion-background', decoration.backgroundColor);
      element.style.setProperty('--markdeck-motion-offset-x', decoration.offsetX + '%');
      element.style.setProperty('--markdeck-motion-offset-y', decoration.offsetY + '%');
      element.style.setProperty('--markdeck-motion-width', decoration.widthPercent + '%');
      element.style.setProperty('--markdeck-motion-height', decoration.minHeightPercent + '%');
      element.style.setProperty('--markdeck-motion-padding', decoration.paddingEm + 'em');
    });

    const firstTargetStep = new Map();
    config.steps.forEach((step, index) => {
      step.targets.forEach((target) => {
        if (!firstTargetStep.has(target.id)) firstTargetStep.set(target.id, index);
      });
    });
    const activeAnimations = new Set();
    const createAnimation = (step, element) => {
      const animation = element.animate(step.keyframes, {
        duration: step.durationMs,
        delay: step.delayMs,
        easing: step.easing,
        fill: 'both',
      });
      animation.pause();
      animation.currentTime = 0;
      activeAnimations.add(animation);
      return animation;
    };
    const entryAnimations = new Map();
    config.steps.forEach((step, index) => {
      if (step.effect === 'emphasis') return;
      const handles = new Map();
      step.targets.forEach((target) => {
        if (firstTargetStep.get(target.id) !== index) return;
        const element = elements.get(target.id);
        if (!element) throw new Error('无法在导出页面中找到动效目标：' + target.id);
        handles.set(target.id, createAnimation(step, element));
      });
      if (handles.size > 0) entryAnimations.set(index, handles);
    });
    return {
      steps: config.steps,
      groups: config.groups,
      elements,
      entryAnimations,
      activeAnimations,
      createAnimation,
      cancel() {
        activeAnimations.forEach((animation) => animation.cancel());
        activeAnimations.clear();
      },
    };
  };
  const runStep = async (playback, index) => {
    const step = playback.steps[index];
    if (!step) throw new Error('动效步骤 ' + (index + 1) + ' 不存在。');
    const entryHandles = playback.entryAnimations.get(index);
    const transientAnimations = [];
    const animations = [];
    step.targets.forEach((target) => {
      let animation = entryHandles && entryHandles.get(target.id);
      if (!animation) {
        const element = playback.elements.get(target.id);
        if (!element) throw new Error('无法在导出页面中找到动效目标：' + target.id);
        animation = playback.createAnimation(step, element);
        transientAnimations.push(animation);
      }
      animation.currentTime = 0;
      animation.playbackRate = 1;
      animation.play();
      animations.push(animation);
    });
    try {
      await Promise.all(animations.map((animation) => animation.finished));
    } finally {
      transientAnimations.forEach((animation) => {
        animation.cancel();
        playback.activeAnimations.delete(animation);
      });
    }
  };
  const getNextGroup = (playback, completedStepIndex) => playback.groups.find((group) => (
    group.stepIndexes[group.stepIndexes.length - 1] > completedStepIndex
  ));
  const runGroup = async (playback, group) => {
    await Promise.all(group.stepIndexes.map((index) => runStep(playback, index)));
  };
  const count = document.getElementById('page-count');
  const previous = document.getElementById('previous');
  const next = document.getElementById('next');
  const status = document.getElementById('player-status');
  let current = 0;
  let stepIndex = -1;
  let transitioning = false;
  let currentPlayback = null;
  const updateCount = () => {
    const stepCount = currentPlayback ? currentPlayback.steps.length : 0;
    const stepStatus = stepCount > 0 ? ' · 动效 ' + Math.max(0, stepIndex + 1) + ' / ' + stepCount : '';
    count.textContent = '第 ' + (current + 1) + ' / ' + slides.length + ' 页' + stepStatus;
    previous.disabled = transitioning || current === 0;
    next.disabled = transitioning || (
      current === slides.length - 1
      && stepIndex >= stepCount - 1
    );
  };
  const playAutomaticGroups = async (playback, completedStepIndex) => {
    let group = getNextGroup(playback, completedStepIndex);
    while (group && group.trigger === 'auto') {
      await runGroup(playback, group);
      stepIndex = group.stepIndexes[group.stepIndexes.length - 1];
      updateCount();
      group = getNextGroup(playback, stepIndex);
    }
  };
  const show = async (index) => {
    currentPlayback && currentPlayback.cancel();
    const previousIndex = current;
    const nextIndex = Math.max(0, Math.min(index, slides.length - 1));
    const canAnimate = nextIndex !== previousIndex
      && pageTransition.effect !== 'none'
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (canAnimate) {
      transitioning = true;
      updateCount();
      const direction = nextIndex > previousIndex ? 'forward' : 'backward';
      const outgoing = slides[previousIndex];
      const incoming = slides[nextIndex];
      outgoing.dataset.pageEffect = pageTransition.effect;
      outgoing.dataset.pageDirection = direction;
      outgoing.style.setProperty('--page-transition-duration', pageTransition.durationMs + 'ms');
      outgoing.classList.add('page-transition-exit');
      current = nextIndex;
      slides.forEach((slide, i) => slide.classList.toggle('active', i === current));
      incoming.dataset.pageEffect = pageTransition.effect;
      incoming.dataset.pageDirection = direction;
      incoming.style.setProperty('--page-transition-duration', pageTransition.durationMs + 'ms');
      incoming.classList.add('page-transition-enter');
      await new Promise((resolve) => window.setTimeout(resolve, pageTransition.durationMs));
      outgoing.classList.remove('page-transition-exit');
      incoming.classList.remove('page-transition-enter');
      delete outgoing.dataset.pageEffect;
      delete outgoing.dataset.pageDirection;
      delete incoming.dataset.pageEffect;
      delete incoming.dataset.pageDirection;
      outgoing.style.removeProperty('--page-transition-duration');
      incoming.style.removeProperty('--page-transition-duration');
      transitioning = false;
    } else {
      current = nextIndex;
      slides.forEach((slide, i) => slide.classList.toggle('active', i === current));
    }
    stepIndex = -1;
    try {
      currentPlayback = prepareSlidePlayback(slides[current]);
      status.textContent = '';
    } catch (error) {
      currentPlayback = null;
      status.textContent = error instanceof Error ? error.message : '无法准备当前页动效。';
    }
    updateCount();
    if (!currentPlayback || currentPlayback.groups.length === 0) return;
    transitioning = true;
    updateCount();
    try {
      await playAutomaticGroups(currentPlayback, -1);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '动效播放失败。';
    } finally {
      transitioning = false;
      updateCount();
    }
  };
  const advance = async () => {
    if (transitioning) return;
    const nextGroup = currentPlayback && getNextGroup(currentPlayback, stepIndex);
    if (currentPlayback && nextGroup) {
      transitioning = true;
      updateCount();
      try {
        await runGroup(currentPlayback, nextGroup);
        stepIndex = nextGroup.stepIndexes[nextGroup.stepIndexes.length - 1];
        await playAutomaticGroups(currentPlayback, stepIndex);
        status.textContent = '';
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : '动效播放失败。';
      } finally {
        transitioning = false;
        updateCount();
      }
    } else if (current < slides.length - 1) {
      await show(current + 1);
    }
  };
  const goPrevious = async () => {
    if (transitioning || current <= 0) return;
    await show(current - 1);
  };
  previous.addEventListener('click', () => { void goPrevious(); });
  next.addEventListener('click', () => { void advance(); });
  document.querySelectorAll('[data-slide]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = slides.findIndex((slide) => slide.dataset.id === button.dataset.slide);
      if (target >= 0 && !transitioning) void show(target);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input,textarea,select'))) return;
    if (event.key === 'ArrowRight' || event.code === 'Space') { event.preventDefault(); void advance(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); void goPrevious(); }
    if (event.key === 'Home' && !transitioning) void show(0);
    if (event.key === 'End' && !transitioning) void show(slides.length - 1);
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
  void show(0);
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
  shapeGraphics: ShapeGraphicDocument = createEmptyShapeGraphicDocument(),
  motionDocument: MotionDocument = createEmptyMotionDocument(),
): Promise<Blob> {
  const zip = new JSZip()
  zip.file('index.html', buildExportHtml(
    presentation,
    assets,
    theme,
    projectAssets,
    components,
    shapeGraphics,
    motionDocument,
  ))
  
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
  shapeGraphics: ShapeGraphicDocument = createEmptyShapeGraphicDocument(),
  motionDocument: MotionDocument = createEmptyMotionDocument(),
): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}generated/export-assets.json`)
  if (!response.ok) {
    throw new Error(`无法加载离线导出资源（${response.status}）。请重新启动开发服务或构建应用。`)
  }
  const assets = (await response.json()) as ExportAssets
  const archive = await buildPresentationArchive(
    presentation,
    assets,
    theme,
    projectAssets,
    components,
    shapeGraphics,
    motionDocument,
  )
  const url = URL.createObjectURL(archive)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'markdeck-presentation.zip'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
