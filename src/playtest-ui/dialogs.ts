export function dialogPage(title: string, body: string) {
  return `<header class="drawer-heading"><h2 id="dialog-title" tabindex="-1">${title}</h2>
    <button value="close" aria-label="Close">Close</button></header>${body}`
}

export function gameMenu(privateHand: boolean, hasGame: boolean, replay: boolean, canCopy: boolean) {
  return dialogPage('Game menu', `<div class="menu-groups">
    <section><h3>Game</h3>
      <button type="button" data-action="new">New P2.2.1 Game</button>
      <button type="button" data-action="reset" ${hasGame ? '' : 'disabled'}>Reset match</button>
      <button type="button" data-action="history" data-testid="match-history">Match History</button>
      ${replay ? '<button type="button" data-action="return-live">Return to game</button>' : ''}
    </section>
    <section><h3>Reference</h3>
      <button type="button" data-action="rules">Game rules &amp; board legend</button>
      <button type="button" data-action="reference">Card reference</button>
      <button type="button" data-action="zones">Player information</button>
      ${!privateHand ? '' : '<button type="button" data-action="events">Event history</button>'}
    </section>
    <section><h3>Tools</h3>
      <button type="button" data-action="copy" data-testid="copy-game-state" ${canCopy ? '' : 'disabled'}>Copy Game State</button>
      ${privateHand ? '<button type="button" data-action="ai">AI Playtest Mode</button>' : ''}
    </section>
    <section><h3>Previous versions</h3>
      <a href="./p2.html">P2.0 City Siege</a><a href="./p1.html">P1.0 Prototype</a>
    </section>
  </div>`)
}

export function aiPanel() {
  return dialogPage('AI Playtest Mode', `<section id="ai-playtest">
    <label for="order-ids">Card IDs in order, including END and every card in hand</label>
    <textarea id="order-ids" rows="3" spellcheck="false" placeholder="Paste a JSON array or line-separated IDs"></textarea>
    <button type="button" data-action="apply-ids">Review draft</button><p id="ai-error" role="status"></p>
  </section>`)
}
