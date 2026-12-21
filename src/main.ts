import './style.css'
import './city-ui/city.css'
import { gameView } from './p2'
import type { ViewEvent } from './p2'
import type { Owner } from './engine/geometry'
import { board } from './city-ui/board'
import { logsAndZones, program, scoreboard, sharedPanel } from './city-ui/panels'
import { commit, newSession, nextPlayer, reorder, restore, SAVE_KEY, SAVE_LIMIT, serialize, step } from './p2/session'

const app = document.querySelector<HTMLElement>('#app')!
const dialog = document.querySelector<HTMLDialogElement>('#game-dialog')!
const dialogContent = dialog.querySelector<HTMLElement>('.dialog-content')!
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

let notice = ''
const saved = load()
const session = saved ? restore(saved) : undefined
if (saved && !session) notice = 'The saved match was invalid. A new match has started.'
let current = session ?? newSession(randomSeed())
let viewer: Owner | undefined
let draft: string[] = []
let selection = ''
let latest: ViewEvent[] = []

function load() {
  try {
    return localStorage.getItem(SAVE_KEY)
  } catch {
    notice = 'Local storage is unavailable. This match will last until the page closes.'
  }
}

function save() {
  try {
    const encoded = serialize(current)
    if (encoded.length > SAVE_LIMIT) {
      notice = 'This match has reached the local save limit. You can keep playing in this tab.'
      return
    }
    localStorage.setItem(SAVE_KEY, encoded)
  } catch {
    notice = 'Local storage is unavailable. This match will last until the page closes.'
  }
}

function render(focus?: 'phase' | HTMLButtonElement) {
  const expanded = new Set([...app.querySelectorAll('details[open]')].map(details => details.id))
  const stackScroll = app.querySelector('.stack')?.scrollTop ?? 0
  const publicView = gameView(current.game)
  const player = nextPlayer(publicView)
  const privateHand = viewer && viewer === player ? gameView(current.game, viewer).players[viewer].hand : undefined
  const selected = privateHand?.find(card => card.id === selection)
  const preview = selected?.action.kind === 'SIGNAL' && selected.action.signal !== 'END' ? selected.action.signal : undefined
  app.innerHTML = `${scoreboard(publicView, Boolean(player))}
    ${notice ? `<p class="storage-notice" role="status">${notice}</p>` : ''}
    <div class="game-grid ${privateHand ? 'programming' : ''}">
      ${board(publicView, latest, preview)}
      <div class="command-column">
        ${privateHand && viewer ? program(viewer, privateHand, draft, selection) : sharedPanel(publicView, player, latest)}
        ${logsAndZones(publicView, expanded)}
      </div>
    </div>`

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const unit of app.querySelectorAll<HTMLElement>('.unit-position[data-path]')) {
      const shifts = unit.dataset.path!.split(' ').map(point => {
        const [x, y] = point.split(',').map(Number)
        return { transform: `translate(${x * 100}%, ${y * 100}%)` }
      })
      unit.animate(shifts, { duration: Math.min(800, 140 * shifts.length), easing: 'ease-out' })
    }
  }

  if (focus === 'phase') {
    document.querySelector<HTMLElement>('#phase-title')?.focus({ preventScroll: true })
    if (app.getBoundingClientRect().top < 0) app.scrollIntoView({ block: 'start' })
  } else if (focus) {
    const list = app.querySelector('.stack')
    if (list) list.scrollTop = stackScroll
    // Restore focus to the equivalent control after rendering, including during keyboard reordering.
    const replacement = [...app.querySelectorAll<HTMLButtonElement>('button[data-action]')].find(
      button => !button.disabled && button.dataset.action === focus.dataset.action && button.dataset.value === focus.dataset.value,
    )
    const selected = app.querySelector<HTMLButtonElement>('.order-card[aria-pressed="true"]')
    const target = replacement ?? selected
    target?.focus({ preventScroll: true })
    if (focus.dataset.action === 'up' || focus.dataset.action === 'down' || focus.dataset.action === 'queue') {
      selected?.scrollIntoView({ block: 'nearest' })
    }
  }
}

