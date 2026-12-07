// The PC from jmtorr3.sh, on the right half, three-quarters on, turning a little toward wherever the
// pointer is (and Slumpy's eyes looking at it); left alone, it sways gently. Hover: it grows and colors in.
// Click: the page switches off like a CRT and jmtorr3.sh turns on (slumpy.js, it's a .slumpy link).
// Hover a link on the left and it turns to face you with that link's screen, and a line
// about it underneath. (<html>'s .has-stage, set in index.html before the page is drawn, lays the page
// out in two halves; if the PC can't be set up after all, it's taken off again.)
// While it loads, the words fade in one after another (style.css); once they're in and it's ready, it
// powers on: rises in, its screen switching on like a CRT, in color for a moment before going grey.
// Shaded like jmtorr3.sh (slumpfolio's PicoMaterial: one light level per face, in 4 bands, with a
// checkerboard between two of them), drawn at half the resolution so its pixels stay chunky; its
// screen is drawn again on top at full resolution, so what's on it stays sharp.
// Once every link on the left has been looked at (hovered or focused), "explore my pc" pops up above
// it, built of little blocks shaded like the PC, with an arrow bobbing down at it: there's more inside.
// Not on narrow screens: there three.js is never even downloaded.
const link = document.querySelector('.pc3d')
if (link && document.documentElement.classList.contains('has-stage'))
  start(link).catch(() => document.documentElement.classList.remove('has-stage'))

