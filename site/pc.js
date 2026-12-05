// The PC from jmtorr3.sh, on the right half, three-quarters on, turning a little toward wherever the
// pointer is (and Slumpy's eyes looking at it); left alone, it sways gently. Hover: it grows and colors in.
// Click: the page switches off like a CRT and jmtorr3.sh turns on (slumpy.js, it's a .slumpy link).
// Hover a project in the list and it turns to face you with that project on its screen, and a line
// about it underneath. (<html>'s .has-stage, set in index.html before the page is drawn, lays the page
// out in two halves; if the PC can't be set up after all, it's taken off again.)
// While it loads, the words fade in one after another (style.css); once they're in and it's ready, it
// powers on: rises in, its screen switching on like a CRT, in color for a moment before going grey.
// Shaded like jmtorr3.sh (slumpfolio's PicoMaterial: one light level per face, in 4 bands, with a
// checkerboard between two of them), drawn at half the resolution so its pixels stay chunky; its
// screen is drawn again on top at full resolution, so what's on it stays sharp.
// Not on narrow screens: there three.js is never even downloaded.
const link = document.querySelector('.pc3d')
if (link && document.documentElement.classList.contains('has-stage'))
  start(link).catch(() => document.documentElement.classList.remove('has-stage'))

async function start(link) {
  // all at once (index.html's already fetching them)
  const [THREE, { GLTFLoader }] = await Promise.all([import('three'), import('./vendor/loaders/GLTFLoader.js')])
  const PIXEL = 2 // screen px per rendered px
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches

  const caption = document.querySelector('.caption')
  const bootCaption = caption.innerHTML // "booting_", until it's on
  const idleCaption = 'jmtorr3.sh ↗'
  let on = false
  // two canvases, one over the other: the PC, chunky; and its screen, sharp
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false })
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  renderer.domElement.className = 'chunky'
  const sharp = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  sharp.setPixelRatio(Math.min(2, devicePixelRatio))
  sharp.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50)
  camera.position.set(0, 1.4, 5.6)
  camera.lookAt(0, 0.05, 0)

  const material = (map) => {
    map.magFilter = map.minFilter = THREE.NearestFilter
    map.generateMipmaps = false
    map.colorSpace = THREE.NoColorSpace
    map.needsUpdate = true
    return new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, lightDir: { value: new THREE.Vector3(0, -0.3, -1).normalize() } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 lightDir;
        varying vec2 vUv; varying vec3 vViewPos;
        void main() {
          vec4 tex = texture2D(map, vUv);
          if (tex.a < 0.05) discard;
          vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
          float lf = -dot(n, lightDir);
          lf = min(1.0, max(0.15, 1.0 - (1.0 - lf) * (1.0 - lf)));
          bool checker = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0;
          float shade = 1.0;
          if (lf < 0.4) shade = 0.38;
          else if (lf < 0.56) shade = 0.62;
          else if (lf < 0.75) shade = checker ? 1.0 : 0.62;
          gl_FragColor = vec4(tex.rgb * shade, 1.0);
        }`,
    })
  }

  const gltf = await new GLTFLoader().loadAsync('models/pc.gltf')
  const pc = gltf.scene
  let shared = null
  const body = [] // the PC's own meshes
  pc.traverse((o) => {
    if (!o.isMesh) return
    shared ??= material(o.material.map)
    o.material = shared
    body.push(o)
  })
  // in the sharp pass the PC's only there to hide what's behind it (the bezel over the screen's edges)
  const hidden = new THREE.MeshBasicMaterial({ colorWrite: false })

  // The screen (its front is at z 0.625, 0.94 × 0.75): Slumpy's face, blinking now and then; or,
  // while a project in the list is hovered, that project (an animated one keeps playing)
  const face = document.createElement('canvas')
  const W = 480
  const H = 384
  face.width = W
  face.height = H
  const ctx = face.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const faceTex = new THREE.CanvasTexture(face)
  faceTex.colorSpace = THREE.SRGBColorSpace
  faceTex.anisotropy = 4
  let blink = false
  let preview = null // the hovered project's <img>
  let power = still ? 1 : 0 // the screen switching on, 0 → 1 (a bright line opening up, then fading)
  const eyes = { x: 0, y: 0 } // where he's looking: -1..1 across, -1..1 up
  let asleep = false // jmtorr3.sh is down (slumpy.js found out): half-shut eyes, for a few seconds
  // Only redrawn (and sent to the GPU again) when what's on it changes: the eyes moving a whole pixel,
  // a blink, the power-on fade; but every frame while a project's showing, so animated ones play.
  let drawn = ''
  const drawScreen = () => {
    const showing = preview?.complete && preview.naturalWidth
    const h = asleep ? 60 : blink ? 24 : 120
    const ex = asleep ? 0 : Math.round(eyes.x * 36)
    const ey = asleep ? 30 : Math.round(-eyes.y * 30)
    const state = showing ? '' : `${ex},${ey},${h},${power}`
    if (state && state === drawn) return
    drawn = state
    ctx.fillStyle = '#05070b'
    ctx.fillRect(0, 0, W, H)
    if (showing) {
      // the whole image, as big as fits, on black
      const k = Math.min(W / preview.naturalWidth, H / preview.naturalHeight)
      const w = preview.naturalWidth * k
      const h = preview.naturalHeight * k
      ctx.drawImage(preview, (W - w) / 2, (H - h) / 2, w, h)
    } else {
      // Slumpy's eyes (as on jmtorr3.sh: two tall white bars), looking toward the pointer
      // (asleep: half-height, looking down, as if dozing)
      ctx.fillStyle = '#f4f6fb'
      ctx.fillRect(144 + ex, H / 2 - h / 2 + ey, 48, h)
      ctx.fillRect(288 + ex, H / 2 - h / 2 + ey, 48, h)
    }
    if (power < 1) {
      ctx.fillStyle = `rgba(235, 245, 255, ${1 - power})`
      ctx.fillRect(0, 0, W, H)
    }
    faceTex.needsUpdate = true
  }
  drawScreen()
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.9375, 0.75), new THREE.MeshBasicMaterial({ map: faceTex }))
  screen.position.set(0.5625, 1.125, 0.62)
  screen.rotation.y = Math.PI // facing the front (-z), like the screen
  pc.add(screen)

  // the previews: each loaded once (all of them once the PC's up, so a hover shows straight away);
  // kept in the page, invisibly, so animated ones keep playing
  const images = new Map()
  const imageFor = (src) => {
    if (!images.has(src)) {
      const img = new Image()
      img.src = src
      img.alt = ''
      img.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0'
      document.body.append(img)
      images.set(src, img)
    }
    return images.get(src)
  }
  // The caption isn't a live region (hovering down the list would have a screen reader read every row);
  // this, unseen, is: written only when a project's focused from the keyboard, or jmtorr3.sh is down.
  const live = document.createElement('p')
  live.setAttribute('aria-live', 'polite')
  live.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap'
  caption.after(live)
  const say = (text) => (live.textContent = text)
  const asleepCaption = 'jmtorr3.sh is napping. try later.'
  const restCaption = () => (asleep ? asleepCaption : on ? idleCaption : bootCaption)
  const rows = document.querySelectorAll('[data-preview]')
  for (const row of rows) {
    const show = (e) => {
      preview = imageFor(row.dataset.preview)
      link.classList.add('previewing')
      // its line, under the PC: name, what it is, when
      const b = document.createElement('b')
      b.textContent = row.querySelector('a').textContent
      const rest = [row.querySelector('span')?.textContent, row.querySelector('time')?.textContent].filter(Boolean).join(' · ')
      caption.replaceChildren(b, rest)
      if (e.type === 'focusin' && e.target.matches?.(':focus-visible')) say(rest ? `${b.textContent}: ${rest}` : b.textContent)
    }
    const hide = () => {
      preview = null
      link.classList.remove('previewing')
      caption.innerHTML = restCaption()
    }
    row.addEventListener('pointerenter', show)
    row.addEventListener('pointerleave', hide)
    row.addEventListener('focusin', show)
    row.addEventListener('focusout', hide)
  }
  ;(window.requestIdleCallback ?? setTimeout)(() => rows.forEach((r) => imageFor(r.dataset.preview)))

  // Up / down arrows: through the projects (focusing one shows it, above), when the focus is already in
  // the list or nowhere in particular; anywhere else the arrows do what they always do.
  const projects = [...document.querySelectorAll('li[data-preview] a')]
  const list = projects[0]?.closest('ul')
  addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
    const at = document.activeElement
    const free = !at || at === document.body || at === document.documentElement
    if (!projects.length || !(free || list?.contains(at))) return
    const i = projects.indexOf(at)
    const down = e.key === 'ArrowDown'
    const next = i < 0 ? (down ? 0 : projects.length - 1) : Math.max(0, Math.min(projects.length - 1, i + (down ? 1 : -1)))
    e.preventDefault()
    projects[next].focus()
  })

  // jmtorr3.sh didn't answer (slumpy.js checked, on a click): he dozes off for a few seconds, and says so
  let wake = 0
  link.addEventListener('slumpy:asleep', (e) => {
    e.preventDefault() // tells slumpy.js it's been dealt with
    asleep = true
    if (!preview) caption.textContent = asleepCaption
    say(asleepCaption)
    clearTimeout(wake)
    wake = setTimeout(() => {
      asleep = false
      if (!preview) caption.innerHTML = restCaption()
    }, 4000)
  })

  // it turns about its own middle (the model's front faces -z: turned round to face the camera)
  const box = new THREE.Box3().setFromObject(pc)
  const mid = box.getCenter(new THREE.Vector3())
  pc.position.sub(mid)
  const spin = new THREE.Group()
  spin.add(pc)
  const REST = Math.PI - 0.45 // three-quarters on
  spin.rotation.y = REST
  scene.add(spin)

  const resize = () => {
    const { width, height } = link.getBoundingClientRect()
    renderer.setSize(Math.max(1, Math.round(width / PIXEL)), Math.max(1, Math.round(height / PIXEL)), false)
    sharp.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(link)
  resize()

  // the pointer, anywhere on the page: where it is from the PC's middle (-1..1 across, -1..1 up, a
  // screen's width or height away being 1), and when it last moved
  const pointer = { x: 0, y: 0, movedAt: -Infinity }
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const r = link.getBoundingClientRect()
    pointer.x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2)))
    pointer.y = Math.max(-1, Math.min(1, -(e.clientY - (r.top + r.height / 2)) / (innerHeight / 2)))
    pointer.movedAt = performance.now()
  })
  const TURN = 0.38 // radians it turns toward the pointer, at most (about 20°)
  const TILT = 0.12 // and nods up or down
  const IDLE_MS = 3000 // the pointer still this long: it sways instead
  const SWAY = 0.16 // radians each way
  const FACING = Math.PI - 0.16 // showing a project: its screen to the visitor (a little from the side)

  let last = performance.now()
  let nextBlink = last + 2500
  let follow = 0 // 0 swaying .. 1 following the pointer (eased, so it never jumps between them)
  const frame = (now) => {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
    last = now
    const t = now / 1000
    let yaw = REST
    let pitch = 0
    let look = { x: 0, y: 0 }
    if (preview) {
      // showing a project: face the visitor, eyes front
      yaw = FACING
    } else if (!still) {
      follow += ((now - pointer.movedAt < IDLE_MS ? 1 : 0) - follow) * Math.min(1, dt * 2)
      const swayYaw = REST + Math.sin(t * 0.55) * SWAY
      const swayPitch = Math.sin(t * 0.37) * 0.03
      yaw = swayYaw * (1 - follow) + (REST + pointer.x * TURN) * follow
      pitch = swayPitch * (1 - follow) + -pointer.y * TILT * follow
      // he looks at the pointer, or (left alone) about, a little
      look = { x: pointer.x * follow + Math.sin(t * 0.55) * 0.4 * (1 - follow), y: pointer.y * follow }
    }
    // eased, like a head turning
    const k = Math.min(1, dt * (preview ? 6 : 3.5))
    spin.rotation.y += Math.atan2(Math.sin(yaw - spin.rotation.y), Math.cos(yaw - spin.rotation.y)) * k
    spin.rotation.x += (pitch - spin.rotation.x) * k
    eyes.x += (look.x - eyes.x) * Math.min(1, dt * 8)
    eyes.y += (look.y - eyes.y) * Math.min(1, dt * 8)
    if (now > nextBlink) {
      blink = true
      setTimeout(() => (blink = false), 140)
      nextBlink = now + 2500 + Math.random() * 3000
    }
    // switching on: the screen opens from a line to full height, white fading to the picture
    if (on && power < 1) {
      power = Math.min(1, power + dt / 0.55)
      screen.scale.y = Math.max(0.02, Math.min(1, power * 2.5))
    }
    drawScreen()
    // the PC, chunky, without its screen; then the screen, sharp, behind the PC's bezel
    screen.visible = false
    renderer.render(scene, camera)
    screen.visible = true
    for (const m of body) m.material = hidden
    sharp.render(scene, camera)
    for (const m of body) m.material = shared
    looping = active()
    if (looping) requestAnimationFrame(frame)
  }
  link.append(renderer.domElement, sharp.domElement)
  if (!still) screen.scale.y = 0.02

  // Nothing's drawn while the PC's scrolled out of sight or the tab's hidden; back in view, it carries on
  // from where it was (the time away doesn't count, so nothing jumps)
  let inView = true
  let looping = false
  const active = () => inView && !document.hidden
  const resume = () => {
    if (looping || !active()) return
    looping = true
    last = performance.now()
    requestAnimationFrame(frame)
  }
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting
    resume()
  }).observe(link)
  document.addEventListener('visibilitychange', resume)
  resume()

  // power on, once the words have come in (style.css: about a second): in color for a moment, then grey
  await new Promise((r) => setTimeout(r, still ? 0 : Math.max(0, 1100 - performance.now())))
  on = true
  if (!preview) caption.innerHTML = idleCaption
  link.classList.add('ready', 'booting')
  setTimeout(() => link.classList.remove('booting'), still ? 0 : 1600)
}
