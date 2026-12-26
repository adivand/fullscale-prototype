import './style.css'
import './city-ui/city.css'
import './playtest-ui/playtest.css'
import { HEIGHT, OWNERS, WIDTH } from './engine/geometry'
import type { Owner } from './engine/geometry'
import { analyzeProgram, gameView, validateProgram } from './p21'
import type { ViewEvent } from './p21'
import { opponent, slotKey } from './p21/state'
import { ACTIONS } from './p21/cards'
import { forecastTroop, forecastCard } from './p21/forecast'
import { archive, commit, historicalState, IMPORT_LIMIT, newSession, nextPlayer, reorder, restore, resume,
  LEGACY_SAVE_KEY, SAVE_KEY, SAVE_LIMIT, serialize, step, undo, unlock } from './p21/session'
import type { Session } from './p21/session'
import { exportCSV, exportMarkdown, fullMatch, importMatch, matchSummary, publicMatch, statistics, statRows } from './p21/analytics'
import { observableState } from './p21/observer'
import { board, side } from './playtest-ui/board'
import { activationSchedule, eventHistory, forecastDiagnostic, handoffPanel, meta, program, resolutionPanel, scoreboard,
  timelineControls, zones } from './playtest-ui/panels'
import { aiPanel, dialogPage, gameMenu } from './playtest-ui/dialogs'
import { elementFrom, ordersLayout, updateBattlefield, updateOrders, updatePanel } from './playtest-ui/shell'
import type { OrderView } from './playtest-ui/shell'
import { enableReordering } from './playtest-ui/drag'
import { readHistory, writeHistory } from './playtest-ui/storage'
import type { HistoryEntry } from './playtest-ui/storage'

const app = document.querySelector<HTMLElement>('#app')!
const dialog = document.querySelector<HTMLDialogElement>('#game-dialog')!
const dialogContent = dialog.querySelector<HTMLElement>('.dialog-content')!
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
let current: Session | undefined
let lastSaved: string | null = null
let pendingHistory = Promise.resolve()
let notice = ''
let viewer: Owner | undefined
let perspective: Owner = 'WEST'
let selection = ''
let troopSelection = ''
let hoveredTroop = ''
const DRAFT_VIEW_KEY = 'fullscale.p22.private-view'
let cardPreview = true
let screen: 'game' | 'history' | 'replay' = 'game'
let entries: HistoryEntry[] = []
let inspected: Session | undefined
let inspectedKey = ''
let cursor: number | undefined
let speed = 1
let playing = false
let playbackTimer = 0
let busy = false

function save() {
  if (!current) return
  const session = current
  try {
    const encoded = serialize(session)
    if (encoded.length > SAVE_LIMIT) throw new Error('Match exceeds local save capacity')
    localStorage.setItem(SAVE_KEY, encoded)
    lastSaved = encoded
  } catch {
    report('The current match could not be saved to browser storage.')
  }
  pendingHistory = pendingHistory.then(() => writeHistory(session)).catch(() => {
    report('Match History storage is currently unavailable.')
  })
}

function storedMatch() {
  return localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY)
}

function load(raw: string | null) {
  if (!raw) return undefined
  try {
    return restore(raw)
  } catch {
    notice = 'This City Siege save could not be read. Start a new game to continue.'
    return undefined
  }
}

function sync() {
  let raw: string | null
  try {
    raw = storedMatch()
  } catch {
    return false
  }
  if (raw === lastSaved || raw === null) return false
  lastSaved = raw
  current = load(raw)
  stopPlayback()
  conceal()
  cursor = undefined
  if (screen === 'game') render()
  return true
}

function report(message: string) {
  notice = message
  const status = app.querySelector('.storage-notice')
  if (status) {
    status.textContent = message
    status.toggleAttribute('hidden', !message)
  }
}

function stopPlayback() {
  playing = false
  window.clearTimeout(playbackTimer)
}

function conceal() {
  viewer = undefined
  selection = ''
  troopSelection = ''
  hoveredTroop = ''
  cardPreview = true
  cancelDrag()
  if (dialog.open) dialog.close('concealed')
  dialogContent.replaceChildren()
}

function privateViewId(session: Session) {
  return `${session.match.id}/${session.game.turn}/${session.draft?.owner}`
}

