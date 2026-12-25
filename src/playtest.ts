import './style.css'
import './city-ui/city.css'
import './playtest-ui/playtest.css'
import { OWNERS } from './engine/geometry'
import type { Owner } from './engine/geometry'
import { analyzeProgram, gameView, validateProgram } from './p21'
import type { ViewEvent } from './p21'
import { opponent } from './p21/state'
import { forecastTroop, forecastCard } from './p21/forecast'
import { archive, commit, historicalState, IMPORT_LIMIT, newSession, nextPlayer, reorder, restore, resume,
  SAVE_KEY, SAVE_LIMIT, serialize, step, undo, unlock } from './p21/session'
import type { Session } from './p21/session'
import { exportCSV, exportMarkdown, fullMatch, importMatch, matchSummary, publicMatch, statistics, statRows } from './p21/analytics'
import { observableState } from './p21/observer'
import { board, side } from './playtest-ui/board'
import { activationSchedule, forecastDiagnostic, logsAndZones, playbackControls, program, scoreboard, sharedPanel } from './playtest-ui/panels'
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

function load(raw: string | null) {
  if (!raw) return undefined
  try {
    return restore(raw)
  } catch {
    notice = 'This P2.1 save could not be read. Start a new game to continue.'
    return undefined
  }
}

function sync() {
  let raw: string | null
  try {
    raw = localStorage.getItem(SAVE_KEY)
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
  cardPreview = true
  cancelDrag()
  if (dialog.open) dialog.close()
}

function revealPrivate(session: Session) {
  viewer = session.draft!.owner
  perspective = viewer
  selection = session.draft!.cards[1] ?? session.draft!.cards[0]
  troopSelection = ''
  cardPreview = true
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

function render(focus?: 'phase' | 'autoplay' | HTMLButtonElement) {
  const viewport = focus === 'autoplay' ? { x: window.scrollX, y: window.scrollY } : undefined
  const oldBoard = viewport && app.querySelector('.board-wrap')?.getBoundingClientRect()
  // On narrow screens the changing reveal panel can move the board vertically.
  const boardTop = viewport && oldBoard && viewport.y > 0 && oldBoard.bottom > 0 && oldBoard.top < window.innerHeight ?
    oldBoard.top : undefined
  const expanded = new Set([...app.querySelectorAll('details[open]')].map(details => details.id))
  const stackScroll = app.querySelector('.stack')?.scrollTop ?? 0
  const active = document.activeElement instanceof HTMLButtonElement ? document.activeElement : undefined
  const draftInput = app.querySelector<HTMLTextAreaElement>('#order-ids')?.value
  app.dataset.screen = screen
  document.querySelector<HTMLButtonElement>('[data-action="copy"]')!.disabled = screen === 'history' || !current
  if (screen === 'history') {
    renderHistory()
    return
  }

  const state = displayed()
  if (!state) {
    app.innerHTML = `<section class="panel history-panel"><h2>Saved match unavailable</h2>
      <p class="storage-notice" role="status"></p><button class="primary" data-action="new">New P2.1 Game</button></section>`
    report(notice)
    return
  }
  const { session, game, view, index, replaying, events } = state
  const player = nextPlayer(game)
  const privateOwner = !replaying && player === viewer && session.draft?.owner === viewer ? viewer : undefined
  const privateHand = privateOwner ? game.players[privateOwner].hand.map(id => game.cardRegistry[id]) : undefined
  const draft = privateOwner && session.draft
  const selected = draft && analyzeProgram(draft.cards.map(id => game.cardRegistry[id]), game.players[draft.owner].resources)
    .rows.find(row => row.card.id === selection)
  const selectedUnit = view.board.find(({ token }) => token.id === troopSelection)
  const lane = selected && selected.card.action.kind === 'SIGNAL' && selected.card.action.signal !== 'END' ?
    selected.card.action.signal : selected ? selected.lane : undefined
  const preview = selected && !selected.reserved && cardPreview && !troopSelection ? forecastCard(game, selected.card, lane) : undefined
  const forecast = selectedUnit ? forecastTroop(game, selectedUnit.token, selectedUnit.cell) :
    preview && 'forecast' in preview ? preview.forecast : undefined
  const undoable = !replaying && !!session.undoOwner
  const playback = !player || replaying ? playbackControls(index, session.frames.length, playing, speed,
    screen === 'replay', [...new Set(session.frames.map(frame => frame.turn))], game.turn, game.phase === 'FINISHED') : undefined
  const showRanks = view.phase === 'RESOLUTION' || view.phase === 'FINISHED'
  app.innerHTML = `${scoreboard(view, Boolean(player))}
    <p class="storage-notice" role="status" hidden></p>
    ${screen === 'replay' ? '<div class="history-toolbar"><button data-action="history">← Match History</button><button data-action="return-live">Return to game</button></div>' : ''}
    ${screen === 'game' && cursor !== undefined ? '<p class="playback-status" role="status">Reviewing a historical beat. The live game is paused.</p>' : ''}
    <div class="game-grid ${privateHand ? 'programming' : ''}">
      ${board(view, { events, perspective, forecast, lane, highlighted: troopSelection, showRanks, canRotate: !privateOwner && (!player || replaying) })}
      <div class="command-column">
        ${privateOwner && privateHand && draft ?
          program(privateOwner, privateHand, draft.cards, selection, game.players[privateOwner].resources,
            expanded.has('ai-playtest'), preview && 'reason' in preview ? forecastDiagnostic(preview, view) : undefined) :
          sharedPanel(view, player, events, { undo: undoable, history: replaying, playback, concealed: undoable })}
        ${showRanks ? activationSchedule(view, events, troopSelection) : ''}
        ${game.result && screen === 'game' ? '<button data-action="history" data-testid="export-match">Match statistics &amp; export</button>' : ''}
        ${logsAndZones(view, expanded)}
      </div>
    </div>`
  report(notice)
  if (draftInput !== undefined && app.querySelector('#order-ids')) app.querySelector<HTMLTextAreaElement>('#order-ids')!.value = draftInput
  const stack = app.querySelector('.stack')
  if (stack) stack.scrollTop = stackScroll
  if (focus === 'phase') {
    app.querySelector<HTMLElement>('#phase-title')?.focus({ preventScroll: true })
    if (app.getBoundingClientRect().top < 0) app.scrollIntoView({ block: 'start' })
  } else {
    const original = focus === 'autoplay' ? active : focus ?? active
    if (original) {
      const equivalent = [...app.querySelectorAll<HTMLButtonElement>('button[data-action]')].find(button =>
        !button.disabled && button.dataset.action === original.dataset.action && button.dataset.value === original.dataset.value)
      equivalent?.focus({ preventScroll: true })
    }
    if (focus instanceof HTMLButtonElement && ['up', 'down', 'queue'].includes(focus.dataset.action ?? '')) {
      app.querySelector('.order-card[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
    }
  }
  if (viewport) {
    const newBoard = app.querySelector('.board-wrap')?.getBoundingClientRect()
    // Preserve the player's current reading position; anchor a visible board across rerenders.
    window.scrollTo(viewport.x, boardTop !== undefined && newBoard ?
      window.scrollY + newBoard.top - boardTop : viewport.y)
  }
  if ((focus === 'phase' || focus === 'autoplay') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) animatePaths(events)
}

function animatePaths(events: ViewEvent[]) {
  if (!events.some(event => event.type === 'MOVE' || event.type === 'PUSH')) return
  for (const unit of app.querySelectorAll<HTMLElement>('.unit-position[data-path]')) {
    const shifts = unit.dataset.path!.split(' ').map(point => {
      const [x, y] = point.split(',').map(Number)
      return { transform: `translate(${x * 100}%, ${y * 100}%)` }
    })
    unit.animate(shifts, { duration: Math.min(720, 115 * shifts.length), easing: 'ease-out' })
  }
}

function updateDraft(cards: string[], selectedId: string, focus?: HTMLButtonElement) {
  if (!current?.draft || current.draft.owner !== viewer) return
  validateProgram(current.game.players[viewer].hand, cards)
  current = { ...current, draft: { owner: viewer, cards } }
  selection = selectedId
  troopSelection = ''
  cardPreview = true
  save()
  render(focus)
}

const cancelDrag = enableReordering(app, (id, destination) => {
  if (sync() || !current?.draft) return
  updateDraft(reorder(current.draft.cards, current.draft.cards.indexOf(id), destination), id)
})

function displayDialog(content: string) {
  dialogContent.innerHTML = content
  dialog.returnValue = ''
  dialog.showModal()
}

function turnPlayback() {
  window.clearTimeout(playbackTimer)
  if (!playing) return
  playbackTimer = window.setTimeout(() => {
    if (sync()) return
    nextBeat(true)
    if (playing) turnPlayback()
  }, 850 / speed)
}

function nextBeat(autoplay = false) {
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
  render(autoplay ? 'autoplay' : 'phase')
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
  if (dialog.returnValue !== 'new' || busy) return
  busy = true
  try { await changeMatch(newSession(randomSeed())) }
  finally { busy = false }
})

async function handleButton(button: HTMLButtonElement) {
  const { action, value } = button.dataset
  if (action === 'rules') {
    displayDialog(`<h2 id="dialog-title">How to play</h2><ol class="rules-list">
      <li>Place a lane Signal before a Deploy, Command or Construct. Draw Card is global. END conceals the rest of your draft.</li>
      <li>Cities and Oil Rigs each produce 1 Resource at turn start. Draw Card and Oil Rig return the next turn. You can commit above your budget.</li>
      <li>After orders, each surviving scheduled Troop activates once. A Clash compares printed Power. Surprise gives the moving Troop +1 for that comparison.</li>
      <li>A Troop attacks one City-space layer on its terminal row. During orders, only a qualifying Push or forward Land Command grants this attack.</li>
      <li>Destroy all three enemy Cities to win. Simultaneous attacks on both exposed final Cities destroy the attackers and preserve both Cities.</li></ol>
      <p class="muted">Borders separate lanes. Barriers form the snake routes. Walls mark the end rows. Boundaries are the sides of the board.</p>
      <p><a href="./rules-p2-1.json">Machine-readable rules</a></p>
      <button class="primary" value="close">Close</button>`)
    return
  }
  if (action === 'new') {
    displayDialog(`<h2 id="dialog-title">Start a new P2.1 game?</h2>
      <p class="muted">The current match will be saved in Match History.</p>
      <div class="dialog-actions"><button value="cancel" autofocus>Cancel</button><button class="primary" value="new">New P2.1 Game</button></div>`)
    return
  }
  if (action === 'history') return openHistory(screen === 'replay' ? inspectedKey : current?.match.id)
  if (action === 'copy') return copyState()
  if (action === 'return-live') {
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
  if (action === 'first') { stopPlayback(); cursor = 0; troopSelection = ''; return render('phase') }
  if (action === 'previous-turn') return goToTurn(-1)
  if (action === 'next-turn') return goToTurn(1)
  if (action === 'rotate') { perspective = opponent(perspective); return render(button) }
  if (action === 'troop' || action === 'rank-token') {
    troopSelection = troopSelection === value ? '' : value ?? ''
    cardPreview = false
    return render(button)
  }
  if (action === 'dismiss-preview') { troopSelection = ''; cardPreview = false; return render() }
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
    return render('phase')
  }
  if (action === 'latest') { stopPlayback(); cursor = undefined; troopSelection = ''; return render('phase') }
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
    cardPreview = true
    return render(button)
  }
  if (action === 'commit') {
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
    const input = app.querySelector<HTMLTextAreaElement>('#order-ids')!
    try {
      const list = input.value.trim()
      if (list.length > 500) throw new Error('The draft is too long')
      const ids: unknown = list.startsWith('[') ? JSON.parse(list) : list.split(/[,\s]+/)
      if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new Error('Expected a list of card IDs')
      updateDraft(ids, ids[0], button)
      app.querySelector('#ai-error')!.textContent = 'Draft updated. Review the stack before committing.'
    } catch {
      app.querySelector('#ai-error')!.textContent = 'Include each card ID in your hand exactly once.'
    }
  }
}

document.addEventListener('click', async event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!button || button.disabled || busy || sync()) return
  if (button.dataset.action === 'resume-match' || button.dataset.action === 'history') busy = true
  try { await handleButton(button) }
  catch { report('That operation could not be completed. The current match has been kept.') }
  finally { busy = false }
})

app.addEventListener('pointerover', event => {
  if (event.pointerType !== 'mouse' || event.buttons) return
  const item = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action="troop"], [data-action="rank-token"]')
  if (item?.dataset.value && troopSelection !== item.dataset.value) {
    troopSelection = item.dataset.value
    render()
  }
})

app.addEventListener('change', async event => {
  const target = event.target as HTMLInputElement | HTMLSelectElement
  if (target instanceof HTMLSelectElement) {
    if (target.dataset.action === 'jump-turn') goToTurn(0, Number(target.value))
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
  stopPlayback()
  conceal()
  render()
}
window.addEventListener('pagehide', background)
window.addEventListener('storage', event => { if (event.key === SAVE_KEY) sync() })
window.addEventListener('pageshow', sync)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') background()
  else sync()
})

try {
  lastSaved = localStorage.getItem(SAVE_KEY)
  current = lastSaved ? load(lastSaved) : newSession(randomSeed())
} catch {
  current = newSession(randomSeed())
  notice = 'Browser storage is unavailable. The match can be played in this tab.'
}
if (current && !lastSaved) save()
render()
