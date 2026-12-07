// Where there's no 3D PC (phones, narrow windows, no WebGL): each link with a preview gets a little screen
// button beside it; tapping it opens that preview under its row, in a small CRT (style.css), and tapping
// it again (or another one) closes it. The preview's only downloaded when it's first opened.
// (If the PC was meant to be there but couldn't start, pc.js takes .has-stage off: then this sets up too.)
const html = document.documentElement
let ready = false
const setUp = () => {
  if (ready || html.classList.contains('has-stage')) return
  ready = true
  let open = null // { button, view }
  const close = () => {
    if (!open) return
    open.button.setAttribute('aria-expanded', 'false')
    open.view.remove()
    open = null
  }
  document.querySelectorAll('[data-preview]').forEach((row, i) => {
    const a = row.querySelector('a')
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'peek'
    button.setAttribute('aria-expanded', 'false')
    button.setAttribute('aria-controls', `peek-${i}`)
    button.setAttribute('aria-label', `preview ${a.textContent}`)
    button.innerHTML = '<span aria-hidden="true"></span>'
    a.after(button)
    button.addEventListener('click', () => {
      const was = open?.button === button
      close()
      if (was) return
      const view = document.createElement('li')
      view.className = 'peek-view'
      view.id = `peek-${i}`
      const screen = document.createElement('span')
      screen.className = 'peek-screen'
      const img = document.createElement('img')
      img.src = row.dataset.preview
      img.alt = `${a.textContent}, a preview`
      screen.append(img)
      view.append(screen)
      row.after(view)
      button.setAttribute('aria-expanded', 'true')
      open = { button, view }
      // keep it in view if it opened below the fold
      const r = view.getBoundingClientRect()
      if (r.bottom > innerHeight) view.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  })
}
setUp()
new MutationObserver(setUp).observe(html, { attributes: true, attributeFilter: ['class'] })
