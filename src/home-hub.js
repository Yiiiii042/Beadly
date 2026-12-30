// 豆屿工作室 · 3D navigation hub for the home screen.
// Loads the offline GLB scene, renders it over the existing 豆屿工作室 scenery,
// writes the live clock onto the porcelain sign, and turns four storybook
// objects into the main navigation.
import * as THREE from './three.module.min.js'
import { GLTFLoader } from './GLTFLoader.js'
import { OrbitControls } from './OrbitControls.js'
import { mergeGeometries } from './BufferGeometryUtils.js'

const $ = id => document.getElementById(id)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const DEST = { album: 'album', edit: 'edit', convert: 'convert', board: 'board' }
const NAV_IDS = ['album', 'edit', 'convert', 'board']
const STAGE_IDS = ['album', 'edit', 'convert', 'board']
// World-space anchors (glTF is Y-up: X = Blender X, Y = Blender Z, Z = -Blender Y)
const SPOT_ANCHOR = {
  album: new THREE.Vector3(-2.98, 3.56, 1.25),
  edit: new THREE.Vector3(0.10, 3.62, 0.40),
  convert: new THREE.Vector3(3.52, 4.05, 0.55),
  board: new THREE.Vector3(0.42, 4.78, -2.0),
}
// Relative camera push-in for the feature close-ups. The factor is applied to
// the home camera distance so every viewport keeps the same framing ratio.
const STAGE_ZOOM = {
  album: 1.97,
  edit: 1.14,
  convert: 1.81,
  board: 1.34,
}

// These offsets mirror the Blender hero camera position (lens 54.2 mm, 4:3).
const BASE_TARGET = new THREE.Vector3(0.04, 4.03, 0.28)
const BASE_OFFSET = new THREE.Vector3(8.76, 12.98, 21.70)
const BASE_ASPECT = 4 / 3
const BASE_FOV = 27.65

const SIGN = {
  width: 2.36,
  height: 0.59,
  position: new THREE.Vector3(0.0, 7.04, -1.0735),
  canvasW: 1344,
  canvasH: 336,
}

const lerp = (a, b, t) => a + (b - a) * t

function loadSceneBuffer() {
  const node = $('navSceneData')
  if (node && node.textContent.trim().length > 100) {
    const raw = atob(node.textContent.trim())
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('当前浏览器不支持离线场景解压，请使用新版 Edge 或 Chrome。')
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
  }
  // Development mode (python -m http.server --directory src): plain GLB.
  return fetch(new URL('./nav-scene.glb', import.meta.url)).then(res => {
    if (!res.ok) throw new Error('未能读取 nav-scene.glb')
    return res.arrayBuffer()
  })
}

function makeEnvironment(renderer) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#fff9f0')
  g.addColorStop(0.38, '#ffedf7')
  g.addColorStop(0.68, '#e3d3ff')
  g.addColorStop(1, '#9d8aca')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 512, 256)
  const glow = (x, y, r, color) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r)
    rg.addColorStop(0, color)
    rg.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = rg
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  glow(135, 64, 125, 'rgba(255,255,244,.98)')
  glow(368, 86, 118, 'rgba(255,226,244,.9)')
  glow(270, 28, 70, 'rgba(255,255,255,.9)')
  const tex = new THREE.CanvasTexture(c)
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.colorSpace = THREE.SRGBColorSpace
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromEquirectangular(tex).texture
  tex.dispose()
  pmrem.dispose()
  return env
}

function addLights(scene) {
  const hemi = new THREE.HemisphereLight(0xfff7ff, 0x8e79bc, 0.70)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xfff1df, 1.52)
  key.position.set(-8, 16, 11)
  key.target.position.set(0, 3.9, 0)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -10
  key.shadow.camera.right = 10
  key.shadow.camera.top = 10
  key.shadow.camera.bottom = -8
  key.shadow.camera.near = 1
  key.shadow.camera.far = 52
  key.shadow.bias = -0.00045
  key.shadow.normalBias = 0.035
  scene.add(key.target)
  scene.add(key)
  const fill = new THREE.DirectionalLight(0xc4ccff, 0.34)
  fill.position.set(11, 9, 8)
  scene.add(fill)
  const rim = new THREE.DirectionalLight(0xffb7d5, 0.46)
  rim.position.set(0.5, 10, -11)
  scene.add(rim)
  // The mushroom lamp's warm practical glow, reproduced for the real-time scene.
  const lamp = new THREE.PointLight(0xffb36b, 3.0, 6.5, 2)
  lamp.position.set(-3.55, 4.13, -0.58)
  scene.add(lamp)
  return {
    hemi, key, fill, rim, lamp,
    base: { hemi: 0.70, key: 1.52, fill: 0.34, rim: 0.46, lamp: 3.0 },
    colors: {
      hemi: new THREE.Color(0xfff7ff),
      ground: new THREE.Color(0x8e79bc),
      key: new THREE.Color(0xfff1df),
      fill: new THREE.Color(0xc4ccff),
      rim: new THREE.Color(0xffb7d5),
    },
  }
}

function makeFireflyTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,225,1)')
  g.addColorStop(.18, 'rgba(224,255,145,.96)')
  g.addColorStop(.42, 'rgba(164,255,95,.5)')
  g.addColorStop(1, 'rgba(120,255,90,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function addContactShadow(scene) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 320
  const ctx = c.getContext('2d')
  ctx.save()
  ctx.translate(256, 160)
  ctx.scale(1, 160 / 256)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 246)
  g.addColorStop(0, 'rgba(56,28,88,.30)')
  g.addColorStop(0.48, 'rgba(56,28,88,.19)')
  g.addColorStop(0.78, 'rgba(56,28,88,.065)')
  g.addColorStop(1, 'rgba(56,28,88,0)')
  ctx.fillStyle = g
  ctx.fillRect(-256, -256, 512, 512)
  ctx.restore()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(15.8, 10.1), mat)
  blob.name = 'Hub_ContactShadow'
  blob.rotation.x = -Math.PI / 2
  blob.position.set(0.05, -0.04, 0.45)
  blob.renderOrder = -2
  scene.add(blob)
}

function cleanGeometry(mesh) {
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
  g.applyMatrix4(mesh.matrixWorld)
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
  }
  if (!g.attributes.normal) g.computeVertexNormals()
  g.morphAttributes = {}
  g.clearGroups()
  return g
}

