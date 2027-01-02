export type SkillEffect = 'flame-slash' | 'blazing-edge' | 'wind-step' | 'frost-burst' | 'void-spiral'

export interface CombatSkill {
  key: string
  icon: string
  name: string
  sprite: number
  cooldown: number
  damage: number
  style: 'melee' | 'ranged'
  range: number
  castTime: number
  effect: Exclude<SkillEffect, 'void-spiral'>
  targeting?: 'area'
  areaRadius?: number
}

const combatSkills: readonly CombatSkill[] = [
  { key: '1', icon: '✦', name: 'Solar Slash', sprite: 1, cooldown: 3, damage: 32, style: 'melee', range: 2.8, castTime: 0.35, effect: 'flame-slash' },
  { key: '2', icon: '◈', name: 'Arc Pulse', sprite: 2, cooldown: 4, damage: 40, style: 'ranged', range: 40, castTime: 0.8, effect: 'blazing-edge' },
  { key: '3', icon: '⬟', name: 'Nova Guard', sprite: 3, cooldown: 6, damage: 28, style: 'melee', range: 2.8, castTime: 0.55, effect: 'wind-step' },
  { key: '4', icon: '❋', name: 'Skystep', sprite: 4, cooldown: 5, damage: 36, style: 'melee', range: 2.8, castTime: 0.4, effect: 'frost-burst' },
  { key: '5', icon: '✧', name: 'Starfall', sprite: 5, cooldown: 8, damage: 54, style: 'ranged', range: 40, castTime: 1.2, effect: 'flame-slash', targeting: 'area', areaRadius: 5.5 },
  { key: '6', icon: '⚔', name: 'Crosswind', sprite: 6, cooldown: 5, damage: 46, style: 'melee', range: 2.8, castTime: 0.45, effect: 'frost-burst' },
  { key: '7', icon: '◉', name: 'Focus', sprite: 7, cooldown: 10, damage: 42, style: 'ranged', range: 40, castTime: 0.7, effect: 'wind-step' },
]

export default combatSkills