function rememberPrivateView() {
  if (!viewer || current?.draft?.owner !== viewer) return
  try {
    const list = app.querySelector('.stack')
    const old = JSON.parse(sessionStorage.getItem(DRAFT_VIEW_KEY) ?? 'null')
    const scroll = list?.clientHeight ? list.scrollTop : old?.id === privateViewId(current) ? old.scroll : 0
    sessionStorage.setItem(DRAFT_VIEW_KEY, JSON.stringify({
      id: privateViewId(current), selection, troopSelection, cardPreview, scroll,
    }))
  } catch { /* This is per-tab presentation state. */ }
}

function clearPrivateView() {
  try { sessionStorage.removeItem(DRAFT_VIEW_KEY) } catch { /* Optional storage. */ }
}

let restoreOrdersScroll: number | undefined
function revealPrivate(session: Session) {
  viewer = session.draft!.owner
  perspective = viewer
  selection = session.draft!.cards[1] ?? session.draft!.cards[0]
  troopSelection = ''
  hoveredTroop = ''
  cardPreview = true
  restoreOrdersScroll = undefined
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_VIEW_KEY) ?? 'null')
    if (saved?.id !== privateViewId(session)) return
    if (session.draft!.cards.includes(saved.selection)) selection = saved.selection
    if (typeof saved.troopSelection === 'string' && Object.values(session.game.board).includes(saved.troopSelection)) {
      troopSelection = saved.troopSelection
    }
    cardPreview = saved.cardPreview !== false
    if (Number.isFinite(saved.scroll)) restoreOrdersScroll = saved.scroll
  } catch { /* Start with the default selection. */ }
}

function displayed() {
  const session = screen === 'replay' ? inspected : current
  if (!session) return
  const index = cursor ?? session.frames.length - 1
  const replaying = screen === 'replay' || cursor !== undefined
  const game = replaying ? historicalState(session, index) : session.game
  const view = gameView(game)
  const from = session.frames[index - 1]?.events ?? 0
  const to = session.frames[index].events
  const visible = (end: number) => game.eventLog.slice(0, end).filter(event => !('privateTo' in event)).length
  return { session, game, view, index, replaying, events: view.log.slice(visible(from), visible(to)) }
}

function programContext(game: Session['game'], draft: NonNullable<Session['draft']>) {
  const resources = game.players[draft.owner].resources
  const budget = analyzeProgram(draft.cards.map(id => game.cardRegistry[id]), resources)
  const row = budget.rows.find(row => row.card.id === selection)
  const action = row?.card.action
  const lane = row && !row.reserved && cardPreview && !troopSelection ?
    action?.kind === 'SIGNAL' ? typeof action.signal === 'number' ? action.signal : undefined :
      action?.kind === 'INSTRUCTION' ? undefined : row.lane : undefined
  const preview = row && !row.reserved && cardPreview && !troopSelection ?
    forecastCard(game, row.card, lane) : undefined
  return { resources, budget, row, lane, preview }
}

