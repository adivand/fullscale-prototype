import type { Lane, Military, Owner } from '../engine/geometry'

type Paid = { cost: number; tw: number }
export type Direction = 'NORTH' | 'SOUTH'
export type TroopSpec = { name: string; type: Military; level: 1; power: number }
export type Action =
  | { kind: 'SIGNAL'; signal: Lane | 'END'; cost: 0 }
  | (Paid & { kind: 'COMMAND'; direction: Direction })
  | (Paid & { kind: 'DEPLOY'; troop: TroopSpec })
  | (Paid & { kind: 'INSTRUCTION'; effect: 'DRAW_CARD' })
  | (Paid & { kind: 'CONSTRUCT'; infrastructure: 'OIL_RIG' })

export const ACTIONS = {
  L1: { kind: 'SIGNAL', signal: 1, cost: 0 },
  L2: { kind: 'SIGNAL', signal: 2, cost: 0 },
  L3: { kind: 'SIGNAL', signal: 3, cost: 0 },
  END: { kind: 'SIGNAL', signal: 'END', cost: 0 },
  'Draw Card': { kind: 'INSTRUCTION', effect: 'DRAW_CARD', cost: 1, tw: 0 },
  'Oil Rig Construct': { kind: 'CONSTRUCT', infrastructure: 'OIL_RIG', cost: 2, tw: 0 },
  'Infantry Deploy': { kind: 'DEPLOY', troop: { name: 'Infantry', type: 'LAND', level: 1, power: 2 }, cost: 1, tw: 0 },
  'Patrol Boat Deploy': { kind: 'DEPLOY', troop: { name: 'Patrol Boat', type: 'SEA', level: 1, power: 2 }, cost: 2, tw: 1 },
  'Aircraft Deploy': { kind: 'DEPLOY', troop: { name: 'Aircraft', type: 'AIR', level: 1, power: 3 }, cost: 3, tw: 2 },
  'Command NORTH': { kind: 'COMMAND', direction: 'NORTH', cost: 1, tw: 0 },
  'Command SOUTH': { kind: 'COMMAND', direction: 'SOUTH', cost: 1, tw: 0 },
} as const satisfies Record<string, Action>

export type Card = { id: string; owner: Owner; name: keyof typeof ACTIONS; action: Action }
export type Token = { id: string; owner: Owner } & (
  | ({ kind: 'TROOP' } & TroopSpec)
  | { kind: 'CITY'; name: 'City'; production: 1 }
  | { kind: 'INFRASTRUCTURE'; name: 'Oil Rig'; production: 1 }
)
export type Troop = Extract<Token, { kind: 'TROOP' }>

export const OPENING = ['L1', 'L2', 'L3', 'END', 'Draw Card', 'Oil Rig Construct', 'Infantry Deploy', 'Command SOUTH'] as const
export const SUPPLY = [
  'Infantry Deploy', 'Infantry Deploy', 'Infantry Deploy', 'Patrol Boat Deploy', 'Patrol Boat Deploy',
  'Aircraft Deploy', 'Aircraft Deploy', 'Command NORTH', 'Command NORTH', 'Command SOUTH',
] as const