async function start(link) {
  // all at once (index.html's already fetching them)
  const [THREE, { GLTFLoader }, { mergeGeometries }] = await Promise.all([
    import('three'), import('./vendor/loaders/GLTFLoader.js'), import('./vendor/utils/BufferGeometryUtils.js'),
  ])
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
      uniforms: {
        map: { value: map },
        lightDir: { value: new THREE.Vector3(0, -0.3, -1).normalize() },
        glowPos: { value: new THREE.Vector3() }, // just in front of the screen (world space)
        glowColor: { value: new THREE.Color(0, 0, 0) }, // what the screen's showing, on average
        tone: { value: 1 }, // the whole PC a little darker on a dark page
      },
      vertexShader: `
        varying vec2 vUv; varying vec3 vViewPos; varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = mv.xyz;
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 lightDir; uniform vec3 glowPos; uniform vec3 glowColor; uniform float tone;
        varying vec2 vUv; varying vec3 vViewPos; varying vec3 vWorld;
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
          // the screen's light, falling on what's in front of it (the keyboard, the desk side of the case),
          // in two steps so it stays chunky like the rest of the shading
          vec3 nw = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
          vec3 d = glowPos - vWorld;
          float g = max(0.0, dot(nw, normalize(d))) / (1.0 + 5.0 * dot(d, d));
          g = g > 0.5 ? 0.55 : g > 0.22 ? 0.3 : 0.0;
          gl_FragColor = vec4(tex.rgb * (shade + glowColor * g) * tone, 1.0);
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
  let previewAt = 0 // when it came up (performance.now()), for the channel-change and the slow push-in
  let previewPan = false // a wide one (data-fit="pan"): the screen's full height, gliding across it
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
      // the whole image, as big as fits, on black. Coming up, it changes channel like an old CRT: the
      // picture opens out from a bright line across the middle (a fifth of a second). Then it pushes in,
      // slowly, a few percent, so a still picture isn't quite still. (Reduced motion: just the picture.)
      const t = (performance.now() - previewAt) / 1000
      const open = still ? 1 : 1 - (1 - Math.min(1, t / 0.2)) ** 3
      const pic = frameOf(preview, t * 1000) ?? preview
      const pw = pic.displayWidth ?? pic.naturalWidth
      const ph = pic.displayHeight ?? pic.naturalHeight
      const pan = previewPan && !still && pw / ph > W / H
      // a panned one fills the screen's height and glides from its left edge to its right and back
      // (12 s there and back, easing at each end); never pushed in. The rest: whole, pushing in slowly.
      const zoom = still || pan ? 1 : 1 + 0.045 * (1 - Math.exp(-t / 5))
      const k = (pan ? H / ph : Math.min(W / pw, H / ph)) * zoom
      const iw = pw * k
      const ih = ph * k * Math.max(open, 0.02)
      const x = pan ? -(iw - W) * (1 - Math.cos((t / 12) * 2 * Math.PI)) / 2 : (W - iw) / 2
      ctx.drawImage(pic, x, (H - ih) / 2, iw, ih)
      if (open < 1) {
        ctx.fillStyle = `rgba(235, 245, 255, ${0.7 * (1 - open)})`
        ctx.fillRect(0, H / 2 - Math.max(ih, 6) / 2, W, Math.max(ih, 6))
      }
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
  const avg = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  avg.canvas.width = avg.canvas.height = 1
  let avgAt = 0
  const sampleGlow = (now) => {
    if (now - avgAt < 120) return
    avgAt = now
    avg.drawImage(face, 0, 0, 1, 1)
    const [r, g, b] = avg.getImageData(0, 0, 1, 1).data
    // brightened a little (an average picture is dim)
    shared.uniforms.glowColor.value.setRGB(r / 170, g / 170, b / 170)
  }
  drawScreen()
  // The screen's glass: a CRT. The picture bulges a little (so its corners round off into the dark),
  // with scanlines (as many as stay crisp at the size it's drawn: resize()), a hint of colour fringing,
  // darker corners and a slight phosphor lift, so blacks glow faintly instead of being dead.
  const screenMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: faceTex }, lines: { value: 120 } },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D map; uniform float lines;
      varying vec2 vUv;
      void main() {
        vec2 c = vUv - 0.5;
        vec2 uv = 0.5 + c * (0.97 + 0.16 * dot(c, c));
        vec2 e = min(uv, 1.0 - uv) * vec2(1.25, 1.0); // distance to the nearest edge
        float edge = smoothstep(0.0, 0.012, min(e.x, e.y));
        float f = 0.0018;
        vec3 col = vec3(texture2D(map, uv + vec2(f, 0.0)).r, texture2D(map, uv).g, texture2D(map, uv - vec2(f, 0.0)).b);
        col *= 0.86 + 0.14 * sin(uv.y * lines * 6.28318);
        col *= 1.0 - 0.9 * dot(c, c);
        col = col * 1.06 + vec3(0.012, 0.016, 0.022);
        gl_FragColor = vec4(col * edge, 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.9375, 0.75), screenMat)
  screen.position.set(0.5625, 1.125, 0.62)
  screen.rotation.y = Math.PI // facing the front (-z), like the screen
  pc.add(screen)

  // the previews: each downloaded once, when it's first wanted (the pointer coming to the links loads
  // them all, the one under it first: below); kept in the page, invisibly. The one download feeds both the
  // <img> and, for an animated one, its frame-by-frame player.
  const images = new Map()
  let queue = Promise.resolve() // one download at a time, in the order they were asked for
  const imageFor = (src) => {
    if (!images.has(src)) {
      const img = new Image()
      img.alt = ''
      img.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.01;pointer-events:none;left:0;top:0'
      document.body.append(img)
      images.set(src, img)
      queue = queue.then(() => load(img, src))
    }
    return images.get(src)
  }
  async function load(img, src) {
    try {
      const res = await fetch(src)
      const type = res.headers.get('content-type')?.split(';')[0] || 'image/webp'
      const data = await res.arrayBuffer()
      img.src = URL.createObjectURL(new Blob([data], { type }))
      await animate(img, data, type)
    } catch {
      img.src = src // (fetch refused: let the <img> get it)
    }
  }
  // An animated preview is played here, frame by frame: a browser doesn't move an
  // animated image on that nobody can see, so the invisible <img> would hand the screen a frozen frame.
  // Where ImageDecoder exists (Chrome, Edge, Firefox) its frames are decoded as they're needed, and the
  // one for the time since the hover is drawn (so it starts from the beginning each time); elsewhere
  // the <img> is drawn as it is.
  const anims = new WeakMap()
  async function animate(img, data, type) {
    if (!('ImageDecoder' in window)) return
    try {
      if (!(await ImageDecoder.isTypeSupported(type))) return
      const decoder = new ImageDecoder({ data, type })
      await decoder.tracks.ready
      if (!decoder.tracks.selectedTrack?.animated) return decoder.close()
      // when each frame starts: from the file's frame headers (no need to decode every frame to find out)
      const durations = type === 'image/webp' ? webpDurations(data) : null
      const count = decoder.tracks.selectedTrack.frameCount
      if (!durations || durations.length !== count) return decoder.close() // (unexpected: the <img> it is)
      const starts = []
      let total = 0
      for (const ms of durations) {
        starts.push(total)
        total += ms || 50
      }
      anims.set(img, { decoder, starts, total, index: -1, frame: null, busy: false })
    } catch {
      // not decodable here: the <img> it is
    }
  }
  // An animated WebP's frame durations, in ms: one ANMF chunk per frame, its duration a 24-bit number
  // 12 bytes into it (after the frame's x, y, width and height, 3 bytes each)
  function webpDurations(buf) {
    const v = new DataView(buf)
    const tag = (at) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))
    if (buf.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null
    const out = []
    for (let at = 12; at + 8 <= buf.byteLength;) {
      const size = v.getUint32(at + 4, true)
      if (tag(at) === 'ANMF' && at + 8 + 15 <= buf.byteLength) {
        const d = at + 8 + 12
        out.push(v.getUint8(d) | (v.getUint8(d + 1) << 8) | (v.getUint8(d + 2) << 16))
      }
      at += 8 + size + (size & 1)
    }
    return out
  }
  const frameOf = (img, ms) => {
    const a = anims.get(img)
    if (!a) return null
    const t = ms % a.total
    let i = a.starts.length - 1
    while (i > 0 && a.starts[i] > t) i--
    if (i !== a.index && !a.busy) {
      a.busy = true
      a.decoder.decode({ frameIndex: i }).then(({ image }) => {
        a.frame?.close()
        a.frame = image
        a.index = i
      }).catch(() => {}).finally(() => (a.busy = false))
    }
    return a.frame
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
  const seen = new Set() // the links looked at so far: all of them, and the hint comes up (below)
  // Clicking the PC goes into jmtorr3.sh; while a row's on its screen, straight into that row's window
  // there (its data-pc: jmtorr3.sh/#project/chud, #app/resume...). So the pointer can get from the row
  // over to the PC, the preview stays up a moment after leaving the row, and as long as it's on the PC.
  // (?sh=<url> sends the PC to another copy of jmtorr3.sh, a local dev server, to try it out.)
  const home = new URLSearchParams(location.search).get('sh') ?? link.href
  const homeLabel = link.getAttribute('aria-label')
  let current = null // the row on the PC's screen
  let overPC = false
  let leaving = 0 // the pending hide, after the pointer leaves a row
  const hideNow = () => {
    clearTimeout(leaving)
    if (overPC && current) return
    preview = null
    current = null
    link.classList.remove('previewing')
    link.href = home
    link.setAttribute('aria-label', homeLabel)
    caption.innerHTML = restCaption()
  }
  link.addEventListener('pointerenter', () => {
    overPC = true
    clearTimeout(leaving)
    if (!current?.dataset.pc) return
    const b = document.createElement('b')
    b.textContent = current.querySelector('a').textContent
    caption.replaceChildren(b, 'open it inside jmtorr3.sh ↗')
  })
  link.addEventListener('pointerleave', () => {
    overPC = false
    hideNow()
  })
  for (const row of rows) {
    const show = (e) => {
      seen.add(row)
      if (seen.size === rows.length) reveal()
      clearTimeout(leaving)
      current = row
      link.href = row.dataset.pc ? new URL(`#${row.dataset.pc}`, home).href : home
      link.setAttribute('aria-label', row.dataset.pc ? `${row.querySelector('a').textContent}, inside jmtorr3.sh` : homeLabel)
      const next = imageFor(row.dataset.preview)
      if (next !== preview) previewAt = performance.now()
      preview = next
      previewPan = row.dataset.fit === 'pan'
      link.classList.add('previewing')
      // its line, under the PC: name, what it is, when
      const b = document.createElement('b')
      b.textContent = row.querySelector('a').textContent
      // (a row can give its own line: data-about)
      const rest = row.dataset.about ?? [row.querySelector('span')?.textContent, row.querySelector('time')?.textContent].filter(Boolean).join(' · ')
      caption.replaceChildren(b, rest)
      if (e.type === 'focusin' && e.target.matches?.(':focus-visible')) say(rest ? `${b.textContent}: ${rest}` : b.textContent)
    }
    // (while another row's showing, a row takes over only once the pointer rests on it a moment: on the
    // way from a row over to the PC, the rows it passes don't swap the screen)
    let entering = 0
    row.addEventListener('pointerenter', (e) => {
      if (!current || current === row) return show(e)
      entering = setTimeout(() => show(e), 120)
    })
    row.addEventListener('pointerleave', () => {
      clearTimeout(entering)
      if (current !== row) return
      clearTimeout(leaving)
      leaving = setTimeout(hideNow, 900)
    })
    row.addEventListener('focusin', show)
    row.addEventListener('focusout', hideNow)
  }
  // the pointer coming to a list of links (or the keyboard into one): load every preview, the nearest first
  const warm = (e) => {
    // (a tick later: the row under the pointer asks for its own first, in this same event)
    setTimeout(() => rows.forEach((r) => imageFor(r.dataset.preview)))
  }
  for (const ul of new Set([...rows].map((r) => r.closest('ul')))) {
    ul.addEventListener('pointerenter', warm, { once: true })
    ul.addEventListener('focusin', warm, { once: true })
  }

  // Up / down arrows: through the projects (focusing one shows it, above), when the focus is already in
  // the list or nowhere in particular; anywhere else the arrows do what they always do.
  const projects = [...document.querySelectorAll('li[data-preview] a')]
  const lists = new Set(projects.map((a) => a.closest('ul'))) // work, and elsewhere
  addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
    const at = document.activeElement
    const free = !at || at === document.body || at === document.documentElement
    if (!projects.length || !(free || [...lists].some((l) => l?.contains(at)))) return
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

  // a soft shadow under it (not turning with it: it's on the "desk"), so it isn't floating
  const shadowTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(0,0,0,0.42)')
    grad.addColorStop(0.55, 'rgba(0,0,0,0.2)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    return new THREE.CanvasTexture(c)
  })()
  const size = box.getSize(new THREE.Vector3())
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(size.x, size.z) * 1.35, Math.max(size.x, size.z) * 1.1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = box.min.y - mid.y - 0.005
  shadow.renderOrder = -1
  scene.add(shadow)
  const aim = new THREE.Vector3() // (scratch, for the camera's aim)
  const SCREEN_FRONT = new THREE.Vector3(0.5625, 1.125, 0.62 - 0.25) // (in the model's own space)

  // a dark page: the beige toned down a little, so it doesn't glare
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const setTone = () => (shared.uniforms.tone.value = dark.matches ? 0.82 : 1)
  dark.addEventListener('change', setTone)
  setTone()

  // "explore my pc", in blocks (a 5x7 pixel font, each pixel a little cube, so it's 3D and shaded like
  // the PC), on two lines over the PC, and an arrow under it pointing down at the PC. Built when it's first
  // needed, in the page's text colour; each letter pops in after the one before, then it all floats.
  const GLYPHS = {
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    v: ['0011100', '0011100', '0011100', '1111111', '0111110', '0011100', '0001000'], // the arrow
  }
  const VOX = 0.042 // one pixel of the font, in the scene's units
  let hint = null // { group, pieces: [{ mesh, at }], shownAt }
  const top = box.max.y - mid.y // the PC's top, now it's centred
  const reveal = () => {
    if (hint) return
    const fg = getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#141414'
    const c = new THREE.Color(fg)
    const tex = new THREE.DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255]), 1, 1)
    const mat = material(tex)
    const glyph = (rows) => {
      const cubes = []
      rows.forEach((row, y) => [...row].forEach((on, x) => {
        if (on !== '1') return
        const g = new THREE.BoxGeometry(VOX, VOX, VOX * 3)
        g.translate((x - (row.length - 1) / 2) * VOX, ((rows.length - 1) / 2 - y) * VOX, 0)
        cubes.push(g)
      }))
      return new THREE.Mesh(mergeGeometries(cubes), mat)
    }
    const group = new THREE.Group()
    const pieces = []
    const line = (text, y) => {
      const step = 6 * VOX
      ;[...text].forEach((ch, i) => {
        if (ch === ' ') return
        const mesh = glyph(GLYPHS[ch])
        mesh.position.set((i - (text.length - 1) / 2) * step, y, 0)
        group.add(mesh)
        pieces.push({ mesh, at: pieces.length * 0.06 })
      })
    }
    // (from the bottom: the arrow, then "my pc", then "explore")
    line('EXPLORE', 18 * VOX)
    line('MY PC', 9 * VOX)
    const arrow = glyph(GLYPHS.v)
    group.add(arrow)
    pieces.push({ mesh: arrow, at: pieces.length * 0.06 + 0.15, arrow: true })
    // just above the PC's top (the camera backs off to make room: frame())
    group.position.set(0, top + 0.2 + 3.5 * VOX, 0)
    for (const p of pieces) p.mesh.scale.setScalar(still ? 1 : 0.001)
    scene.add(group)
    hint = { group, pieces, shownAt: performance.now() / 1000, baseY: group.position.y }
    fitHint()
    say('explore my pc')
  }
  // Where the camera goes once the hint's up: looking down at the same angle as before, but far enough
  // back (and aimed high enough) that the words, at their highest (floating up, letters overshooting as they
  // pop) and the PC's whole footprint, whichever way it's turned, all fit with a margin on every side.
  // Found by trying: project the extremes, then move back and re-aim until they span 80% of the view.
  const REST_POS = new THREE.Vector3(0, 1.4, 5.6)
  const REST_LOOK = new THREE.Vector3(0, 0.05, 0)
  const fit = { pos: REST_POS.clone(), look: REST_LOOK.clone() }
  const fitHint = () => {
    if (!hint) return
    const yTop = hint.baseY + 21.5 * VOX + 0.02 + 0.06 // its top row of blocks, floated up, overshot
    const half = 21.5 * VOX // half of "EXPLORE"'s width (7 letters, 6 blocks apart)
    const yBot = box.min.y - mid.y
    const R = Math.hypot(size.x, size.z) / 2 // the PC's footprint, turned any way
    const pts = [new THREE.Vector3(-half, yTop, 0), new THREE.Vector3(half, yTop, 0), new THREE.Vector3(0, yTop, 0)]
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 2 * Math.PI
      pts.push(new THREE.Vector3(Math.cos(a) * R, yBot, Math.sin(a) * R), new THREE.Vector3(Math.cos(a) * R, top, Math.sin(a) * R))
    }
    const cam = camera.clone()
    const dir = REST_POS.clone().sub(REST_LOOK).normalize()
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    let yc = (yTop + yBot) / 2
    let d = REST_POS.distanceTo(REST_LOOK)
    const q = new THREE.Vector3()
    for (let k = 0; k < 60; k++) {
      cam.position.set(0, yc, 0).addScaledVector(dir, d)
      cam.lookAt(0, yc, 0)
      cam.updateMatrixWorld()
      let hi = -Infinity, lo = Infinity, wide = 0
      for (const p of pts) {
        q.copy(p).project(cam)
        hi = Math.max(hi, q.y)
        lo = Math.min(lo, q.y)
        wide = Math.max(wide, Math.abs(q.x) * cam.aspect)
      }
      d *= Math.max((hi - lo) / 2, wide / cam.aspect) / 0.8
      yc += ((hi + lo) / 2) * d * tan * 0.5
    }
    fit.pos.copy(cam.position)
    fit.look.set(0, yc, 0)
  }
  const resize = () => {
    const { width, height } = link.getBoundingClientRect()
    renderer.setSize(Math.max(1, Math.round(width / PIXEL)), Math.max(1, Math.round(height / PIXEL)), false)
    sharp.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    fitHint() // (the view's shape changed: frame the hint again)
    // the screen's about a quarter of the canvas tall: a scanline every 3 device pixels of it
    screenMat.uniforms.lines.value = Math.max(60, Math.min(192, Math.round((height * sharp.getPixelRatio() * 0.26) / 3)))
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
    if (hint && !still) {
      // each letter pops in (overshooting a little), then the words float and the arrow bobs
      const u = t - hint.shownAt
      for (const p of hint.pieces) {
        const k = Math.max(0, Math.min(1, (u - p.at) / 0.35))
        const pop = 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2 // ease-out-back: past 1, then back
        p.mesh.scale.setScalar(Math.max(0.001, pop))
        if (p.arrow) p.mesh.position.y = -Math.abs(Math.sin(u * 3)) * 2 * VOX
      }
      hint.group.position.y = hint.baseY + Math.sin(u * 1.6) * 0.02
    }
    if (hint) {
      // the camera eases back and up a little, so there's room for the hint over the PC; the hint faces it
      const k = still ? 1 : Math.min(1, (t - hint.shownAt) / 0.8)
      const z = 1 - (1 - k) ** 3
      camera.position.lerpVectors(REST_POS, fit.pos, z)
      camera.lookAt(aim.lerpVectors(REST_LOOK, fit.look, z))
      hint.group.lookAt(camera.position)
      if (!still) hint.group.rotateY(Math.sin((t - hint.shownAt) * 0.9) * 0.35) // turning a little: it's 3D
    }
    drawScreen()
    sampleGlow(now)
    pc.updateWorldMatrix(true, false)
    shared.uniforms.glowPos.value.copy(SCREEN_FRONT).applyMatrix4(pc.matrixWorld)
    // the PC, chunky, without its screen; then the screen, sharp, behind the PC's bezel
    screen.visible = false
    renderer.render(scene, camera)
    screen.visible = true
    for (const m of body) m.material = hidden
    if (hint) hint.group.visible = false // (the hint's chunky, like the PC: only in the first pass)
    shadow.visible = false
    sharp.render(scene, camera)
    if (hint) hint.group.visible = true
    shadow.visible = true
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
