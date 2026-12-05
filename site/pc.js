// The PC from jmtorr3.sh, spinning in place on the right half. Hover: it grows and colors in.
// Click: the page switches off like a CRT and jmtorr3.sh turns on (slumpy.js, it's a .slumpy link).
// Hover a project in the list and it turns to face you with that project on its screen, and a line
// about it underneath. Once it's up, <html> gets .has-stage, which lays the page out in two halves.
// Shaded like jmtorr3.sh (slumpfolio's PicoMaterial: one light level per face, in 4 bands, with a
// checkerboard between two of them), drawn at half the resolution so its pixels stay chunky; its
// screen is drawn again on top at full resolution, so what's on it stays sharp.
// Not on narrow screens: there three.js is never even downloaded.
const link = document.querySelector('.pc3d')
if (link && matchMedia('(min-width: 900px)').matches) start(link).catch(() => {})

async function start(link) {
  const THREE = await import('three')
  const { GLTFLoader } = await import('./vendor/loaders/GLTFLoader.js')
  const PIXEL = 2 // screen px per rendered px
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches

  const caption = document.querySelector('.caption')
  const idleCaption = caption.innerHTML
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
  const drawScreen = () => {
    ctx.fillStyle = '#05070b'
    ctx.fillRect(0, 0, W, H)
    if (preview?.complete && preview.naturalWidth) {
      // the whole image, as big as fits, on black
      const k = Math.min(W / preview.naturalWidth, H / preview.naturalHeight)
      const w = preview.naturalWidth * k
      const h = preview.naturalHeight * k
      ctx.drawImage(preview, (W - w) / 2, (H - h) / 2, w, h)
    } else {
      // Slumpy's eyes (as on jmtorr3.sh: two tall white bars)
      ctx.fillStyle = '#f4f6fb'
      const h = blink ? 24 : 120
      ctx.fillRect(144, H / 2 - h / 2, 48, h)
      ctx.fillRect(288, H / 2 - h / 2, 48, h)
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
  const rows = document.querySelectorAll('[data-preview]')
  for (const row of rows) {
    const show = () => {
      preview = imageFor(row.dataset.preview)
      link.classList.add('previewing')
      // its line, under the PC: name, what it is, when
      const b = document.createElement('b')
      b.textContent = row.querySelector('a').textContent
      const rest = [row.querySelector('span')?.textContent, row.querySelector('time')?.textContent].filter(Boolean).join(' · ')
      caption.replaceChildren(b, rest)
    }
    const hide = () => {
      preview = null
      link.classList.remove('previewing')
      caption.innerHTML = idleCaption
    }
    row.addEventListener('pointerenter', show)
    row.addEventListener('pointerleave', hide)
    row.addEventListener('focusin', show)
    row.addEventListener('focusout', hide)
  }
  ;(window.requestIdleCallback ?? setTimeout)(() => rows.forEach((r) => imageFor(r.dataset.preview)))

  // spin about its own middle (the model's front faces -z: turn it to face the camera to start)
  const box = new THREE.Box3().setFromObject(pc)
  const mid = box.getCenter(new THREE.Vector3())
  pc.position.sub(mid)
  const spin = new THREE.Group()
  spin.add(pc)
  spin.rotation.y = Math.PI - 0.5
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

  let last = performance.now()
  let nextBlink = last + 2500
  let speed = 0.5 // radians a second; faster while hovered
  let target = speed
  link.addEventListener('pointerenter', () => (target = 1.4))
  link.addEventListener('pointerleave', () => (target = 0.5))
  const FACING = Math.PI - 0.16 // turned to show its screen (a little from the side)
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (preview) {
      // showing a project: turn to face the visitor, the short way round
      const off = Math.atan2(Math.sin(FACING - spin.rotation.y), Math.cos(FACING - spin.rotation.y))
      spin.rotation.y += off * Math.min(1, dt * 6)
      speed = 0
    } else {
      speed += (target - speed) * Math.min(1, dt * 4)
      if (!still) spin.rotation.y += speed * dt
    }
    if (now > nextBlink) {
      blink = true
      setTimeout(() => (blink = false), 140)
      nextBlink = now + 2500 + Math.random() * 3000
    }
    drawScreen()
    // the PC, chunky, without its screen; then the screen, sharp, behind the PC's bezel
    screen.visible = false
    renderer.render(scene, camera)
    screen.visible = true
    for (const m of body) m.material = hidden
    sharp.render(scene, camera)
    for (const m of body) m.material = shared
    requestAnimationFrame(frame)
  }
  link.append(renderer.domElement, sharp.domElement)
  requestAnimationFrame(frame)
  document.documentElement.classList.add('has-stage')
}
