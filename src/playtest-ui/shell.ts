export type OrderView = 'board' | 'split' | 'orders'

const sideBySide = matchMedia('(min-width: 50rem) and (min-height: 34rem), (min-width: 44rem) and (orientation: landscape)')
const splitFits = matchMedia('(min-width: 22rem) and (min-height: 46rem)')

export function viewSwitcher() {
  return `<nav class="view-switcher" aria-label="Gameplay view">${(['board', 'split', 'orders'] as const).map(mode =>
    `<button data-action="view" data-value="${mode}" data-testid="view-${mode}" aria-controls="board-panel orders-panel"
      aria-pressed="false">${mode[0].toUpperCase() + mode.slice(1)}</button>`).join('')}</nav>`
}

export function ordersLayout(root: HTMLElement, beforeChange: () => void) {
  let preference: OrderView = 'split'
  try {
    const saved = localStorage.getItem('fullscale.p22.view')
    if (saved === 'board' || saved === 'split' || saved === 'orders') preference = saved
  } catch { /* Layout still works when storage is unavailable. */ }

  function apply() {
    const mode = sideBySide.matches ? 'desktop' : preference === 'split' && !splitFits.matches ? 'board' : preference
    if (root.dataset.view !== mode) beforeChange()
    root.dataset.view = mode
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-action="view"]')) {
      button.setAttribute('aria-pressed', String(button.dataset.value === mode))
      button.hidden = button.dataset.value === 'split' && !splitFits.matches
    }
  }
  function select(mode: OrderView) {
    preference = mode
    try { localStorage.setItem('fullscale.p22.view', mode) } catch { /* Optional preference. */ }
    apply()
  }

  sideBySide.addEventListener('change', apply)
  splitFits.addEventListener('change', apply)
  window.addEventListener('resize', beforeChange)

  let gesture: { id: number; start: number } | undefined
  root.addEventListener('pointerdown', event => {
    const handle = (event.target as HTMLElement).closest<HTMLElement>('[data-sheet-handle]')
    if (!handle || !event.isPrimary || event.button !== 0 || sideBySide.matches) return
    gesture = { id: event.pointerId, start: event.clientY }
    handle.setPointerCapture(event.pointerId)
  })
  root.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return
    const distance = event.clientY - gesture.start
    gesture = undefined
    if (Math.abs(distance) < 28) return
    const modes: OrderView[] = splitFits.matches ? ['board', 'split', 'orders'] : ['board', 'orders']
    const index = modes.indexOf(root.dataset.view as OrderView)
    const next = modes[index + (distance < 0 ? 1 : -1)]
    if (next) select(next)
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    root.addEventListener(type, () => { gesture = undefined })
  }

  return { apply, select }
}

export function elementFrom(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content.firstElementChild as HTMLElement
}

function replaceChanged(current: Element, next: Element) {
  if (!current.isEqualNode(next)) current.replaceWith(next)
}

function syncChildren(current: Element, next: Element, retained: (child: Element, replacement: Element) => boolean) {
  const prior = [...current.children]
  const fresh = [...next.children]
  fresh.forEach((child, index) => {
    const previous = prior[index]
    if (!previous) current.append(child)
    else if (!retained(previous, child)) replaceChanged(previous, child)
  })
  prior.slice(fresh.length).forEach(child => child.remove())
}

export function updateBattlefield(current: HTMLElement, next: HTMLElement) {
  syncChildren(current, next, (part, fresh) => {
    if (!part.matches('.board-stage')) return false
    const wrap = part.firstElementChild!
    const incoming = fresh.firstElementChild!
    if (wrap.getAttribute('data-perspective') !== incoming.getAttribute('data-perspective')) wrap.replaceWith(incoming)
    else syncChildren(wrap, incoming, (section, replacement) => {
      if (!section.matches('.board, .city-row')) return false
      syncChildren(section, replacement, () => false)
      return true
    })
    return true
  })
}

export function updateOrders(current: HTMLElement, next: HTMLElement) {
  syncChildren(current, next, (part, fresh) => {
    if (!part.matches('.stack')) return false
    const rows = new Map([...part.children].map(row => [row.getAttribute('data-card-row'), row]))
    for (const [index, row] of [...fresh.children].entries()) {
      const prior = rows.get(row.getAttribute('data-card-row'))
      const item = prior?.isEqualNode(row) ? prior : row
      if (prior && item !== prior) prior.replaceWith(item)
      const position = part.children[index]
      if (item !== position) part.insertBefore(item, position ?? null)
    }
    return true
  })
}

export function updatePanel(current: HTMLElement, next: HTMLElement) {
  syncChildren(current, next, () => false)
}
