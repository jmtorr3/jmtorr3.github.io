// Any .slumpy link to jmtorr3.sh (the spinning PC on the right, pc.js):
// clicking it switches this page off like an old CRT TV (it squashes to a bright line, then a dot) and then
// goes to jmtorr3.sh, which starts by turning on in its 3D room. Without JavaScript he's a plain link.
(() => {
  document.documentElement.classList.add('js')

  // The CRT switch-off sound, synthesized (no audio file): the same one jmtorr3.sh uses (slumpfolio's
  // playCrtOff), timed to the animation below: a switch click and a falling zap as the picture squeezes
  // down (0-0.29s), a dropping tone as the line pulls in (to 0.51s), a last crackle as the dot goes.
  function crtOffSound() {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const c = new Ctx() // created on the click, so the browser lets it play
    const t = c.currentTime + 0.01
    const env = (at, peak, attack, decay) => {
      const g = c.createGain()
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(peak, at + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
      g.connect(c.destination)
      return g
    }
    const tone = (at, dur, type, from, to, out) => {
      const o = c.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(from, at)
      o.frequency.exponentialRampToValueAtTime(to, at + dur)
      o.connect(out)
      o.start(at)
      o.stop(at + dur)
    }
    const noise = (at, dur, type, freq, out) => {
      const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate)
      const d = buf.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
      const src = c.createBufferSource()
      src.buffer = buf
      const f = c.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      src.connect(f).connect(out)
      src.start(at)
      src.stop(at + dur)
    }
    noise(t, 0.05, 'highpass', 2200, env(t, 0.2, 0.001, 0.045))
    tone(t, 0.28, 'square', 1500, 300, env(t, 0.06, 0.005, 0.27))
    tone(t + 0.29, 0.22, 'sine', 900, 60, env(t + 0.29, 0.2, 0.005, 0.21))
    noise(t + 0.5, 0.12, 'bandpass', 5000, env(t + 0.5, 0.05, 0.01, 0.1))
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  // Is jmtorr3.sh up? It's self-hosted behind a Cloudflare tunnel, and when it's down Cloudflare answers
  // with an HTML error page. A fetch can't tell from here (cross-origin, the answer's opaque), but an image
  // can: its real favicon loads, an error page doesn't. Not heard back in 1.2s: take it as down.
  const PROBE = 'https://jmtorr3.sh/favicon.ico'
  const up = () => new Promise((resolve) => {
    const img = new Image()
    const done = (ok) => { clearTimeout(timer); img.onload = img.onerror = null; resolve(ok) }
    const timer = setTimeout(() => done(false), 1200)
    img.onload = () => done(img.naturalWidth > 0)
    img.onerror = () => done(false)
    img.src = `${PROBE}?up=${Date.now()}`
  })

  // The still Slumpy (phones, no WebGL): his eyes, as on the 3D one. He blinks now and then, glances
  // about, looks toward wherever you touch or point, and dozes off if jmtorr3.sh is down.
  function eyes(still) {
    const face = still.querySelector('.face')
    if (!face) return
    let holdUntil = 0 // looking at something: no glancing about till then
    const look = (x, y) => {
      face.style.setProperty('--x', Math.max(-2, Math.min(2, Math.round(x))))
      face.style.setProperty('--y', Math.max(-2, Math.min(2, Math.round(y))))
    }
    const blink = () => {
      if (!face.classList.contains('sleepy')) {
        face.classList.add('blink')
        setTimeout(() => face.classList.remove('blink'), 140)
      }
      setTimeout(blink, 2500 + Math.random() * 3000)
    }
    // looking about on his own: somewhere new every second or two; now and then a quick look one way
    // and the other, or a look back at you (straight ahead)
    const spot = () => [Math.round(Math.random() * 4 - 2), Math.round(Math.random() * 3 - 1.5)]
    const glance = () => {
      let next = 700 + Math.random() * 1500
      if (performance.now() > holdUntil && !face.classList.contains('sleepy')) {
        const r = Math.random()
        if (r < 0.2) look(0, 0)
        else if (r < 0.35) {
          // side to side
          const y = Math.round(Math.random() * 2 - 1)
          look(-2, y)
          setTimeout(() => look(2, y), 380)
          next += 380
        } else look(...spot())
      }
      setTimeout(glance, next)
    }
    // toward a touch or the pointer: a whole step for every 60px or so, then a while before glancing again
    const toward = (e) => {
      if (face.classList.contains('sleepy')) return
      const r = face.getBoundingClientRect()
      look((e.clientX - (r.left + r.width / 2)) / 60, (e.clientY - (r.top + r.height / 2)) / 80)
      holdUntil = performance.now() + 2500
    }
    addEventListener('pointerdown', toward, { passive: true })
    addEventListener('pointermove', toward, { passive: true })
    still.addEventListener('slumpy:asleep', () => {
      face.classList.add('sleepy')
      look(0, 0)
      setTimeout(() => face.classList.remove('sleepy'), 4000)
    })
    // (even with reduced motion: they're a pixel or two, not motion that bothers anyone; the bob and
    // the color coming and going are off then, in style.css)
    setTimeout(blink, 1500)
    setTimeout(glance, 600)
  }

  addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.still').forEach(eyes)
    // check it's up, switch off, then go; once it's switching off, more clicks do nothing (no second
    // sound or switch-off), until the page comes back (the Back button)
    let checking = false
    let leaving = false
    for (const slumpy of document.querySelectorAll('.slumpy')) slumpy.addEventListener('click', async (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return // new tab etc.: let the link do it
      e.preventDefault()
      if (checking || leaving) return
      checking = true
      const ok = await up()
      checking = false
      if (!ok) {
        // down: don't go. pc.js (if the PC's there) dozes Slumpy off and says so; if not (phones), a
        // quiet note right after whatever was tapped says so, for a few seconds
        const asleep = new CustomEvent('slumpy:asleep', { cancelable: true })
        if (slumpy.dispatchEvent(asleep) && !slumpy.dataset.napping) {
          // floated just right of it, so nothing on the page moves
          const r = slumpy.getBoundingClientRect()
          const note = document.createElement('span')
          note.setAttribute('role', 'status')
          note.style.cssText = `position:absolute;left:${r.right + scrollX + 10}px;top:${r.top + scrollY + r.height / 2}px;transform:translateY(-50%);color:var(--muted);font-size:12px;white-space:nowrap`
          note.textContent = 'napping. try later.'
          document.body.append(note)
          slumpy.dataset.napping = '1'
          setTimeout(() => { note.remove(); delete slumpy.dataset.napping }, 4000)
        }
        return
      }
      const go = () => (location.href = slumpy.href)
      leaving = true
      if (reduced) return go()
      try { crtOffSound() } catch { /* no sound, still goes */ }
      const crt = document.createElement('div')
      crt.className = 'crt'
      document.body.append(crt)
      setTimeout(go, 750)
    })

    // coming back with the Back button (page restored from cache): turn the page back on
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return
      document.querySelectorAll('.crt').forEach((el) => el.remove())
      leaving = false
    })
  })
})()