function hidePrivate() {
  viewer = undefined
  draft = []
  selection = ''
}

function confirmRestart(mode: 'new' | 'reset') {
  const isNew = mode === 'new'
  dialogContent.innerHTML = `<h2 id="dialog-title">${isNew ? 'Start a new P2 game?' : 'Reset this game?'}</h2>
    <p class="muted">${isNew ? 'Replace the current match with a fresh shuffle.' : 'Return to turn one with the same starting shuffle.'} Current progress will be cleared.</p>
    <div class="dialog-actions"><button value="cancel" autofocus>Cancel</button>
    <button class="primary" value="${mode}">${isNew ? 'New P2 Game' : 'Reset game'}</button></div>`
  dialog.returnValue = ''
  dialog.showModal()
}

dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'new' && dialog.returnValue !== 'reset') return
  current = newSession(dialog.returnValue === 'new' ? randomSeed() : current.game.seed)
  hidePrivate()
  latest = []
  notice = ''
  save()
  render('phase')
})

document.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!button || button.disabled) return
  const action = button.dataset.action
  const value = button.dataset.value

  if (action === 'rules') {
    dialogContent.innerHTML = `<h2 id="dialog-title">How to play</h2>
      <ol class="rules-list">
        <li>Place lane Signals above the Actions they target. The selected lane stays active until the next Signal. Draw Card is global. END keeps the remaining stack secret.</li>
        <li>Each intact City and Oil Rig produces one Resource at turn start. Oil Rigs protect the City below them and begin producing next turn.</li>
        <li>After orders, all Troops automatically activate in paired ranks. From the enemy terminal cell a Troop attacks the top layer of its lane once per activation.</li>
        <li>During orders, only a Push into the terminal cell or a Land Command SOUTH into or at terminal can attack a City slot.</li>
        <li>Destroy all three enemy Cities to win. Opposing attacks on both exposed last Cities in one pair destroy both attackers and save both Cities.</li>
      </ol>
      <button class="primary" value="close" autofocus>Close</button>`
    dialog.returnValue = ''
    dialog.showModal()
    return
  }
  if (action === 'new' || action === 'reset') {
    confirmRestart(action)
    return
  }
  if (action === 'unlock') {
    viewer = nextPlayer(gameView(current.game))
    if (!viewer) return
    const hand = gameView(current.game, viewer).players[viewer].hand ?? []
    const end = hand.find(card => card.name === 'END')
    draft = [...(end ? [end] : []), ...hand.filter(card => card !== end)].map(card => card.id)
    selection = draft[1] ?? ''
    render('phase')
    return
  }
  if (action === 'advance') {
    const before = gameView(current.game).log.length
    current = step(current)
    latest = gameView(current.game).log.slice(before)
    save()
    render('phase')
    return
  }
  if (!viewer) return
  const index = draft.indexOf(selection)
  if (action === 'select' && value && draft.includes(value)) selection = value
  if (action === 'up') draft = reorder(draft, index, index - 1)
  if (action === 'down') draft = reorder(draft, index, index + 1)
  const hand = gameView(current.game, viewer).players[viewer].hand ?? []
  const end = hand.find(card => card.name === 'END')?.id
  const endIndex = end ? draft.indexOf(end) : -1
  if (action === 'queue' && index > endIndex) draft = reorder(draft, index, endIndex)
  if (action === 'commit') {
    current = commit(current, viewer, draft)
    hidePrivate()
    latest = []
    save()
    render('phase')
    return
  }
  render(button)
})

function lockOnLeave() {
  if (!viewer) return
  hidePrivate()
  render()
}
window.addEventListener('pagehide', lockOnLeave)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') lockOnLeave()
})

if (!session) save()
render()
