// Live bits of the page. Numbers from Modrinth: any element with data-modrinth="<slug>" gets that project's
// downloads and likes ("1,173 downloads · 6 ♥"). Until then, or without JavaScript, it keeps
// the number typed into the page.
for (const el of document.querySelectorAll('[data-modrinth]')) {
  fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(el.dataset.modrinth)}`)
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((d) => (el.textContent = `${d.downloads.toLocaleString('en-US')} downloads · ${d.followers} ♥`))
    .catch(() => {})
}

// Local time where I am, in the corner ("10:42 pm"), kept up to date
const clock = document.querySelector('[data-clock]')
if (clock) {
  const fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
  const tick = () => (clock.textContent = fmt.format(new Date()).toLowerCase())
  tick()
  setInterval(tick, 15000)
}