function render(focus?: 'phase' | 'autoplay' | HTMLButtonElement) {
  const oldPhase = app.querySelector('.game-grid')?.getAttribute('data-phase')
  const active = focus instanceof HTMLButtonElement ? focus :
    document.activeElement instanceof HTMLButtonElement && app.contains(document.activeElement) ? document.activeElement : undefined
  app.dataset.screen = screen
  const state = displayed()
  const status = document.querySelector('#match-status')!
  if (screen === 'history' || !state) {
    status.replaceChildren()
    if (screen === 'history') renderHistory()
    else {
      app.innerHTML = `<section class="panel history-panel"><h2>Saved match unavailable</h2>
        <p class="storage-notice" role="status"></p><button class="primary" data-action="new">New P2.3 Game</button></section>`
      report(notice)
    }
    return
  }
  const { session, game, view, index, replaying, events } = state
  const player = nextPlayer(game)
  const draft = !replaying && player === viewer && session.draft?.owner === viewer && viewer ? session.draft : undefined
  const context = draft && programContext(game, draft)
  const phase = draft ? 'programming' : player && !replaying ? 'handoff' : 'resolution'
  const selectedUnit = view.board.find(({ token }) => token.id === (troopSelection || hoveredTroop))
  const preview = context?.preview
  const diagnostic = preview && 'reason' in preview ? forecastDiagnostic(preview, view) : undefined
  const forecast = selectedUnit ? forecastTroop(game, selectedUnit.token, selectedUnit.cell) :
    preview && 'forecast' in preview ? preview.forecast : undefined
  const undoable = !replaying && !!session.undoOwner
  const heading = view.result ? 'Match complete' : phase === 'programming' ? 'Programming' :
    phase === 'handoff' ? 'Private handoff' : replaying ? 'Replay' :
    view.phase === 'RESOLUTION' ? 'Auto movement' : 'Reveal orders'
  const score = elementFrom(scoreboard(view, heading, draft?.owner))
  if (!status.firstElementChild?.isEqualNode(score)) status.replaceChildren(score)
  let grid = app.querySelector<HTMLElement>('.game-grid')
  if (!grid) {
    app.innerHTML = '<p class="storage-notice" role="status" hidden></p><div class="game-grid"><div class="command-column"></div></div>'
    grid = app.querySelector<HTMLElement>('.game-grid')!
  }

  grid.dataset.phase = phase
  const battlefield = elementFrom(board(view, { events, perspective, forecast, lane: context?.lane,
    highlighted: selectedUnit?.token.id, diagnostic, invalid: preview && 'reason' in preview ? preview.movement : undefined,
    cityTarget: preview && 'kind' in preview && preview.kind === 'CONSTRUCT' && context?.lane && draft ?
      slotKey(draft.owner, context.lane) : undefined,
    global: preview && 'kind' in preview && preview.kind === 'DRAW',
    showRanks: view.phase === 'RESOLUTION' || view.phase === 'FINISHED', canRotate: true }))
  const previousBoard = grid.querySelector<HTMLElement>('.board-panel')
  if (previousBoard) updateBattlefield(previousBoard, battlefield)
  else grid.prepend(battlefield)

  const column = grid.querySelector<HTMLElement>('.command-column')!
  const panel = elementFrom(draft && context ? program(draft.owner, context.budget, selection, context.resources, perspective) :
    phase === 'handoff' && player ? handoffPanel(player, undoable) :
    resolutionPanel(view, events, { index, frames: session.frames.length, playing, undo: undoable,
      history: replaying, replay: screen === 'replay' }))
  const previousPanel = column.firstElementChild as HTMLElement | null
  if (previousPanel?.className !== panel.className) column.replaceChildren(panel)
  else if (draft) updateOrders(previousPanel, panel)
  else updatePanel(previousPanel, panel)
  layout.apply()
  restoreStackScroll()
  report(notice)

  if ((focus === 'phase' || oldPhase !== phase) && !dialog.open) {
    app.querySelector<HTMLElement>('#phase-title')?.focus({ preventScroll: true })
  } else if (active && !active.isConnected) {
    const equivalent = [...app.querySelectorAll<HTMLButtonElement>('button[data-action]')].find(button =>
      !button.disabled && (button.dataset.action === active.dataset.action && button.dataset.value === active.dataset.value ||
        active.dataset.testid && button.dataset.testid === active.dataset.testid))
    const fallback = app.querySelector<HTMLElement>('#phase-title')
    const target = equivalent ?? fallback
    target?.focus({ preventScroll: true })
  }
  if (focus instanceof HTMLButtonElement && ['up', 'down', 'queue'].includes(focus.dataset.action ?? '')) {
    revealSelectedRow()
    if (!app.contains(document.activeElement)) app.querySelector<HTMLButtonElement>('.order-card[aria-pressed="true"]')?.focus({ preventScroll: true })
  }
  if ((focus === 'phase' || focus === 'autoplay') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) animatePaths(events)
}

function restoreStackScroll() {
  const stack = app.querySelector('.stack')
  if (!stack?.clientHeight || restoreOrdersScroll === undefined) return
  stack.scrollTop = restoreOrdersScroll
  restoreOrdersScroll = undefined
}

function revealSelectedRow() {
  const stack = app.querySelector('.stack')
  const row = stack?.querySelector('.order-card[aria-pressed="true"]')
  if (!stack || !row) return
  const list = stack.getBoundingClientRect()
  const item = row.getBoundingClientRect()
  if (item.top < list.top) stack.scrollTop -= list.top - item.top
  if (item.bottom > list.bottom) stack.scrollTop += item.bottom - list.bottom
}