export function setupHomeHub({ navigate } = {}) {
  const launch = $('launch')
  const viewport = $('hubViewport')
  const canvas = $('hubCanvas')
  if (!launch || !viewport || !canvas || window.__beadlyHubInstalled) return
  window.__beadlyHubInstalled = true
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  const chips = [...document.querySelectorAll('.hubSpot[data-hub-go]')]
  const fallbackButtons = [...document.querySelectorAll('[data-hub-fallback]')]
  const fallback = $('hubFallback')
  const hubError = $('hubError')
  const resetButton = $('hubReset')
  const clockButton = $('hubClockBtn')
  const guide = $('hubGuide')
  const immersiveButton = $('hubImmersive')
  const immersiveExit = $('hubImmersiveExit')

  const state = {
    ready: false,
    failed: false,
    home: false,
    stage: null,
    active: false,
    viewTween: null,
    hovered: null,
    pointerId: null,
    hotDown: null,
    immersive: false,
    pointers: new Set(),
    touchGesture: false,
    viewTouched: false,
    raf: 0,
    clockKey: '',
    clock: { time: '--:--', date: '' },
    lastHoverCheck: 0,
    scene: null,
    camera: null,
    controls: null,
    renderer: null,
    dpr: 1,
    depthDirty: false,
    renderRequested: false,
    drawnFrames: 0,
    fireflyPaintedAt: 0,
    fireflyInterval: 1000 / 30,
    outlineEnabled: true,
    depthTarget: null,
    depthMaterial: null,
    outlineScene: null,
    outlineCamera: null,
    outlineMaterial: null,
    outlineGroupScene: null,
    outlineGroupMaterial: null,
    outlineGroupGeometry: null,
    outlineGroupCount: 0,
    outlineHiddenMeshes: [],
    transparentMeshes: [],
    lights: null,
    environment: null,
    fireflyGroup: null,
    fireflies: [],
    fireflyActive: false,
    fireflyTexture: null,
    feltDisplay: null,
    pendingFeltCanvas: null,
    boxes: {},
    pickables: [],
    interactiveMaterials: {},
    materialsOriginals: new Map(),
    merged: { rawMeshes: 0, drawCalls: 0, mergedBuckets: 0, triangles: 0 },
  }
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const anchor = new THREE.Vector3()
  let signCanvas, signCtx, signTexture, signPlane, signMaterial
  let resizeObserver

  // ---------------------------------------------------------------------
  // Environment light, outline preference, live felt board and fireflies.
  // ---------------------------------------------------------------------
  function applyEnvironment(profile) {
    const ambient = profile?.ambient
    if (!Array.isArray(ambient) || ambient.length !== 3 || !state.lights || !state.scene) return
    const raw = ambient.map(v => clamp(Number(v) / .9, 0, 1.4))
    const peak = Math.max(...raw, .001)
    const tint = raw.map(v => clamp(v / peak, 0, 1))
    const night = profile.name === 'night'
    const bright = clamp(((raw[0] + raw[1] + raw[2]) / 3) * (night ? .76 : 1), .32, 1.08)
    const color = new THREE.Color().setRGB(tint[0], tint[1], tint[2])
    const L = state.lights
    L.hemi.color.copy(color)
    L.hemi.groundColor.copy(L.colors.ground).multiply(color)
    L.hemi.intensity = L.base.hemi * bright
    L.key.color.copy(L.colors.key).multiply(color)
    L.key.intensity = L.base.key * bright
    L.fill.color.copy(L.colors.fill).multiply(color)
    L.fill.intensity = L.base.fill * bright
    L.rim.color.copy(L.colors.rim).multiply(color)
    L.rim.intensity = L.base.rim * bright
    // Keep the warm practical lamp readable through the night tint.
    L.lamp.intensity = L.base.lamp * (.68 + .32 * bright)
    state.scene.environmentIntensity = .26 * bright
    state.renderer.toneMappingExposure = .86 * (.9 + .1 * bright)
    // The live board is a graphic display rather than a physically shaded
    // mesh (its bead canvas already carries the rendered artwork). Apply the
    // same ambient brightness and colour temperature to its surface so the
    // miniature felt board does not stay at full daylight while the desk
    // around it turns cool and dim.
    if (state.feltDisplay) {
      const displayLight = Math.min(1, bright)
      state.feltDisplay.material.color.setRGB(
        tint[0] * displayLight,
        tint[1] * displayLight,
        tint[2] * displayLight
      )
    }
    state.environment = {
      name: profile.name || 'day',
      brightness: +bright.toFixed(3),
      tint: tint.map(v => +v.toFixed(3)),
      ambient: ambient.slice(),
    }
    setFireflies(state.environment.name === 'night')
    requestRender()
  }

  function createFireflies(scene) {
    let seed = 20260518
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    const texture = makeFireflyTexture()
    const group = new THREE.Group()
    group.name = 'Hub_Fireflies'
    group.visible = false
    const list = []
    for (let i = 0; i < 30; i++) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: i % 4 === 0 ? 0xfff1a8 : 0xe9ff9f,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      })
      const sprite = new THREE.Sprite(material)
      material.rotation = rnd() * Math.PI * 2
      sprite.userData = {
        bx: -4.15 + rnd() * 8.3,
        by: 3.22 + rnd() * 3.25,
        bz: -.25 + rnd() * 3.35,
        ax: .14 + rnd() * .38,
        ay: .1 + rnd() * .3,
        az: .12 + rnd() * .38,
        sx: .28 + rnd() * .55,
        sy: .34 + rnd() * .5,
        sz: .23 + rnd() * .45,
        phase: rnd() * Math.PI * 2,
        blink: .72 + rnd() * 1.15,
        pulse: rnd() * Math.PI * 2,
        size: .16 + rnd() * .15,
        low: .18 + rnd() * .18,
        high: .82 + rnd() * .18,
      }
      group.add(sprite)
      list.push(sprite)
    }
    scene.add(group)
    state.fireflyTexture = texture
    state.fireflyGroup = group
    state.fireflies = list
  }

  function animateFireflies(now) {
    if (!state.fireflyActive || !state.fireflies.length) return
    const t = now / 1000
    for (const sprite of state.fireflies) {
      const d = sprite.userData
      sprite.position.set(
        d.bx + Math.sin(t * d.sx + d.phase) * d.ax + Math.sin(t * .43 + d.phase * 1.7) * d.ax * .32,
        d.by + Math.sin(t * d.sy + d.phase * .8) * d.ay + Math.cos(t * .51 + d.phase) * d.ay * .24,
        d.bz + Math.cos(t * d.sz + d.phase * .65) * d.az
      )
      const wave = .5 + .5 * Math.sin(t * d.blink + d.pulse)
      sprite.material.opacity = d.low + (d.high - d.low) * Math.pow(wave, 1.9)
      sprite.scale.setScalar(d.size * (.84 + .16 * wave))
    }
  }

  function setFireflies(on) {
    state.fireflyActive = !!on
    if (state.fireflyGroup) state.fireflyGroup.visible = state.fireflyActive
    if (state.fireflyActive) {
      const now = performance.now()
      animateFireflies(now)
      state.fireflyPaintedAt = now
      requestRender()
    }
  }

  function createFeltBoardDisplay(scene) {
    const source = state.pendingFeltCanvas || window.__beadlyFeltPreview
    const canvas = source || document.createElement('canvas')
    if (!source) { canvas.width = 640; canvas.height = 400 }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = Math.min(4, state.renderer?.capabilities?.getMaxAnisotropy?.() || 1)
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.18, 1.9875), material)
    mesh.name = 'Hub_LiveFeltBoard'
    mesh.position.set(0, 4.36, -2.0)
    mesh.renderOrder = 2
    mesh.userData.hubGroup = 'board'
    scene.add(mesh)
    state.feltDisplay = { mesh, material, texture, canvas }
    state.pickables.push(mesh)
  }

  function syncFeltPreview(canvas) {
    if (!canvas) return
    state.pendingFeltCanvas = canvas
    const display = state.feltDisplay
    if (!display) return
    if (display.canvas !== canvas) {
      display.canvas = canvas
      display.texture.image = canvas
    }
    display.texture.needsUpdate = true
    requestRender()
  }

  // ---------------------------------------------------------------------
  // Navigation triggers are live immediately, even while the 3D scene loads.
  // ---------------------------------------------------------------------
  function go(dest) {
    if (!dest || typeof navigate !== 'function') return
    navigate(dest)
  }
  for (const el of [...chips, ...fallbackButtons]) {
    el.addEventListener('click', e => {
      e.preventDefault()
      go(el.dataset.hubGo || DEST[el.dataset.hubFallback] || el.dataset.hubFallback)
    })
  }
  for (const chip of chips) {
    const id = chip.dataset.hubGo
    chip.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'touch' && !state.immersive) setHover(id)
    })
    chip.addEventListener('pointerleave', () => {
      if (state.hovered === id) setHover(null)
    })
    chip.addEventListener('focus', () => {
      setHover(id)
    })
    chip.addEventListener('blur', () => {
      if (state.hovered === id) setHover(null)
    })
  }
  if (resetButton) {
    resetButton.addEventListener('click', () => {
      resetView()
      resetButton.blur()
    })
  }
  if (immersiveButton) {
    immersiveButton.addEventListener('click', () => {
      setImmersive(true)
      immersiveButton.blur()
    })
  }
  if (immersiveExit) {
    immersiveExit.addEventListener('click', () => setImmersive(false))
  }
  if (guide) guide.hidden = false

  // ---------------------------------------------------------------------
  // Scene preparation: group, merge and tag interactive objects.
  // ---------------------------------------------------------------------
  function groupOf(mesh) {
    const n = mesh.name || ''
    if (n.startsWith('Sign_')) return 'clock'
    for (let p = mesh; p; p = p.parent) {
      const pn = p.name || ''
      if (pn === 'PatternBook_Root') return 'album'
      if (pn === 'Pegboard_Root') return 'edit'
      if (pn === 'CloudIron_Mat_Root') return 'convert'
    }
    if (n === 'Hutch_Center_Velvet' || n === 'Alcove_Crescent' || n.startsWith('Alcove_Mural_')) return 'board'
    return null
  }

  // Beads inside the glass jars are intentionally excluded from the white
  // outline entirely. The heart dish is different: its tiny beads read better
  // as one grouped silhouette, so keep that pile as a single outer contour.
  function jarBeadOf(mesh) {
    return /^(Jar_.+?)_Beads_/.test(mesh.name || '')
  }

  function outlineClusterOf(mesh) {
    const name = mesh.name || ''
    if (name.startsWith('HeartDish_Beads_')) return 'HeartDish_Beads'
    return null
  }

  function prepareScene(root) {
    root.updateMatrixWorld(true)
    // The left-arch resident bunny is no longer part of the main entrance.
    // Remove its whole node tree before grouping/merging so it leaves no
    // visual, shadow, depth-probe or picking trace. The cloud seat and its
    // charms stay as background dressing.
    const bunnyRoots = []
    root.traverse(o => { if (o.name === 'Mochi_Bunny_Root') bunnyRoots.push(o) })
    for (const node of bunnyRoots) node.removeFromParent()
    const removedBunny = bunnyRoots.length
    const allMeshes = []
    const boxes = {}
    const outlineClusters = new Map()
    root.traverse(o => {
      if (!o.isMesh) return
      const gid = groupOf(o)
      o.userData.hubGroup = gid
      const jarBead = jarBeadOf(o)
      o.userData.jarBead = jarBead
      const cluster = outlineClusterOf(o)
      o.userData.outlineCluster = cluster
      if (cluster) {
        if (!outlineClusters.has(cluster)) outlineClusters.set(cluster, [])
        outlineClusters.get(cluster).push(o)
      }
      allMeshes.push(o)
      if (gid) {
        if (!boxes[gid]) boxes[gid] = new THREE.Box3()
        boxes[gid].expandByObject(o)
      }
    })
    state.boxes = boxes
    state.outlineGroupCount = outlineClusters.size
    state.outlineHiddenMeshes = []
    for (const id of NAV_IDS) state.interactiveMaterials[id] = new Set()
    state.interactiveMaterials.clock = new Set()

    const buckets = new Map()
    const kept = []
    const clockMeshes = []
    for (const mesh of allMeshes) {
      const gid = mesh.userData.hubGroup
      if (gid === 'clock') {
        clockMeshes.push(mesh)
        continue
      }
      const mat = Array.isArray(mesh.material) ? null : mesh.material
      if (!mat || !mesh.geometry?.attributes?.position) {
        kept.push(mesh)
        continue
      }
      const outlineHidden = !!(mesh.userData.jarBead || mesh.userData.outlineCluster)
      const bucketKey = `${outlineHidden ? 'outlinecluster' : (gid || 'static')}|${mat.uuid}`
      if (!buckets.has(bucketKey)) buckets.set(bucketKey, { gid, mat, meshes: [], outlineHidden })
      buckets.get(bucketKey).meshes.push(mesh)
    }

    const consumed = new Set()
    let mergedBuckets = 0
    let drawCalls = 0
    let triangles = 0
    let index = 0
    const discard = []
    for (const bucket of buckets.values()) {
      const gid = bucket.gid
      const interactive = !!gid && gid !== 'static'
      let material = bucket.mat
      if (interactive) {
        material = bucket.mat.clone()
        material.name = bucket.mat.name
        state.interactiveMaterials[gid].add(material)
      }
      let geoms = []
      try {
        geoms = bucket.meshes.map(cleanGeometry)
        const merged = mergeGeometries(geoms, false)
        if (!merged) throw new Error('merge returned null')
        const mesh = new THREE.Mesh(merged, material)
        mesh.name = `Hub_${gid || 'static'}_${index++}`
        mesh.userData.hubGroup = interactive ? gid : null
        mesh.matrixAutoUpdate = false
        mesh.updateMatrix()
        mesh.frustumCulled = true
        mesh.castShadow = !(material.transparent && material.opacity < 0.98)
        mesh.receiveShadow = true
        merged.computeBoundingSphere()
        merged.computeBoundingBox()
        state.scene.add(mesh)
        if (bucket.outlineHidden) {
          mesh.userData.outlineHidden = true
          state.outlineHiddenMeshes.push(mesh)
        }
        drawCalls++
        triangleAdd(mesh)
        mergedBuckets++
        if (interactive) state.pickables.push(mesh)
        for (const m of bucket.meshes) consumed.add(m)
      } catch (err) {
        console.warn('[HomeHub] geometry merge fallback:', err?.message || err)
        for (const m of bucket.meshes) {
          if (interactive) {
            const mat = bucket.mat.clone()
            m.material = mat
            state.interactiveMaterials[gid].add(mat)
            state.pickables.push(m)
          }
          kept.push(m)
          if (bucket.outlineHidden) {
            m.userData.outlineHidden = true
            state.outlineHiddenMeshes.push(m)
          }
        }
      } finally {
        for (const g of geoms) g.dispose()
      }
    }
    function triangleAdd(mesh) {
      const g = mesh.geometry
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3
    }
    for (const m of clockMeshes) {
      // The sign shares gold/steel materials with other props in the GLB.
      // Clone its materials so hovering the clock never lights up the rest of
      // the diorama (drawer handles, pegs, stars on the arches, etc.).
      if (Array.isArray(m.material)) {
        m.material = m.material.map(src => {
          const clone = src.clone()
          state.interactiveMaterials.clock.add(clone)
          return clone
        })
      } else if (m.material) {
        const clone = m.material.clone()
        m.material = clone
        state.interactiveMaterials.clock.add(clone)
      }
      const mat = Array.isArray(m.material) ? null : m.material
      m.castShadow = !(mat && mat.transparent && mat.opacity < 0.98)
      m.receiveShadow = true
      state.pickables.push(m)
      drawCalls++
      triangleAdd(m)
    }
    // Build one depth-only silhouette probe for the grouped heart-dish beads.
    // Every vertex gets the dish's world-space centre as an attribute, so the
    // depth shader can write one constant depth for the whole pile instead of
    // a depth for every bead. Jar beads are hidden without a replacement
    // silhouette, so nothing inside the glass produces a white outline.
    if (outlineClusters.size) {
      const probeGeoms = []
      const center = new THREE.Vector3()
      for (const meshes of outlineClusters.values()) {
        const box = new THREE.Box3()
        for (const mesh of meshes) box.expandByObject(mesh)
        box.getCenter(center)
        for (const mesh of meshes) {
          const g = cleanGeometry(mesh)
          g.deleteAttribute('normal')
          const count = g.attributes.position.count
          const refs = new Float32Array(count * 3)
          for (let i = 0; i < count; i++) {
            refs[i * 3] = center.x
            refs[i * 3 + 1] = center.y
            refs[i * 3 + 2] = center.z
          }
          g.setAttribute('aOutlineRef', new THREE.BufferAttribute(refs, 3))
          probeGeoms.push(g)
        }
      }
      const mergedProbe = mergeGeometries(probeGeoms, false)
      for (const g of probeGeoms) g.dispose()
      if (mergedProbe) {
        mergedProbe.computeBoundingBox()
        mergedProbe.computeBoundingSphere()
        state.outlineGroupGeometry = mergedProbe
      }
    }
    for (const mesh of consumed) {
      if (mesh.parent) mesh.parent.remove(mesh)
    }
    for (const mesh of kept) {
      const mat = Array.isArray(mesh.material) ? null : mesh.material
      if (mesh.userData.hubGroup && !state.pickables.includes(mesh)) state.pickables.push(mesh)
      mesh.castShadow = !(mat && mat.transparent && mat.opacity < 0.98)
      mesh.receiveShadow = true
      drawCalls++
      triangleAdd(mesh)
    }
    // Sanity check for the material isolation above (0 means only clock parts react).
    let clockShared = 0
    const clockSet = state.interactiveMaterials.clock
    state.scene.traverse(o => {
      if (!o.isMesh || o.userData.hubGroup === 'clock') return
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const mat of mats) if (mat && clockSet.has(mat)) clockShared++
    })
    // Untouched decorative meshes inside kept root nodes still render.
    state.merged = { rawMeshes: allMeshes.length, drawCalls, mergedBuckets, triangles: Math.round(triangles), clockShared, removedBunny }
    console.info('[HomeHub] scene ready', state.merged)
  }

  // ---------------------------------------------------------------------
  // Live clock painted on the porcelain sign.
  // ---------------------------------------------------------------------
  function readClock() {
    const w = $('wallTime')?.textContent?.trim() || ''
    const f = $('clockFace')?.textContent?.trim() || ''
    const rawDate = $('homeDate')?.textContent?.trim() || ''
    const time = w && !/^[-:—\s]+$/.test(w) ? w : f && !/^[-:—\s]+$/.test(f) ? f : ''
    if (time) {
      return { time, date: rawDate.replace(/^(上午|下午)\s*·\s*/, '') }
    }
    const now = new Date()
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    return {
      time: `${hh}:${mm}`,
      date: now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).replace('星期', '  星期'),
    }
  }

  function drawStar(ctx, cx, cy, r, inner, color) {
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 4
      const rad = i % 2 === 0 ? r : inner
      const x = cx + Math.cos(a) * rad
      const y = cy + Math.sin(a) * rad
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }

  function refreshSignClock(force = false) {
    if (!signCtx) return false
    const c = readClock()
    const key = `${c.time}|${c.date}`
    if (!force && key === state.clockKey) return false
    state.clockKey = key
    state.clock = c
    const ctx = signCtx
    const W = SIGN.canvasW
    const H = SIGN.canvasH
    ctx.clearRect(0, 0, W, H)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Main clock face: a soft plum letterpress look with a warm pink shadow.
    const text = c.time
    let fontSize = 182
    const fontStack = '"Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'
    do {
      ctx.font = `800 ${fontSize}px ${fontStack}`
      if (ctx.measureText(text).width <= W - 170) break
      fontSize -= 4
    } while (fontSize > 84)
    ctx.save()
    ctx.shadowColor = 'rgba(218, 125, 168, .38)'
    ctx.shadowBlur = 11
    ctx.shadowOffsetY = 5
    ctx.fillStyle = '#4c2c6a'
    ctx.fillText(text, W / 2, H * 0.40)
    ctx.restore()

    // Small date / weekday line with two four-point stars.
    const dateText = c.date
    if (dateText) {
      ctx.font = `600 33px "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`
      ctx.fillStyle = '#8d5a9e'
      if ('letterSpacing' in ctx) ctx.letterSpacing = '4px'
      const tw = ctx.measureText(dateText).width
      ctx.fillText(dateText, W / 2 + 2, H * 0.805)
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
      drawStar(ctx, W / 2 - tw / 2 - 36, H * 0.805, 11, 3.4, '#e79bc4')
      drawStar(ctx, W / 2 + tw / 2 + 36, H * 0.805, 11, 3.4, '#e79bc4')
    }
    ctx.save()
    ctx.globalAlpha = 0.5
    ctx.fillStyle = '#e9a7c8'
    ctx.fillRect(W / 2 - 35, H * 0.665, 70, 3)
    ctx.restore()
    signTexture.needsUpdate = true
    return true
  }

  function createSignPlane() {
    signCanvas = document.createElement('canvas')
    signCanvas.width = SIGN.canvasW
    signCanvas.height = SIGN.canvasH
    signCtx = signCanvas.getContext('2d')
    signTexture = new THREE.CanvasTexture(signCanvas)
    signTexture.colorSpace = THREE.SRGBColorSpace
    signTexture.minFilter = THREE.LinearMipmapLinearFilter
    signTexture.magFilter = THREE.LinearFilter
    signTexture.anisotropy = Math.min(8, state.renderer.capabilities.getMaxAnisotropy())
    signMaterial = new THREE.MeshBasicMaterial({
      map: signTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      side: THREE.FrontSide,
    })
    signPlane = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.width, SIGN.height), signMaterial)
    signPlane.name = 'Hub_SignClock'
    signPlane.position.copy(SIGN.position)
    signPlane.renderOrder = 8
    signPlane.userData.hubGroup = 'clock'
    signPlane.castShadow = false
    signPlane.receiveShadow = false
    state.scene.add(signPlane)
    state.pickables.push(signPlane)
    refreshSignClock(true)
  }

  // ---------------------------------------------------------------------
  // Cel-shading white outline drawn from a depth probe.
  // 1) Render the opaque diorama into a depth-only target.
  // 2) Run a full-screen pass that compares neighbouring linear view depths;
  //    depth discontinuities (silhouettes and overlapping parts) become a
  //    soft white contour, composited directly over the transparent canvas.
  // The colour pass is untouched, so tone mapping and transparency stay exact.
  // ---------------------------------------------------------------------
  function createDepthOutline() {
    const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
    depthTexture.format = THREE.DepthFormat
    depthTexture.minFilter = THREE.NearestFilter
    depthTexture.magFilter = THREE.NearestFilter
    state.depthTarget = new THREE.WebGLRenderTarget(1, 1, {
      depthTexture,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    })
    state.depthTarget.texture.name = 'Hub_DepthProbe'
    state.depthMaterial = new THREE.MeshDepthMaterial()
    state.depthMaterial.depthPacking = THREE.BasicDepthPacking
    state.outlineCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    state.outlineMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tDepth: { value: state.depthTarget.depthTexture },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uNear: { value: state.camera.near },
        uFar: { value: state.camera.far },
        uRadius: { value: 0.95 },
        uThreshold: { value: 0.017 },
        uStrength: { value: 1 },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tDepth;',
        'uniform vec2 uTexel;',
        'uniform float uNear, uFar, uRadius, uThreshold, uStrength;',
        'varying vec2 vUv;',
        'float viewZ(vec2 uv){',
        '  float d = texture2D(tDepth, uv).x * 2.0 - 1.0;',
        '  return (2.0 * uNear * uFar) / (uFar + uNear - d * (uFar - uNear));',
        '}',
        'float depthEdge(float radius){',
        '  vec2 s = uTexel * radius;',
        '  float c = viewZ(vUv);',
        '  float l = viewZ(vUv - vec2(s.x, 0.0));',
        '  float r = viewZ(vUv + vec2(s.x, 0.0));',
        '  float u = viewZ(vUv + vec2(0.0, s.y));',
        '  float d = viewZ(vUv - vec2(0.0, s.y));',
        '  float ul = viewZ(vUv + vec2(-s.x, s.y));',
        '  float ur = viewZ(vUv + vec2(s.x, s.y));',
        '  float dl = viewZ(vUv + vec2(-s.x, -s.y));',
        '  float dr = viewZ(vUv + vec2(s.x, -s.y));',
        '  float lap = abs(l + r - 2.0 * c) + abs(u + d - 2.0 * c)',
        '    + 0.5 * (abs(ul + dr - 2.0 * c) + abs(ur + dl - 2.0 * c));',
        '  return lap / max(c, 0.001);',
        '}',
        'void main(){',
        '  float e1 = depthEdge(uRadius);',
        '  float e2 = depthEdge(uRadius * 2.1);',
        '  float line = smoothstep(uThreshold, uThreshold * 2.5, e1);',
        '  float halo = smoothstep(uThreshold * 0.6, uThreshold * 1.9, e2) * 0.24;',
        '  float alpha = clamp(max(line, halo) * uStrength, 0.0, 1.0);',
        '  if (alpha < 0.004) discard;',
        '  gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);',
        '}',
      ].join('\n'),
    })
    state.outlineScene = new THREE.Scene()
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), state.outlineMaterial)
    quad.frustumCulled = false
    state.outlineScene.add(quad)
    if (state.outlineGroupGeometry) {
      // Flat-depth silhouette for each glass-jar bead pile. The fragment
      // shader still samples the real depth buffer, but every vertex of one
      // jar writes its centre's depth, so only the pile's outer contour has a
      // depth discontinuity. Internal bead gaps disappear from the outline.
      state.outlineGroupMaterial = new THREE.ShaderMaterial({
        depthTest: true,
        depthWrite: true,
        colorWrite: false,
        vertexShader: [
          'attribute vec3 aOutlineRef;',
          'void main() {',
          '  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '  vec4 refView = viewMatrix * vec4(aOutlineRef, 1.0);',
          '  vec4 refClip = projectionMatrix * vec4(0.0, 0.0, refView.z, 1.0);',
          '  float refNdc = refClip.z / max(abs(refClip.w), 0.00001);',
          '  gl_Position = vec4(clip.xy, refNdc * clip.w, clip.w);',
          '}',
        ].join('\n'),
        fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
      })
      state.outlineGroupScene = new THREE.Scene()
      const probe = new THREE.Mesh(state.outlineGroupGeometry, state.outlineGroupMaterial)
      probe.frustumCulled = false
      probe.matrixAutoUpdate = false
      state.outlineGroupScene.add(probe)
    }
  }

  function collectTransparentMeshes() {
    state.transparentMeshes = []
    state.scene.traverse(o => {
      if (!o.isMesh) return
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      if (mats.some(m => m && m.transparent)) state.transparentMeshes.push(o)
    })
  }

  function drawWithDepthOutline() {
    const renderer = state.renderer
    // The colour pass keeps the exact tone mapping / transparency pipeline.
    renderer.render(state.scene, state.camera)
    if (!state.outlineEnabled || !state.depthTarget) return
    const hide = state.transparentMeshes.concat(state.outlineHiddenMeshes)
    for (const mesh of hide) mesh.visible = false
    const firefliesWereVisible = !!state.fireflyGroup?.visible
    if (firefliesWereVisible) state.fireflyGroup.visible = false
    state.scene.overrideMaterial = state.depthMaterial
    renderer.setRenderTarget(state.depthTarget)
    renderer.clear()
    renderer.render(state.scene, state.camera)
    state.scene.overrideMaterial = null
    if (state.outlineGroupScene) {
      // Keep the depth written by the main pass and add the pile silhouettes.
      const prevAutoClear = renderer.autoClear
      renderer.autoClear = false
      renderer.render(state.outlineGroupScene, state.camera)
      renderer.autoClear = prevAutoClear
    }
    renderer.setRenderTarget(null)
    for (const mesh of hide) mesh.visible = true
    if (firefliesWereVisible) state.fireflyGroup.visible = true
    const prevAutoClear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(state.outlineScene, state.outlineCamera)
    renderer.autoClear = prevAutoClear
  }

  // ---------------------------------------------------------------------
  // Lighting, renderer, orbit camera and interactions.
  // ---------------------------------------------------------------------
  function resizeDepthTarget(w, h) {
    if (!state.depthTarget) return
    const dpr = state.dpr
    // The depth probe always matches the colour buffer resolution so fine
    // silhouettes remain crisp.
    const dw = Math.max(1, Math.round(w * dpr))
    const dh = Math.max(1, Math.round(h * dpr))
    if (state.depthTarget.width !== dw || state.depthTarget.height !== dh) state.depthTarget.setSize(dw, dh)
    state.outlineMaterial.uniforms.uTexel.value.set(1 / dw, 1 / dh)
    state.outlineMaterial.uniforms.uRadius.value = 0.95 * dpr
  }

  // Freeze the drawing buffer at full-viewport resolution for the duration of
  // a scene transition. The browser scales the canvas into the shrinking CSS
  // box (GPU transform) while only the camera projection follows the aspect.
  function primeTweenRenderer() {
    if (!state.renderer) return
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    state.dpr = dpr
    state.renderer.setPixelRatio(dpr)
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    state.renderer.setSize(w, h, false)
    // Keep the depth probe and its white contour at the same frozen
    // resolution as the colour buffer for the whole move. Reallocating the
    // depth target once here (instead of every frame) prevents the outline
    // from popping off/on and makes the model look consistent while moving.
    resizeDepthTarget(w, h)
    state.depthDirty = false
  }

  function resize() {
    if (!state.ready) return
    // Crossing the desktop breakpoint switches the focus stage on/off. Let the
    // mode sync drive the new pose instead of resizing a hidden viewport.
    if (state.ready && stageIdForPage() !== state.stage) {
      syncHubMode()
      return
    }
    const w = Math.max(1, viewport.clientWidth)
    const h = Math.max(1, viewport.clientHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    if (state.viewTween) {
      // During a camera/size tween the renderer stays backed at full-viewport
      // resolution. The CSS box is scaled by the browser and the projection
      // aspect below follows the current box, so the picture stays correct
      // without reallocating the WebGL drawing buffer on every frame.
      state.depthDirty = true
    } else {
      state.dpr = dpr
      state.renderer.setPixelRatio(dpr)
      state.renderer.setSize(w, h, false)
      if (state.depthTarget) resizeDepthTarget(w, h)
      state.depthDirty = false
    }
    state.camera.aspect = w / h
    state.camera.updateProjectionMatrix()
    if (!state.viewTween && !state.viewTouched) {
      if (state.stage) applyPose(stagePose(state.stage))
      else if (state.home) applyPose(homePose())
    }
    requestRender()
  }

  function stageIdForPage() {
    // Phones and tablets keep the roomy single-column tool layout; the mini
    // focus stage is a desktop composition only.
    if (window.innerWidth < 961) return null
    if (document.body.hasAttribute('data-home')) return null
    const page = document.body.dataset.page
    return STAGE_IDS.includes(page) ? page : null
  }

  function homePose() {
    const w = Math.max(window.innerWidth, 1), h = Math.max(window.innerHeight, 1)
    const aspect = w / h
    // Fit the diorama on narrow/portrait screens; keep the hero framing on desktop.
    let factor = Math.max(1, BASE_ASPECT / Math.max(aspect, 0.45))
    if (aspect >= 1.5) factor *= 0.94
    else if (aspect < 0.8) factor *= 0.80
    return { target: BASE_TARGET.clone(), position: BASE_TARGET.clone().addScaledVector(BASE_OFFSET, factor) }
  }

  // Keep the home viewing direction, aim at the selected model's real bounding
  // box centre, and push the camera in by its feature-specific zoom. The CSS
  // stage maps that target to the middle of the exposed lower-left column.
  function stagePose(id) {
    const home = homePose()
    const box = state.boxes?.[id]
    const target = box ? box.getCenter(new THREE.Vector3()) : SPOT_ANCHOR[id]?.clone()
    if (!target) return home
    const offset = home.position.clone().sub(home.target)
    // Wider windows shrink the stage's CSS scale relative to the left column;
    // portrait-ish ones move the home camera farther back. Compensate both so
    // the close-up keeps the same share of the exposed column at every aspect.
    const aspect = window.innerWidth / Math.max(window.innerHeight, 1)
    let fit = Math.max(1, BASE_ASPECT / Math.max(aspect, 0.45))
    if (aspect >= 1.5) fit *= 0.94
    else if (aspect < 0.8) fit *= 0.80
    const aspectZoom = clamp(aspect * fit / (1.6 * 0.94), 0.8, 1.35)
    const distance = Math.max(1, offset.length() / ((STAGE_ZOOM[id] || 1) * aspectZoom))
    return { target, position: target.clone().addScaledVector(offset.normalize(), distance) }
  }

  function applyPose(pose) {
    state.camera.position.copy(pose.position)
    state.controls.target.copy(pose.target)
    state.camera.fov = BASE_FOV
    state.camera.lookAt(pose.target)
    state.camera.updateProjectionMatrix()
    state.controls.update()
  }

  function settleControls() {
    const c = state.controls
    if (!c) return
    if (state.stage) {
      c.enabled = true; c.enableZoom = false; c.enablePan = false
      c.autoRotate = false; c.autoRotateSpeed = 0.52; c.rotateSpeed = 0.56
      c.minDistance = 2; c.maxDistance = 60
    } else if (state.home) {
      c.enabled = true; c.enableZoom = true; c.enablePan = true
      c.autoRotate = false; c.rotateSpeed = 0.62
      c.minDistance = 9; c.maxDistance = 78
    } else {
      c.enabled = false; c.autoRotate = false
    }
    c.update()
  }

  function startCameraMove(pose, duration = 0) {
    if (!state.ready) return
    if (reducedMotion.matches) duration = 0
    state.viewTween = null
    state.controls.autoRotate = false
    // Flush any leftover orbit/drag inertia so a returning hero view lands on
    // its exact home pose instead of drifting after the move.
    const damping = state.controls.enableDamping
    state.controls.enableDamping = false
    state.controls.update()
    state.controls.enableDamping = damping
    if (duration <= 0) {
      state.controls.enabled = true
      applyPose(pose)
      settleControls()
      requestRender()
      return
    }
    state.controls.enabled = false
    primeTweenRenderer()
    state.viewTween = {
      start: performance.now(), duration,
      fromPosition: state.camera.position.clone(), fromTarget: state.controls.target.clone(),
      toPosition: pose.position.clone(), toTarget: pose.target.clone(),
    }
    state.depthDirty = true
    requestRender()
  }

  function stepCameraMove(now) {
    const t = state.viewTween
    if (!t) return
    const k = clamp((now - t.start) / t.duration, 0, 1)
    const e = 1 - Math.pow(1 - k, 3)
    state.camera.position.lerpVectors(t.fromPosition, t.toPosition, e)
    state.controls.target.lerpVectors(t.fromTarget, t.toTarget, e)
    state.camera.lookAt(state.controls.target)
    if (k >= 1) {
      state.viewTween = null
      settleControls()
      // Restore the true backing size and depth target now that the CSS box
      // has settled; this is the only reallocation for the whole transition.
      resize()
    }
  }

  function resetView(render = true) {
    if (!state.ready) return
    state.viewTouched = false
    startCameraMove(state.stage ? stagePose(state.stage) : homePose(), render ? 520 : 0)
  }

  function scheduleFrame() {
    if (!state.raf) state.raf = requestAnimationFrame(tick)
  }

  function requestRender() {
    if (!state.active) return
    state.renderRequested = true
    scheduleFrame()
  }

  function tick() {
    state.raf = 0
    if (!state.active || !state.ready) return
    let moving = false
    if (state.viewTween) {
      stepCameraMove(performance.now())
      moving = true
    } else {
      moving = state.controls.update()
    }
    if (state.depthDirty && !state.viewTween) {
      resizeDepthTarget(Math.max(1, viewport.clientWidth), Math.max(1, viewport.clientHeight))
      state.depthDirty = false
    }
    const explicit = state.renderRequested
    state.renderRequested = false
    let fireflyFrame = false
    if (state.fireflyActive) {
      const now = performance.now()
      // Ambient fireflies drift slowly; repainting them at 30 fps avoids
      // doubling the full scene + outline cost on idle frames. Hover, camera
      // drags, settings changes and transitions still request a render at the
      // browser's full frame rate.
      if (now - state.fireflyPaintedAt >= state.fireflyInterval) {
        animateFireflies(now)
        state.fireflyPaintedAt = now
        fireflyFrame = true
      }
    }
    const autoRotate = !!(state.stage && state.controls.autoRotate)
    if (!explicit && !moving && !state.viewTween && !fireflyFrame && !autoRotate) {
      if (state.fireflyActive) scheduleFrame()
      return
    }
    updateLabels()
    drawWithDepthOutline()
    state.drawnFrames++
    if (moving || state.viewTween || state.fireflyActive || autoRotate) scheduleFrame()
  }

  function updateLabels() {
    if (!state.ready || state.stage) return
    const w = viewport.clientWidth
    const h = viewport.clientHeight
    for (const chip of chips) {
      const id = chip.dataset.hubGo
      const a = SPOT_ANCHOR[id]
      if (!a) continue
      anchor.copy(a).project(state.camera)
      const visible = anchor.z > -1 && anchor.z < 1 && anchor.x > -1.14 && anchor.x < 1.14 && anchor.y > -1.14 && anchor.y < 1.14
      chip.classList.toggle('is-off', !visible)
      chip.style.left = `${((anchor.x * 0.5 + 0.5) * w).toFixed(1)}px`
      chip.style.top = `${((-anchor.y * 0.5 + 0.5) * h).toFixed(1)}px`
    }
  }

  function setHover(id) {
    if (state.immersive) id = null
    id = id || null
    if (state.hovered === id) return
    const prev = state.hovered
    state.hovered = id
    highlight(prev, false)
    highlight(id, true)
    for (const chip of chips) chip.classList.toggle('is-hot', chip.dataset.hubGo === id)
    viewport.classList.toggle('has-hot', !!id)
    requestRender()
  }

  function highlight(id, on, strength = 0.035) {
    if (!id) return
    const mats = state.interactiveMaterials[id]
    if (!mats) return
    for (const mat of mats) {
      if (!mat.emissive) continue
      if (!state.materialsOriginals.has(mat)) {
        state.materialsOriginals.set(mat, { color: mat.emissive.clone(), intensity: mat.emissiveIntensity })
      }
      if (on) {
        mat.emissive.setHex(0xffe8d4)
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, strength)
      } else {
        const orig = state.materialsOriginals.get(mat)
        mat.emissive.copy(orig.color)
        mat.emissiveIntensity = orig.intensity
      }
    }
  }

  function setImmersive(on) {
    if (!state.ready || state.failed) return
    on = !!on
    if (state.immersive === on) return
    state.immersive = on
    document.body.classList.toggle('hub-immersive', on)
    if (immersiveButton) immersiveButton.setAttribute('aria-pressed', String(on))
    if (on) {
      setHover(null)
      if (document.activeElement === immersiveButton && immersiveExit) immersiveExit.focus({ preventScroll: true })
    } else {
      requestRender()
    }
  }

  function toggleImmersive() {
    setImmersive(!state.immersive)
  }

  function pickAt(clientX, clientY) {
    if (!state.ready) return null
    const r = canvas.getBoundingClientRect()
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1))
    raycaster.setFromCamera(ndc, state.camera)
    const hits = raycaster.intersectObjects(state.pickables, false)
    return hits.length ? hits[0].object.userData.hubGroup || null : null
  }

  function openClockPanel() {
    const btn = $('hubClockBtn') || $('clockButton')
    if (btn) btn.click()
  }

  function activate(id) {
    if (!id) return
    if (id === 'clock') return openClockPanel()
    const dest = DEST[id]
    if (dest) go(dest)
  }

  function bindCanvasInteractions() {
    let hoverScheduled = false
    let lastMove = null
    canvas.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'touch') scheduleHover(e)
    })
    canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return
      scheduleHover(e)
    })
    canvas.addEventListener('pointerleave', e => {
      if (state.pointers.size) return
      // Moving from the object onto its now-visible label is still the same
      // hover target; every other leave hides the label immediately.
      if (e.relatedTarget?.closest?.('.hubSpot[data-hub-go]')) return
      setHover(null)
    })
    function scheduleHover(e) {
      lastMove = { x: e.clientX, y: e.clientY }
      if (hoverScheduled) return
      hoverScheduled = true
      requestAnimationFrame(() => {
        hoverScheduled = false
        if (state.pointers.size || !lastMove) return
        if (state.immersive) return
        if (state.stage) return
        const id = pickAt(lastMove.x, lastMove.y)
        setHover(id === 'clock' || NAV_IDS.includes(id) ? id : null)
      })
    }

    canvas.addEventListener('pointerdown', e => {
      state.pointers.add(e.pointerId)
      if (state.pointers.size > 1) state.touchGesture = true
      else {
        state.touchGesture = false
        if (e.button === 0) state.hotDown = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
        else state.hotDown = null
      }
      setHover(null)
    })
    const finishPointer = e => {
      const wasOnly = state.pointers.size === 1
      state.pointers.delete(e.pointerId)
      const down = state.hotDown
      if (down && e.pointerId === down.id) state.hotDown = null
      if (!down || e.pointerId !== down.id || !wasOnly || state.touchGesture) return
      const dx = e.clientX - down.x
      const dy = e.clientY - down.y
      if (dx * dx + dy * dy > 64 || performance.now() - down.t > 900) return
      if (state.immersive) return
      if (state.stage) return
      const id = pickAt(e.clientX, e.clientY)
      if (id) activate(id)
    }
    canvas.addEventListener('pointerup', finishPointer)
    canvas.addEventListener('pointercancel', e => {
      state.pointers.delete(e.pointerId)
      state.hotDown = null
    })
    canvas.addEventListener('lostpointercapture', e => state.pointers.delete(e.pointerId))
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    window.addEventListener('blur', () => {
      state.pointers.clear()
      state.hotDown = null
      setHover(null)
    })

    state.controls.addEventListener('start', () => {
      state.viewTouched = true
      if (state.stage) state.controls.autoRotate = false
      viewport.classList.add('is-dragging')
      setHover(null)
    })
    state.controls.addEventListener('end', () => viewport.classList.remove('is-dragging'))
    state.controls.addEventListener('change', () => {
      if (state.ready) requestRender()
    })
  }

  function syncHubMode(initial = false) {
    const home = document.body.hasAttribute('data-home')
    const stage = stageIdForPage()
    const active = home || !!stage
    const prevHome = state.home, prevStage = state.stage, wasActive = state.active
    state.home = home
    state.stage = stage
    state.active = active
    if (state.ready) document.body.classList.toggle('dream-stage', !!stage)
    if (!state.ready) return
    if (!active) {
      if (state.immersive) setImmersive(false)
      state.viewTween = null
      state.renderRequested = false
      state.controls.enabled = false
      state.controls.autoRotate = false
      viewport.classList.remove('is-live', 'is-dragging', 'has-hot')
      setHover(null)
      if (state.raf) cancelAnimationFrame(state.raf)
      state.raf = 0
      return
    }
    viewport.classList.add('is-live')
    if (home) {
      viewport.classList.remove('has-hot', 'is-dragging')
      if (initial || prevStage || !wasActive || !prevHome) {
        state.viewTouched = false
        // Mirror the entry move: the CSS transform and the camera pan both
        // return over the same 760ms window, while the WebGL buffer and depth
        // outline stay stable for the whole move.
        startCameraMove(homePose(), initial ? 0 : 760)
      } else if (!state.viewTween) {
        settleControls()
      }
      refreshSignClock()
      requestRender()
    } else {
      if (initial || prevHome || !wasActive || prevStage !== stage) {
        // Pan with the home zoom/angle so the selected tool sits at the centre
        // of the exposed bottom-left area. No zoom or close-up is applied.
        state.viewTouched = false
        startCameraMove(stagePose(stage), initial ? 0 : 760)
      } else if (!state.viewTween) {
        settleControls()
      }
      if (state.immersive) setImmersive(false)
      state.controls.autoRotate = false
      setHover(null)
      viewport.classList.remove('has-hot', 'is-dragging')
      refreshSignClock()
      requestRender()
    }
  }

  function showFallback(err) {
    state.failed = true
    console.warn('[HomeHub] 3D hub unavailable:', err)
    document.body.classList.remove('hub-pending')
    document.body.classList.add('hub-ready')
    viewport.classList.remove('is-ready')
    viewport.classList.add('is-fallback')
    if (fallback) fallback.hidden = false
    if (hubError) hubError.hidden = false
    if (guide) guide.hidden = true
    for (const chip of chips) chip.hidden = true
    if (resetButton) resetButton.hidden = true
    if (clockButton) clockButton.hidden = true
  }

  async function boot() {
    try {
      state.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch (err) {
      showFallback(err)
      return
    }
    const renderer = state.renderer
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 0.86
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    state.scene = new THREE.Scene()
    state.scene.environment = makeEnvironment(renderer)
    state.scene.environmentIntensity = 0.26
    state.lights = addLights(state.scene)
    addContactShadow(state.scene)
    createFireflies(state.scene)
    state.camera = new THREE.PerspectiveCamera(BASE_FOV, 1.6, 0.1, 180)
    state.camera.position.copy(BASE_TARGET).add(BASE_OFFSET)
    state.controls = new OrbitControls(state.camera, canvas)
    state.controls.target.copy(BASE_TARGET)
    state.controls.enableDamping = true
    state.controls.dampingFactor = 0.075
    state.controls.rotateSpeed = 0.62
    state.controls.zoomSpeed = 0.72
    state.controls.panSpeed = 0.68
    state.controls.screenSpacePanning = true
    state.controls.minDistance = 9
    state.controls.maxDistance = 78
    state.controls.minPolarAngle = 0.18
    state.controls.maxPolarAngle = 1.47
    state.controls.cursor.set(0.04, 3.95, 0.25)
    state.controls.maxTargetRadius = 4.6
    state.controls.enabled = false
    state.controls.update()
    if (typeof window.__beadlyOutline === 'boolean') state.outlineEnabled = window.__beadlyOutline
    window.addEventListener('beadly:outline', e => {
      state.outlineEnabled = e.detail?.enabled !== false
      if (state.ready) {
        state.depthDirty = true
        requestRender()
      }
    })
    window.addEventListener('beadly:environment', e => applyEnvironment(e.detail))
    window.addEventListener('beadly:felt-preview', e => syncFeltPreview(e.detail?.canvas))

    try {
      const buffer = await loadSceneBuffer()
      const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject))
      state.scene.add(gltf.scene)
      prepareScene(gltf.scene)
      createFeltBoardDisplay(state.scene)
      createSignPlane()
      createDepthOutline()
      collectTransparentMeshes()
      // Shadows are static light-wise: render the shadow map once instead of
      // repeating it for the colour and depth passes on every camera frame.
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = true
      bindCanvasInteractions()
      resizeObserver = new ResizeObserver(() => resize())
      resizeObserver.observe(viewport)
      window.addEventListener('resize', resize)
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && state.active) {
          syncHubMode()
          requestRender()
        }
      })
      new MutationObserver(() => { if (!window.__beadlyPrewarm) syncHubMode() }).observe(document.body, { attributes: true, attributeFilter: ['data-home', 'data-page'] })
      state.ready = true
      viewport.classList.add('is-ready')
      if (window.__beadlyEnvironment) applyEnvironment(window.__beadlyEnvironment)
      window.addEventListener('keydown', e => {
        if (!state.ready || state.home === false || state.failed) return
        if (e.defaultPrevented || document.querySelector('dialog[open]')) return
        const t = e.target
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
        if (e.key === 'Escape' && state.immersive) {
          e.preventDefault()
          setImmersive(false)
        } else if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault()
          toggleImmersive()
        }
      })
      document.body.classList.remove('hub-pending')
      document.body.classList.add('hub-ready')
      if (fallback) fallback.hidden = true
      syncHubMode(true)
      resize()
      refreshSignClock(true)
      requestRender()
      if (document.fonts?.ready) document.fonts.ready.then(() => refreshSignClock(true) && requestRender())
      // Keep the clock texture in sync with the rest of 豆屿工作室's interface.
      setInterval(() => {
        if (state.ready && state.active && refreshSignClock()) requestRender()
      }, 250)
    } catch (err) {
      showFallback(err)
    }
  }

  // ---------------------------------------------------------------------
  // Small inspection/automation surface (used by the offline test suite).
  // ---------------------------------------------------------------------
  function projectionAt(vec3) {
    if (!state.ready) return null
    const p = vec3.clone().project(state.camera)
    const r = canvas.getBoundingClientRect()
    return {
      x: r.left + (p.x * 0.5 + 0.5) * r.width,
      y: r.top + (-p.y * 0.5 + 0.5) * r.height,
      ndc: [p.x, p.y, p.z],
      onScreen: p.z > -1 && p.z < 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1,
    }
  }
  window.__beadlyHub = {
    get ready() { return state.ready },
    get failed() { return state.failed },
    get hovered() { return state.hovered },
    get immersive() { return state.immersive },
    get environment() { return state.environment },
    get fireflies() { return { active: state.fireflyActive, count: state.fireflies.length } },
    get feltDisplay() {
      const d = state.feltDisplay
      return d ? {
        visible: d.mesh.visible,
        size: [d.canvas.width, d.canvas.height],
        live: d.canvas === window.__beadlyFeltPreview,
        version: d.texture.version,
        color: '#' + d.material.color.getHexString(),
      } : null
    },
    get outline() {
      const u = state.outlineMaterial?.uniforms
      return u ? {
        enabled: state.outlineEnabled,
        radius: u.uRadius.value,
        threshold: u.uThreshold.value,
        strength: u.uStrength.value,
        clusters: state.outlineGroupCount,
        hiddenMeshes: state.outlineHiddenMeshes.length,
      } : null
    },
    setOutline(opts = {}) {
      if (!state.outlineMaterial) return
      const u = state.outlineMaterial.uniforms
      if (typeof opts.enabled === 'boolean') state.outlineEnabled = opts.enabled
      for (const k of ['radius', 'threshold', 'strength']) {
        if (Number.isFinite(opts[k])) u['u' + k[0].toUpperCase() + k.slice(1)].value = opts[k]
      }
      if (opts.useCssRadius && Number.isFinite(opts.radius)) u.uRadius.value = opts.radius * state.dpr
      requestRender()
    },
    get clock() { return { ...state.clock, domTime: $('wallTime')?.textContent || '' } },
    get stats() { return { ...state.merged, pickables: state.pickables.length } },
    get rendering() {
      return {
        frames: state.drawnFrames,
        dpr: state.dpr,
        canvas: [canvas.width, canvas.height],
        depthProbe: state.depthTarget ? [state.depthTarget.width, state.depthTarget.height] : null,
        fireflyInterval: state.fireflyInterval,
      }
    },
    get mode() { return state.stage ? 'stage' : state.home ? 'home' : 'off' },
    get stage() { return state.stage },
    get active() { return state.active },
    get camera() {
      if (!state.ready) return null
      return {
        position: state.camera.position.toArray(),
        target: state.controls.target.toArray(),
        distance: state.camera.position.distanceTo(state.controls.target),
      }
    },
    spotPoint(id) {
      if (!state.ready) return null
      const box = state.boxes[id]
      if (!box) return null
      return projectionAt(box.getCenter(new THREE.Vector3()))
    },
    boxOf(id) {
      if (!state.ready || !state.boxes[id]) return null
      const box = state.boxes[id]
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      return { min: box.min.toArray(), max: box.max.toArray(), center: center.toArray(), size: size.toArray() }
    },
    projectPoint(point) {
      if (!state.ready || !Array.isArray(point) || point.length !== 3) return null
      return projectionAt(new THREE.Vector3(point[0], point[1], point[2]))
    },
    pickAt(x, y) {
      if (!state.ready) return null
      const started = performance.now()
      const id = pickAt(x, y)
      return { id, ms: performance.now() - started }
    },
    anchorPoint(id) {
      if (!state.ready || !SPOT_ANCHOR[id]) return null
      return projectionAt(SPOT_ANCHOR[id])
    },
    chipRect(id) {
      const chip = chips.find(c => c.dataset.hubGo === id)
      if (!chip) return null
      const r = chip.getBoundingClientRect()
      return { x: r.left, y: r.top, width: r.width, height: r.height }
    },
    resetView() { resetView() },
    refreshClock() { if (refreshSignClock(true)) requestRender() },
  }

  state.active = false
  boot()
}
