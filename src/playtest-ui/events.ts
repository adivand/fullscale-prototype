import { describeWrap } from '../p21/analytics'
import { side } from './board'
import type { View, ViewEvent } from '../p21'

const failure = {
  RESOURCES: 'insufficient Resources', NO_LANE: 'no lane Signal', NO_TROOP: 'no friendly Troop in the lane',
  OFF_BOARD: 'move would leave the board',
}
export function describeEvents(view: View, events: ViewEvent[]): string[] {
  const cards = new Map(view.log.flatMap(event => event.type === 'ACTION_REVEAL' && 'card' in event ?
    [[event.cardId, event.card] as const] : []))
  const token = (id: string) => {
    const asset = view.tokens[id]
    return asset ? `${side(asset.owner)} ${asset.name}` : 'Troop'
  }
  return events.flatMap(event => {
    switch (event.type) {
      case 'COMMIT': return `${side(event.owner)} sealed orders`
      case 'SIGNAL_NOTE': return `${side(event.owner)} noted L${event.lane}`
      case 'END': return `${side(event.owner)} revealed END`
      case 'ACTION_REVEAL': return `Beat ${event.beat} · ${side(event.owner)} ${cards.get(event.cardId)?.name ?? 'Action'}${event.lane ? ` → L${event.lane}` : ''}`
      case 'PLAY_FAIL': {
        const movement = event.movement
        const location = movement ? ` · ${token(movement.tokenId)} (${movement.origin.x}, ${movement.origin.y}) → (${movement.destination.x}, ${movement.destination.y})` : ''
        return `${side(event.owner)} ${cards.get(event.cardId)?.name ?? 'Action'} failed · ${failure[event.reason]}${location}`
      }
      case 'RESOURCE_PRODUCE': return `${side(event.owner)} produced ${event.amount} Resources for turn ${event.turn}`
      case 'RESOURCE_PAY': return `${side(event.owner)} paid ${event.amount} R`
      case 'STAGE': return `${side(event.owner)} staged ${cards.get(event.cardId)?.name ?? 'Action'} · returns turn ${event.returnTurn}`
      case 'CONSTRUCT': return `Oil Rig constructed · ${event.slot.replace(':', ' L')}`
      case 'DEPLOY': return `${token(event.tokenId)} deployed`
      case 'ACTIVATE': return `Rank ${event.rank} · ${token(event.tokenId)} activated`
      case 'ACTIVATE_SKIPPED': return `Rank ${event.rank} · ${token(event.tokenId)} skipped`
      case 'MOVE': return event.wrap ? describeWrap(token(event.tokenId), event.wrap) : `${token(event.tokenId)} moved to (${event.destination.x}, ${event.destination.y})`
      case 'CLASH': return `Clash · ${event.tokenIds.map((id, index) => `${token(id)} P${event.powers[index]}`).join(' vs ')}`
      case 'SURPRISE': return `Surprise · ${token(event.attacker)} P${event.attackerPower} attacked ${token(event.defender)} P${event.defenderPower}${event.destroyed.length === 2 ? ' · both destroyed' : ''}`
      case 'PUSH': return `Push · ${token(event.tokenId)} advanced to (${event.to.x}, ${event.to.y})`
      case 'BLOCKED': return `${token(event.tokenId)} blocked`
      case 'CITY_ATTACK': return `${token(event.tokenId)} attacked ${event.slot.replace(':', ' L')}`
      case 'ATTACK_EMPTY': return `Empty slot · ${event.slot.replace(':', ' L')}`
      case 'CITY_DESTROY': return `City destroyed · ${event.slot.replace(':', ' L')}`
      case 'INFRA_DESTROY': return `Oil Rig destroyed · ${event.slot.replace(':', ' L')}`
      case 'TOKEN_OOC': return `${token(event.tokenId)} went Out of Commission`
      case 'MUTUAL_FINAL_DEFENSE': return 'Mutual final defense · both Cities survive and both attackers go Out of Commission'
      case 'DEFERRED_ATTACK_PAIRING': return 'Multiple terminal attacks · one layer per hit'
      case 'ATTACK_DEFERRED': return `Final City attack deferred · ${event.slot.replace(':', ' L')}`
      case 'CLEANUP': return `Turn ${event.turn} complete`
      case 'WIN': return `${side(event.owner)} wins`
      default: return []
    }
  })
}
