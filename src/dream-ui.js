// 豆屿工作室 · dream shell
// One quiet layer that turns the existing header/main/gallery screens into a
// glassy storybook workspace and keeps the 3D atelier alive as an unframed
// background focus stage while a tool is open.
const $ = id => document.getElementById(id)

const STAGE_META = {
  album: '翻开的图纸书本',
  edit: '拼豆板',
  convert: '云朵熨斗与熨垫',
  board: '星月毛毡背景板',
}
const TOOL_PANES = { music: 'music', timer: 'timer', wallpaper: 'wallpaper', prefs: 'prefs' }

export function setupDreamUI({ navigate } = {}) {
  if (window.__dreamUIInstalled) return
  window.__dreamUIInstalled = true
  const body = document.body
  const root = document.documentElement
  const rail = $('dreamRail')
  const studioPanel = $('studioPanel')
  const canvas = $('hubCanvas')
  let dockedButton = null

  // ---------------------------------------------------------------------
  // Keep the background stage and the workspace inset in sync at every
  // desktop breakpoint. The stage is now an enlarged close-up of the selected
  // model. The camera aims at the object's bounding-box centre, so the stage
  // transform keeps that centre in the middle of the exposed left column.
  // ---------------------------------------------------------------------
  function layoutStage() {
    const w = window.innerWidth
    const h = window.innerHeight
    let sw, left, bottom, top, gap, right
    if (w >= 1300) {
      sw = Math.min(358, Math.max(278, w * 0.225))
      left = Math.max(20, w * 0.021)
      bottom = Math.max(18, h * 0.028)
      top = 102
      gap = 22
      right = Math.max(18, w * 0.018)
    } else if (w >= 1100) {
      sw = Math.max(236, w * 0.208)
      left = 18
      bottom = 18
      top = 98
      gap = 18
      right = 16
    } else {
      sw = 208
      left = 16
      bottom = 16
      top = 94
      gap = 14
      right = 14
    }
    const style = root.style
    const wsLeft = left + sw + gap
    // The selected model is framed by the camera and then enlarged again on
    // the GPU. 3.5x the old mini-stage width keeps the final composited layer
    // slightly below 1:1 (crisp and cheap to raster) while the closer camera
    // supplies the rest of the close-up enlargement.
    const scale = 3.5
    const stageW = wsLeft * scale
    const stageH = wsLeft * h / Math.max(w, 1) * scale
    // The camera target lands at the renderer centre. Map that centre to the
    // middle of the exposed lower-left column instead of letting a larger
    // stage push it under the workspace. Keep the stage bottom covered on
    // very wide, short windows as well.
    const focusX = wsLeft / 2
    const focusY = h * 0.63
    const stageLeft = focusX - stageW / 2
    const stageTop = Math.max(focusY - stageH / 2, h - stageH)
    style.setProperty('--dream-rail-left', `${left.toFixed(1)}px`)
    style.setProperty('--dream-stage-left', `${stageLeft.toFixed(1)}px`)
    style.setProperty('--dream-stage-top', `${stageTop.toFixed(1)}px`)
    style.setProperty('--dream-stage-w', `${stageW.toFixed(1)}px`)
    style.setProperty('--dream-stage-h', `${stageH.toFixed(1)}px`)
    style.setProperty('--dream-stage-scale', (stageW / Math.max(w, 1)).toFixed(6))
    style.setProperty('--dream-stage-bottom', '0px')
    style.setProperty('--dream-ws-left', `${wsLeft.toFixed(1)}px`)
    style.setProperty('--dream-ws-top', `${top}px`)
    style.setProperty('--dream-ws-right', `${right.toFixed(1)}px`)
    style.setProperty('--dream-ws-bottom', `${bottom.toFixed(1)}px`)
  }
  layoutStage()
  window.addEventListener('resize', layoutStage, { passive: true })
  window.addEventListener('orientationchange', layoutStage)

  // ---------------------------------------------------------------------
  // Utility panels opened from the left bubble rail dock next to the button
  // that owns them. The dock position is re-measured on resize and whenever
  // studio.js switches panes, so they never drift across the header/export
  // controls on feature pages.
  // ---------------------------------------------------------------------
  function dockPanel() {
    if (!studioPanel) return
    const pane = studioPanel.dataset.pane || ''
    const onRail = Object.prototype.hasOwnProperty.call(TOOL_PANES, pane)
    let btn = null
    if (onRail && rail) btn = rail.querySelector(`[data-dream-action="${TOOL_PANES[pane]}"]`)
    else if (pane === 'clock' && !body.hasAttribute('data-home')) btn = $('clockButton')
    const canDock = studioPanel.open && window.innerWidth >= 961 && btn && btn.getBoundingClientRect().width > 0
    if (!canDock) {
      studioPanel.classList.remove('dream-dock')
      rail?.classList.remove('dream-panel-open')
      if (dockedButton) {
        dockedButton.classList.remove('dream-open-panel')
        dockedButton = null
      }
      return
    }
    if (dockedButton && dockedButton !== btn) dockedButton.classList.remove('dream-open-panel')
    dockedButton = btn
    btn.classList.add('dream-open-panel')
    if (onRail) rail?.classList.add('dream-panel-open')
    else rail?.classList.remove('dream-panel-open')
    const br = btn.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (pane === 'clock') {
      // The clock lives in the top bar. On feature pages open its panel right
      // under that button so it cannot sit on top of the header controls.
      const hb = document.querySelector('header')?.getBoundingClientRect()
      const top = Math.max(96, Math.round((hb ? hb.bottom : 88) + 12))
      studioPanel.style.setProperty('--dock-left', `${Math.max(10, Math.round(br.left))}px`)
      studioPanel.style.setProperty('--dock-width', `${Math.max(300, Math.min(370, vw - Math.max(10, Math.round(br.left)) - 16))}px`)
      studioPanel.style.setProperty('--dock-max', `${Math.max(160, vh - top - 24)}px`)
      studioPanel.classList.add('dream-dock')
      studioPanel.style.setProperty('--dock-top', `${top}px`)
      return
    }
    const rr = rail.getBoundingClientRect()
    const left = Math.max(10, Math.round((rr.right || br.right) + 12))
    const width = Math.max(300, Math.min(368, vw - left - 16))
    const maxH = Math.max(220, vh - 96 - 24)
    studioPanel.style.setProperty('--dock-left', `${left}px`)
    studioPanel.style.setProperty('--dock-width', `${width}px`)
    studioPanel.style.setProperty('--dock-max', `${maxH}px`)
    studioPanel.classList.add('dream-dock')
    const height = Math.min(maxH, studioPanel.offsetHeight || studioPanel.scrollHeight || 320)
    const top = Math.max(96, Math.min(vh - 24 - height, Math.round(br.top + br.height / 2 - height / 2)))
    studioPanel.style.setProperty('--dock-top', `${top}px`)
  }
  window.addEventListener('resize', dockPanel, { passive: true })
  window.addEventListener('orientationchange', () => { layoutStage(); dockPanel() })
  if (studioPanel) {
    new MutationObserver(dockPanel).observe(studioPanel, { attributes: true, attributeFilter: ['open', 'data-pane'] })
  }
  // A rail tool click keeps an open utility panel alive so our proxy can either
  // toggle its own pane or switch panes; studio.js listens for outside clicks
  // on document, so intercept that decision in the window capture phase.
  window.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('#dreamRail [data-dream-action]')
    if (!b) return
    if (TOOL_PANES[b.dataset.dreamAction] && studioPanel?.open) e.stopPropagation()
  }, true)

  // ---------------------------------------------------------------------
  // Small sparkle burst for navigation actions
  // ---------------------------------------------------------------------
  function sparkleFrom(el) {
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const r = el.getBoundingClientRect()
    if (!r.width) return
    const burst = document.createElement('span')
    burst.className = 'dreamBurst'
    for (let i = 0; i < 5; i++) {
      const s = document.createElement('i')
      s.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 44)}px`)
      s.style.setProperty('--dy', `${Math.round(-10 - Math.random() * 28)}px`)
      s.style.setProperty('--d', `${i * 24}ms`)
      burst.append(s)
    }
    burst.style.left = `${r.left + r.width / 2}px`
    burst.style.top = `${r.top + r.height / 2}px`
    document.body.append(burst)
    setTimeout(() => burst.remove(), 900)
  }

  // ---------------------------------------------------------------------
  // Wire the rail and top "home" tab to the existing commands; functionality
  // stays in app.js / studio.js and these are only charming shortcuts.
  // ---------------------------------------------------------------------
  if (rail) {
    rail.addEventListener('click', e => {
      const b = e.target.closest('[data-dream-action]')
      if (!b) return
      const action = b.dataset.dreamAction
      sparkleFrom(b)
      if (['album', 'edit', 'convert', 'board'].includes(action)) {
        if (typeof navigate === 'function') navigate(action)
        return
      }
      const ids = { home: 'homeBrand', music: 'musicButton', timer: 'timerButton', wallpaper: 'wallButton', prefs: 'prefsButton', night: 'nightDay' }
      const target = $(ids[action] || '')
      if (target) target.click()
      if (TOOL_PANES[action]) dockPanel()
      if (action === 'home') window.scrollTo({ top: 0, behavior: 'smooth' })
    })
  }
  const homeTab = document.querySelector('[data-dream-home]')
  if (homeTab) {
    homeTab.addEventListener('click', () => {
      if (body.hasAttribute('data-home')) return
      sparkleFrom(homeTab)
      $('homeBrand')?.click()
    })
  }
  for (const b of document.querySelectorAll('header nav [data-page]')) {
    b.addEventListener('click', () => sparkleFrom(b), { passive: true })
  }

  // ---------------------------------------------------------------------
  // Reflect the current route in the rail, the focus stage's screen-reader
  // label and the subtle arrival animation. app.js writes the data attrs.
  // ---------------------------------------------------------------------
  let arrival = 0
 function refresh() {
  if (window.__beadlyPrewarm) return
    const page = body.hasAttribute('data-home') ? 'home' : (body.dataset.page || 'edit')
    if (rail) {
      for (const b of rail.querySelectorAll('[data-dream-action]')) {
        const on = b.dataset.dreamAction === page
        b.classList.toggle('active', on)
        if (on) b.setAttribute('aria-current', 'page')
        else b.removeAttribute('aria-current')
      }
    }
    if (homeTab) {
      const on = page === 'home'
      homeTab.classList.toggle('active', on)
      if (on) homeTab.setAttribute('aria-current', 'page')
      else homeTab.removeAttribute('aria-current')
    }
    // app.js only refreshes these while a tool page is active; clear the
    // previous page's pill when the stage returns to the hero.
    for (const b of document.querySelectorAll('header nav [data-page]')) {
      const on = page === b.dataset.page
      b.classList.toggle('active', on)
      if (on) b.setAttribute('aria-current', 'page')
      else b.removeAttribute('aria-current')
    }
    // The 3D canvas is focusable; describe the focused object while it is the
    // background stage, and restore the hero instructions elsewhere.
    if (canvas) {
      if (!canvas.dataset.homeLabel) canvas.dataset.homeLabel = canvas.getAttribute('aria-label') || ''
      const name = STAGE_META[page]
      if (name && !body.hasAttribute('data-home') && window.innerWidth >= 961) {
        canvas.setAttribute('aria-label', `${name}：按住拖动旋转，观察工坊里的小物。`)
      } else {
        const homeLabel = canvas.dataset.homeLabel
        if (homeLabel) canvas.setAttribute('aria-label', homeLabel)
      }
    }
    // Restart the arrival animation on route changes.
    body.classList.remove('dream-arrive')
    cancelAnimationFrame(arrival)
    arrival = requestAnimationFrame(() => requestAnimationFrame(() => body.classList.add('dream-arrive')))
  }

  new MutationObserver(refresh).observe(body, { attributes: true, attributeFilter: ['data-home', 'data-page'] })
  // The rail can disappear during "只看场景"; re-measure when it returns.
  let immersive = body.classList.contains('hub-immersive')
  new MutationObserver(() => {
    const now = body.classList.contains('hub-immersive')
    if (now === immersive) return
    immersive = now
    requestAnimationFrame(() => { layoutStage(); dockPanel() })
  }).observe(body, { attributes: true, attributeFilter: ['class'] })
  refresh()
}
