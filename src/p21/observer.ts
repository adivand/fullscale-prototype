import { HEIGHT, LANES, WIDTH } from '../engine/geometry'
import type { Owner } from '../engine/geometry'
import { analyzeProgram, gameView, RULES_VERSION } from './index'
import { forecastCard, forecastTroop } from './forecast'
import { nextPlayer } from './session'
import type { Session } from './session'

export function observableState(session: Session, viewer: Owner | undefined, actions: string[]) {
  const { game, match, draft } = session
  const owner = viewer && nextPlayer(game) === viewer && draft?.owner === viewer ? viewer : undefined
  const view = gameView(game, owner)
  const hand = owner ? view.players[owner].hand ?? [] : []
  const order = owner ? draft?.cards ?? [] : []
  const plan = owner ? analyzeProgram(order.map(id => game.cardRegistry[id]), game.players[owner].resources) : undefined
  return {
    rulesVersion: game.version, gameVersion: match.gameVersion,
    geometry: { width: WIDTH, height: HEIGHT, lateralWrap: game.version === RULES_VERSION },
    matchId: match.id, currentPlayer: owner ?? null,
    turn: view.turn, phase: view.phase, beat: view.beat, activationRank: view.rank,
    resources: { WEST: view.players.WEST.resources, EAST: view.players.EAST.resources },
    availableCards: hand, draft: order, estimatedCost: plan?.estimate ?? null,
    legalActions: hand.map(card => ({
      cardId: card.id, canProgram: true,
      currentEffects: card.action.kind === 'COMMAND' || card.action.kind === 'CONSTRUCT' || card.action.kind === 'DEPLOY' ?
        LANES.map(lane => ({ lane, effect: forecastCard(game, card, lane) })) : forecastCard(game, card),
    })),
    staging: { WEST: view.players.WEST.staging, EAST: view.players.EAST.staging },
    board: view.board, citySlots: view.citySlots, activationOrder: view.activationOrder,
    movementForecasts: view.board.map(({ token, cell }) => forecastTroop(game, token, cell)),
    publicEvents: view.log.filter(event => !('privateTo' in event)).map((event, index) => ({ ...event, id: index + 1 })), availableUIActions: actions,
  }
}