function animatePaths(events: ViewEvent[]) {
  if (!events.some(event => event.type === 'MOVE' || event.type === 'PUSH')) return
  const board = app.querySelector<HTMLElement>('.board')!
  const cellWidth = board.clientWidth / WIDTH
  const cellHeight = board.clientHeight / HEIGHT
  for (const unit of board.querySelectorAll<HTMLElement>('.unit-position[data-path]')) {
    const shifts = (unit.dataset.segments ?? unit.dataset.path!).split('|').map(segment =>
      segment.split(' ').map(point => {
        const [x, y] = point.split(',').map(Number)
        return { transform: `translate(${x * cellWidth}px, ${y * cellHeight}px)` }
      }))
    const steps = unit.dataset.path!.split(' ').length
    const duration = Math.min(720, 115 * steps)
    if (shifts.length === 1) unit.animate(shifts[0], { duration, easing: 'ease-out' })
    else {
      // The two edge frames share one offset, so no frame interpolates across the board.
      let time = 0
      const frames = shifts.flatMap((segment, index) => segment.map((point, step) => {
        if (step > 0) time += step === 1 && index > 0 || step === segment.length - 1 && index < shifts.length - 1 ? 0.5 : 1
        return { ...point, offset: time / (steps - 1) }
      }))
      unit.animate(frames, { duration, easing: 'linear' })
    }
  }
}

function updateDraft(cards: string[], selectedId: string, focus?: HTMLButtonElement) {
  if (!current?.draft || current.draft.owner !== viewer) return
  validateProgram(current.game.players[viewer].hand, cards)
  current = { ...current, draft: { owner: viewer, cards } }
  selection = selectedId
  troopSelection = ''
  hoveredTroop = ''
  cardPreview = true
  save()
  render(focus)
  rememberPrivateView()
}

const cancelDrag = enableReordering(app, (id, destination) => {
  if (sync() || !current?.draft) return
  updateDraft(reorder(current.draft.cards, current.draft.cards.indexOf(id), destination), id)
})

const layout = ordersLayout(app, cancelDrag)

function chooseView(mode: OrderView, focus?: string) {
  rememberPrivateView()
  layout.select(mode)
  restoreStackScroll()
  if (focus) app.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
}

function displayDialog(content: string) {
  dialogContent.innerHTML = content
  dialog.returnValue = ''
  if (!dialog.open) dialog.showModal()
  dialogContent.querySelector<HTMLElement>('[autofocus], #dialog-title')?.focus({ preventScroll: true })
}

function turnPlayback() {
  window.clearTimeout(playbackTimer)
  if (!playing) return
  playbackTimer = window.setTimeout(() => {
    if (sync()) return
    nextBeat()
    if (playing) turnPlayback()
  }, 850 / speed)
}

function nextBeat() {
  const session = screen === 'replay' ? inspected : current
  if (!session) return
  const last = session.frames.length - 1
  if (cursor !== undefined) {
    if (cursor < last) cursor++
    if (cursor === last) {
      if (screen === 'replay') stopPlayback()
      else cursor = undefined
    }
  } else if (screen === 'game' && !nextPlayer(session.game) && !session.game.result) {
    current = step(session)
    save()
    if (nextPlayer(current.game) || current.game.result) stopPlayback()
  } else stopPlayback()
  troopSelection = ''
  hoveredTroop = ''
  render('autoplay')
}

function goToTurn(offset: number, direct?: number) {
  if (!inspected || screen !== 'replay') return
  const shown = inspected.frames[cursor ?? 0]
  const target = direct ?? shown.turn + offset
  const index = inspected.frames.findIndex(frame => frame.turn === target)
  if (index >= 0) {
    stopPlayback()
    troopSelection = ''
    cursor = index
    render('phase')
  }
}

async function openHistory(preferred = current?.match.id) {
  stopPlayback()
  rememberPrivateView()
  conceal()
  screen = 'history'
  cursor = undefined
  await pendingHistory
  try {
    entries = await readHistory()
  } catch {
    entries = []
    notice = 'Match History storage is currently unavailable.'
  }
  const live = current
  if (live) entries = [{ key: live.match.id, saved: serialize(live) }, ...entries.filter(entry => entry.key !== live.match.id)]
  const entry = entries.find(item => item.key === preferred) ?? entries[0]
  inspected = entry ? restore(entry.saved) : undefined
  inspectedKey = entry?.key ?? ''
  render()
}

