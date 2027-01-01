/** What moves on the page. Without this file, or before it has loaded, everything is there and can be read. */
const slim = matchMedia('(max-width: 700px)'), calm = matchMedia('(prefers-reduced-motion: reduce)')

/** The pages of the studio behind a row of keys, one at a time. */
function pages() {
  const box = document.querySelector<HTMLElement>('.pages')
  if (!box) return
  const all = [...box.querySelectorAll<HTMLElement>('figure')], row = document.createElement('div')
  row.className = 'tabs'
  row.setAttribute('role', 'tablist')
  row.setAttribute('aria-label', 'Pages of the studio')
  const keys = all.map((f) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = f.dataset.page!
    b.id = `tab-${f.id}`
    b.setAttribute('role', 'tab')
    b.setAttribute('aria-controls', f.id)
    f.setAttribute('role', 'tabpanel')
    f.setAttribute('aria-labelledby', b.id)
    row.append(b)
    return b
  })
  const show = (i: number, focus = false) => {
    all.forEach((f, k) => { f.hidden = k !== i })
    keys.forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1 })
    // The next ones load while this one is looked at.
    for (const k of [i, i + 1]) for (const img of all[k]?.querySelectorAll<HTMLImageElement>(slim.matches ? 'img.slim' : 'img.full') ?? []) img.loading = 'eager'
    if (focus) { keys[i].focus(); keys[i].scrollIntoView({ block: 'nearest', inline: 'nearest' }) }
  }
  keys.forEach((b, i) => { b.onclick = () => show(i) })
  row.onkeydown = (e) => {
    const i = keys.indexOf(document.activeElement as HTMLButtonElement), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: keys.length - 1 }[e.key]
    if (to === undefined || i < 0) return
    e.preventDefault()
    show((to + keys.length) % keys.length, true)
  }
  box.prepend(row)
  box.classList.add('switched')
  show(0)
}
pages()
/** The moving part is large, so it is only asked for where it will be seen and wanted. */
if (!calm.matches) void import('./motion.ts').then((m) => m.start()).catch((e) => console.info('The page stays still:', e instanceof Error ? e.message : e))