function renderHistory() {
  const selected = inspected
  const completed = selected?.match.status === 'completed'
  let summary = ''
  if (selected) {
    const result = matchSummary(selected)
    const stats = completed ? statistics(selected.game) : undefined
    summary = `<section><h3>Match statistics</h3>
      <p>${result.winner ? `${side(result.winner)} won` : result.status === 'abandoned' ? 'Abandoned' : 'In progress'} · Turn ${result.turns} · ${Math.round(result.durationMs / 1000)} seconds</p>
      <div class="export-controls">
        <button data-action="open-replay" data-testid="open-replay">Open replay</button>
        ${!completed && !inspectedKey.startsWith('import:') ? '<button data-action="resume-match">Resume match</button>' : ''}
        <button data-action="export" data-value="json" data-testid="export-match">Export ${completed ? '' : 'public '}JSON</button>
        <button data-action="export" data-value="csv">Export CSV</button>
        <button data-action="export" data-value="md">Export Markdown</button>
      </div>
      ${stats ? `<div class="stats-scroll"><table class="stats-table">
        <thead><tr><th scope="col">Statistic</th><th scope="col">West</th><th scope="col">East</th></tr></thead>
        <tbody>${statRows(stats).map(({ label, values }) => `<tr><th scope="row">${label}</th>${values.map(value => `<td>${value ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <details class="card-usage"><summary>Card usage</summary>
        <div class="stats-scroll"><table class="stats-table">
          <thead><tr><th scope="col">Player and card</th><th scope="col">Drawn</th><th scope="col">Played</th><th scope="col">Failed</th></tr></thead>
          <tbody>${OWNERS.flatMap(owner => Object.entries(stats.players[owner].cards).map(([card, counts]) =>
            `<tr><th scope="row">${side(owner)} · ${card}</th><td>${counts.drawn}</td><td>${counts.played}</td><td>${counts.failed}</td></tr>`)).join('')}</tbody>
        </table></div>
      </details>${stats.cityTimeline.length ? `<h3>City destruction</h3><ul>${stats.cityTimeline.map(event =>
        `<li>Turn ${event.turn} · ${side(event.destroyed)} Lane ${event.lane}</li>`).join('')}</ul>` : ''}` :
        '<p class="muted">Private card and programming statistics are available after victory.</p>'}
    </section>`
  }
  const cards = entries.flatMap(entry => {
    try {
      const value = JSON.parse(entry.saved).match
      if (!entry.key.endsWith(value.id) || !/^(import:)?[a-f\d-]{36}$/i.test(entry.key)) return []
      const date = new Date(value.startedAt)
      return [`<article><button data-action="inspect-match" data-value="${entry.key}" aria-pressed="${entry.key === inspectedKey}">
        ${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${value.id.slice(0, 8)}
      </button><p class="muted">${entry.imported ? 'Imported · ' : ''}${entry.key === current?.match.id ? 'Current match' :
        value.status === 'completed' ? 'Completed' : value.status === 'abandoned' ? 'Abandoned' : 'In progress'}</p></article>`]
    } catch { return [] }
  })
  app.innerHTML = `<section class="history-panel panel"><h2>Match History</h2>
    <p class="storage-notice" role="status" hidden></p>
    <div class="history-toolbar"><button data-action="return-live">← Return to game</button>
      <label for="import-match">Import match JSON</label><input id="import-match" type="file" accept=".json,application/json" data-testid="import-match"></div>
    <div class="history-grid"><div class="history-list">${cards.join('') || '<p>No matches saved.</p>'}</div>${summary}</div>
  </section>`
  report(notice)
}

function download(session: Session, format: string) {
  const type = format === 'csv' ? 'text/csv' : format === 'md' ? 'text/markdown' : 'application/json'
  const data = format === 'csv' ? exportCSV(session) : format === 'md' ? exportMarkdown(session) :
    JSON.stringify(session.match.status === 'completed' ? fullMatch(session) : publicMatch(session), null, 2)
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `fullscale-${session.match.id}${session.match.status === 'completed' ? '' : '-public'}.${format}`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

async function changeMatch(session: Session) {
  if (current && current.match.id !== session.match.id) {
    await pendingHistory
    try {
      await writeHistory({ ...current, match: archive(current) })
    } catch {
      report('The current match could not be archived. It is still open.')
      return
    }
  }
  if (sync()) return
  current = session
  screen = 'game'
  cursor = undefined
  perspective = 'WEST'
  clearPrivateView()
  notice = ''
  conceal()
  save()
  render('phase')
}

async function copyState() {
  const result = displayed()
  if (!result || screen === 'history') return
  const actions = [...document.querySelectorAll<HTMLButtonElement>('button[data-action]:enabled')]
    .map(button => button.dataset.testid ?? button.dataset.action!)
  const payload = observableState({ ...result.session, game: result.game }, result.replaying ? undefined : viewer, [...new Set(actions)])
  const text = JSON.stringify(payload, null, 2)
  const copied = navigator.clipboard?.writeText(text).then(() => true, () => false)
  displayDialog(`<h2 id="dialog-title">Copy Game State</h2><p id="copy-status" role="status">Select and copy the game state.</p>
    <textarea aria-label="Observable game state" readonly></textarea><button class="primary" value="close">Close</button>`)
  const field = dialogContent.querySelector('textarea')!
  field.value = text
  field.focus({ preventScroll: true })
  field.select()
  if (await copied) dialogContent.querySelector('#copy-status')?.replaceChildren('Game state copied.')
}

dialog.addEventListener('close', async () => {
  if (!['new', 'reset'].includes(dialog.returnValue) || busy) return
  busy = true
  try { await changeMatch(newSession(dialog.returnValue === 'reset' && current ? current.game.seed : randomSeed())) }
  finally { busy = false }
})

async function handleButton(button: HTMLButtonElement) {
  const { action, value } = button.dataset
  if (action === 'menu') {
    cancelDrag()
    displayDialog(gameMenu(Boolean(viewer && current?.draft?.owner === viewer), Boolean(current), screen === 'replay', screen !== 'history' && Boolean(current)))
    return
  }
  if (action === 'view' && (value === 'board' || value === 'split' || value === 'orders')) return chooseView(value)
  if (action === 'inspect-board') {
    troopSelection = ''
    hoveredTroop = ''
    cardPreview = true
    render()
    return chooseView('board', '[data-testid="view-board"]')
  }
  if (action === 'ai' && viewer && current?.draft?.owner === viewer) {
    displayDialog(aiPanel())
    return
  }
  if (action === 'reference') {
    displayDialog(dialogPage('Card reference', `<dl class="card-reference">${Object.entries(ACTIONS).map(([name, action]) =>
      `<dt>${name}</dt><dd>${meta({ name: name as keyof typeof ACTIONS, action, owner: 'WEST', id: '' })}</dd>`).join('')}</dl>`))
    return
  }
  if (action === 'events' || action === 'activation' || action === 'zones' || action === 'timeline' || action === 'card-details') {
    const shown = displayed()
    if (!shown) return
    const { view, events, game, index, session, replaying } = shown
    if (action === 'events' || action === 'activation' || action === 'timeline') {
      if (playing) { stopPlayback(); render() }
    }
    if (action === 'events') displayDialog(dialogPage('Event history', eventHistory(view, events)))
    if (action === 'activation') displayDialog(dialogPage('Activation schedule', activationSchedule(view, events, troopSelection)))
    if (action === 'zones') displayDialog(dialogPage('Player information', zones(view)))
    if (action === 'timeline') displayDialog(dialogPage('Playback settings', timelineControls(index, speed, screen === 'replay',
      [...new Set(session.frames.map(frame => frame.turn))], game.turn)))
    if (action === 'card-details' && !replaying && viewer && session.draft?.owner === viewer) {
      const { row } = programContext(game, session.draft)
      if (!row) return
      const { card, lane, reserved } = row
      const projection = reserved ? undefined : forecastCard(game, card, lane)
      const arrival = projection && 'forecast' in projection && projection.forecast?.destination
      const details = arrival ? `Projected arrival (${arrival.x}, ${arrival.y}).` :
        projection && 'reason' in projection ? forecastDiagnostic(projection, view) : ''
      const text = reserved ? 'Reserved below END for a later turn.' :
        card.action.kind === 'SIGNAL' ? card.action.signal === 'END' ? 'Stops revelation. The cards below are reserved.' :
          `Targets Lane ${card.action.signal} until another Signal.` :
          card.action.kind === 'INSTRUCTION' ? 'Draw one Action for a future turn.' :
          lane ? `Effective target L${lane}.` : 'This Action requires a lane Signal.'
      displayDialog(dialogPage(card.name, `<p>${meta(card)}</p><p>${text} ${details}</p>
        ${projection && 'forecast' in projection ? '<p class="muted">Opposing Actions and earlier plays can change this forecast.</p>' : ''}
        ${reserved ? '' : '<button type="button" data-action="show-card-preview">Show on board</button>'}`))
    }
    return
  }
  if (action === 'show-card-preview') {
    dialog.close()
    troopSelection = ''
    hoveredTroop = ''
    cardPreview = true
    render()
    if (app.dataset.view === 'orders') chooseView('board', '[data-testid="view-board"]')
    return
  }
  if (action === 'rules') {
    displayDialog(`<h2 id="dialog-title">How to play</h2><ol class="rules-list">
      <li>Place a lane Signal before a Deploy, Command or Construct. Draw Card is global. END conceals the rest of your draft.</li>
      <li>Cities and Oil Rigs each produce 1 Resource at turn start. Draw Card and Oil Rig return the next turn. You can commit above your budget.</li>
      <li>After orders, each surviving scheduled Troop activates once. A Clash compares printed Power. Surprise gives the moving Troop +1 for that comparison.</li>
      <li>A Troop attacks one City-space layer on its terminal row. During orders, only a qualifying Push or forward Land Command grants this attack.</li>
      <li>Destroy all three enemy Cities to win. Simultaneous attacks on both exposed final Cities destroy the attackers and preserve both Cities.</li></ol>
      <p class="muted">Borders separate lanes. Barriers form the snake routes. Walls mark the end rows. Boundaries are the sides of the board.</p>
      <p>In P2.3, North and South edges connect. Sea and Aircraft continue across the opposite edge. Land follows its snake route.</p>
      <p><a href="./rules-p2-3.json">P2.3 machine-readable rules</a>${current?.game.version === 'P2.1' ?
        ' · <a href="./rules-p2-1.json">Rules for this saved match</a>' : ''}</p>
      <button class="primary" value="close">Close</button>`)
    return
  }
  if (action === 'new' || action === 'reset') {
    displayDialog(`<h2 id="dialog-title">${action === 'reset' ? 'Restart with the same shuffle?' : 'Start a new P2.3 game?'}</h2>
      <p class="muted">The current match will be saved in Match History.</p>
      <div class="dialog-actions"><button value="cancel" autofocus>Cancel</button><button class="primary" value="${action}">${action === 'reset' ? 'Reset match' : 'New P2.3 Game'}</button></div>`)
    return
  }
  if (action === 'history') return openHistory(screen === 'replay' ? inspectedKey : current?.match.id)
  if (action === 'copy') return copyState()
  if (action === 'return-live') {
    if (dialog.open) dialog.close()
    stopPlayback()
    screen = 'game'
    cursor = undefined
    troopSelection = ''
    return render('phase')
  }
  if (action === 'inspect-match') {
    const entry = entries.find(item => item.key === value)
    if (entry) {
      inspected = restore(entry.saved)
      inspectedKey = entry.key
      render()
    }
    return
  }
  if (action === 'open-replay' && inspected) {
    screen = 'replay'
    cursor = 0
    return render('phase')
  }
  if (action === 'resume-match' && inspected) {
    if (inspected.match.id === current?.match.id) {
      screen = 'game'
      return render('phase')
    }
    return changeMatch(resume(inspected))
  }
  if (action === 'export' && inspected && (value === 'json' || value === 'csv' || value === 'md')) return download(inspected, value)
  if (action === 'first') { dialog.close(); stopPlayback(); cursor = 0; troopSelection = ''; return render('phase') }
  if (action === 'previous-turn') { dialog.close(); return goToTurn(-1) }
  if (action === 'next-turn') { dialog.close(); return goToTurn(1) }
  if (action === 'rotate') { perspective = opponent(perspective); return render(button) }
  if (action === 'troop' || action === 'rank-token') {
    const fromDrawer = action === 'rank-token'
    if (fromDrawer) dialog.close()
    hoveredTroop = ''
    troopSelection = troopSelection === value ? '' : value ?? ''
    cardPreview = false
    rememberPrivateView()
    return render(button)
  }
  if (action === 'dismiss-preview') { troopSelection = ''; hoveredTroop = ''; cardPreview = false; rememberPrivateView(); return render() }
  if (action === 'play') {
    if (playing) stopPlayback()
    else { playing = true; turnPlayback() }
    return render(button)
  }
  if (action === 'advance' || action === 'next') return nextBeat()
  if (action === 'previous') {
    const shown = displayed()
    if (!shown) return
    stopPlayback()
    cursor = Math.max(0, shown.index - 1)
    troopSelection = ''
    hoveredTroop = ''
    return render(button)
  }
  if (action === 'latest') { stopPlayback(); cursor = undefined; troopSelection = ''; hoveredTroop = ''; return render('phase') }
  if (!current || screen !== 'game') return
  if (action === 'unlock') {
    const player = nextPlayer(current.game)
    if (!player) return
    current = unlock(current, player)
    revealPrivate(current)
    save()
    return render('phase')
  }
  if (action === 'undo' && current.undoOwner) {
    current = undo(current)
    revealPrivate(current)
    save()
    return render('phase')
  }
  if (!viewer || current.draft?.owner !== viewer) return
  const cards = current.draft.cards
  const index = cards.indexOf(selection)
  if (action === 'select' && value && cards.includes(value)) {
    selection = value
    troopSelection = ''
    hoveredTroop = ''
    cardPreview = true
    rememberPrivateView()
    return render(button)
  }
  if (action === 'commit') {
    clearPrivateView()
    restoreOrdersScroll = undefined
    current = commit(current, viewer, cards)
    conceal()
    save()
    return render('phase')
  }
  if (action === 'up') return updateDraft(reorder(cards, index, index - 1), selection, button)
  if (action === 'down') return updateDraft(reorder(cards, index, index + 1), selection, button)
  if (action === 'queue') {
    const end = cards.findIndex(id => current!.game.cardRegistry[id].name === 'END')
    if (index > end) updateDraft(reorder(cards, index, end), selection, button)
  }
  if (action === 'apply-ids') {
    const input = dialogContent.querySelector<HTMLTextAreaElement>('#order-ids')!
    try {
      const list = input.value.trim()
      if (list.length > 500) throw new Error('The draft is too long')
      const ids: unknown = list.startsWith('[') ? JSON.parse(list) : list.split(/[,\s]+/)
      if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new Error('Expected a list of card IDs')
      updateDraft(ids, ids[0], button)
      dialogContent.querySelector('#ai-error')!.textContent = 'Draft updated. Review the stack before committing.'
    } catch {
      dialogContent.querySelector('#ai-error')!.textContent = 'Include each card ID in your hand exactly once.'
    }
  }
}

document.addEventListener('click', async event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!button || button.disabled || busy || sync()) return
  event.preventDefault()
  if (button.dataset.action === 'resume-match' || button.dataset.action === 'history') busy = true
  try { await handleButton(button) }
  catch { report('That operation could not be completed. The current match has been kept.') }
  finally { busy = false }
})

app.addEventListener('pointerover', event => {
  if (event.pointerType !== 'mouse' || event.buttons || troopSelection) return
  const item = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action="troop"]')
  if (item?.dataset.value && hoveredTroop !== item.dataset.value) {
    hoveredTroop = item.dataset.value
    render()
  }
})

app.addEventListener('scroll', event => {
  if (event.target instanceof Element && event.target.matches('.stack')) rememberPrivateView()
}, true)

document.addEventListener('change', async event => {
  const target = event.target as HTMLInputElement | HTMLSelectElement
  if (target instanceof HTMLSelectElement) {
    if (target.dataset.action === 'jump-turn') { dialog.close(); goToTurn(0, Number(target.value)) }
    if (target.dataset.action === 'speed') { speed = Number(target.value); turnPlayback() }
    return
  }
  const file = target.files?.item(0)
  if (target.id !== 'import-match' || !file || busy) return
  busy = true
  try {
    if (file.size > IMPORT_LIMIT) throw new Error('Import is too large')
    const imported = importMatch(await file.text())
    await writeHistory(imported, true)
    await openHistory(`import:${imported.match.id}`)
    report('Imported match ready for read-only replay.')
  } catch {
    report('This file is invalid, incomplete, incompatible, or could not be saved.')
    target.value = ''
  } finally {
    busy = false
  }
})

function background() {
  rememberPrivateView()
  stopPlayback()
  conceal()
  render()
}
window.addEventListener('pagehide', background)
window.addEventListener('storage', event => { if (event.key === SAVE_KEY || event.key === LEGACY_SAVE_KEY) sync() })
window.addEventListener('pageshow', sync)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') background()
  else sync()
})

try {
  lastSaved = storedMatch()
  current = lastSaved ? load(lastSaved) : newSession(randomSeed())
} catch {
  current = newSession(randomSeed())
  notice = 'Browser storage is unavailable. The match can be played in this tab.'
}
if (current && !lastSaved) save()
render()
