import { useState } from 'react'
import combatSkills from '../combatSkills'

type SkillCategory = 'Attack' | 'Magic' | 'Support' | 'Defense' | 'Special'

interface SkillNode {
  id: string
  name: string
  category: SkillCategory
  sprite: number
  icon: string
  x: number
  y: number
  maxLevel: number
  startingLevel: number
  locked?: boolean
  type: string
  description: string
  stats: [string, string][]
}

interface SkillTreePanelProps {
  open: boolean
  characterLevel: number
  onClose: () => void
  onAssignSkill: (skill: SkillBarAssignment) => void
  onSkillDragChange: (skill: SkillBarAssignment | null) => void
}

export interface SkillBarAssignment {
  sprite: number
  name: string
  icon: string
}

const categories: { name: SkillCategory; icon: string }[] = [
  { name: 'Attack', icon: '⚔' },
  { name: 'Magic', icon: '✧' },
  { name: 'Support', icon: '✦' },
  { name: 'Defense', icon: '⬡' },
  { name: 'Special', icon: '✺' },
]

const modes = ['Skill Tree', 'Passive', 'Mastery'] as const

const skillNodes: SkillNode[] = [
  {
    id: 'flame-slash',
    name: 'Flame Slash',
    category: 'Attack',
    sprite: 1,
    icon: '✦',
    x: 50,
    y: 50,
    maxLevel: 10,
    startingLevel: 1,
    type: 'Active Skill',
    description: 'Perform a swift slash that sends a wave of fire through nearby enemies.',
    stats: [['Damage', '180% ATK'], ['Cooldown', '8 sec'], ['Range', '5 m']],
  },
  {
    id: 'blazing-edge',
    name: 'Blazing Edge',
    category: 'Attack',
    sprite: 2,
    icon: '⚔',
    x: 50,
    y: 15,
    maxLevel: 5,
    startingLevel: 2,
    type: 'Attack Skill',
    description: 'Empower the next strike with a burning blade.',
    stats: [['Damage', '125% ATK'], ['Cooldown', '6 sec'], ['Range', '4 m']],
  },
  {
    id: 'wind-step',
    name: 'Wind Step',
    category: 'Support',
    sprite: 3,
    icon: '➤',
    x: 29,
    y: 29,
    maxLevel: 5,
    startingLevel: 1,
    type: 'Movement Skill',
    description: 'Dash forward with a quick burst of movement.',
    stats: [['Distance', '6 m'], ['Cooldown', '12 sec'], ['Duration', '0.5 sec']],
  },
  {
    id: 'frost-burst',
    name: 'Frost Burst',
    category: 'Magic',
    sprite: 4,
    icon: '❋',
    x: 71,
    y: 29,
    maxLevel: 5,
    startingLevel: 1,
    type: 'Magic Skill',
    description: 'Release a burst of cold energy around your target.',
    stats: [['Damage', '110% ATK'], ['Cooldown', '10 sec'], ['Range', '8 m']],
  },
  {
    id: 'solar-arc',
    name: 'Solar Arc',
    category: 'Attack',
    sprite: 5,
    icon: '✧',
    x: 28,
    y: 50,
    maxLevel: 10,
    startingLevel: 0,
    type: 'Active Skill',
    description: 'Sweep a broad arc of light across enemies in front of you.',
    stats: [['Damage', '95% ATK'], ['Cooldown', '5 sec'], ['Range', '4 m']],
  },
  {
    id: 'void-spiral',
    name: 'Void Spiral',
    category: 'Magic',
    sprite: 6,
    icon: '◈',
    x: 72,
    y: 50,
    maxLevel: 10,
    startingLevel: 0,
    type: 'Magic Skill',
    description: 'Gather energy into a spinning projectile that tracks nearby foes.',
    stats: [['Damage', '140% ATK'], ['Cooldown', '9 sec'], ['Range', '10 m']],
  },
  {
    id: 'shadow-pounce',
    name: 'Shadow Pounce',
    category: 'Special',
    sprite: 7,
    icon: '◉',
    x: 29,
    y: 71,
    maxLevel: 5,
    startingLevel: 0,
    type: 'Special Skill',
    description: 'Leap toward a foe and strike from the shadows.',
    stats: [['Damage', '160% ATK'], ['Cooldown', '14 sec'], ['Range', '7 m']],
  },
  {
    id: 'aqua-vortex',
    name: 'Aqua Vortex',
    category: 'Defense',
    sprite: 8,
    icon: '⬟',
    x: 71,
    y: 71,
    maxLevel: 5,
    startingLevel: 0,
    type: 'Guard Skill',
    description: 'Create a protective current that reduces incoming damage.',
    stats: [['Damage Reduction', '15%'], ['Cooldown', '18 sec'], ['Duration', '4 sec']],
  },
  {
    id: 'dawn-breaker',
    name: 'Dawn Breaker',
    category: 'Support',
    sprite: 1,
    icon: '✺',
    x: 50,
    y: 86,
    maxLevel: 1,
    startingLevel: 0,
    type: 'Ultimate Skill',
    description: 'Unleash a powerful burst of energy when your focus is full.',
    stats: [['Damage', '420% ATK'], ['Cooldown', '60 sec'], ['Range', '9 m']],
  },
]

const passiveNodes: SkillNode[] = [
  { id: 'iron-will', name: 'Iron Will', category: 'Defense', sprite: 8, icon: '⬟', x: 50, y: 50, maxLevel: 5, startingLevel: 1, type: 'Passive Skill', description: 'Increase your resistance to incoming attacks.', stats: [['Defense', '+8%'], ['Health', '+4%']] },
  { id: 'battle-focus', name: 'Battle Focus', category: 'Attack', sprite: 1, icon: '✦', x: 50, y: 15, maxLevel: 5, startingLevel: 0, type: 'Passive Skill', description: 'Improve your accuracy and critical strike chance.', stats: [['Accuracy', '+6%'], ['Critical Chance', '+2%']] },
  { id: 'arcane-control', name: 'Arcane Control', category: 'Magic', sprite: 4, icon: '❋', x: 71, y: 29, maxLevel: 5, startingLevel: 0, type: 'Passive Skill', description: 'Control your energy more efficiently.', stats: [['Energy', '+10%'], ['Recovery', '+3%']] },
  { id: 'flowing-step', name: 'Flowing Step', category: 'Support', sprite: 3, icon: '➤', x: 29, y: 71, maxLevel: 5, startingLevel: 0, type: 'Passive Skill', description: 'Move more quickly after leaving combat.', stats: [['Movement Speed', '+5%'], ['Duration', '3 sec']] },
  { id: 'starborn-heart', name: 'Starborn Heart', category: 'Special', sprite: 5, icon: '✧', x: 50, y: 86, maxLevel: 3, startingLevel: 0, type: 'Passive Skill', description: 'Recover a small amount of energy when you defeat an enemy.', stats: [['Energy Restored', '2%'], ['Cooldown', '10 sec']] },
]

const masteryNodes: SkillNode[] = [
  { id: 'blade-mastery', name: 'Blade Mastery', category: 'Attack', sprite: 2, icon: '⚔', x: 50, y: 50, maxLevel: 10, startingLevel: 1, type: 'Weapon Mastery', description: 'Practice with blades to improve your weapon damage.', stats: [['Blade Damage', '+5%'], ['Attack Speed', '+2%']] },
  { id: 'flame-discipline', name: 'Flame Discipline', category: 'Magic', sprite: 1, icon: '✦', x: 50, y: 15, maxLevel: 5, startingLevel: 0, type: 'Elemental Mastery', description: 'Increase the strength of your fire abilities.', stats: [['Fire Damage', '+4%'], ['Burn Duration', '+1 sec']] },
  { id: 'menders-path', name: "Mender's Path", category: 'Support', sprite: 3, icon: '✧', x: 29, y: 29, maxLevel: 5, startingLevel: 0, type: 'Support Mastery', description: 'Strengthen supportive effects and recovery skills.', stats: [['Recovery', '+5%'], ['Support Power', '+3%']] },
  { id: 'bulwark-form', name: 'Bulwark Form', category: 'Defense', sprite: 8, icon: '⬟', x: 71, y: 29, maxLevel: 5, startingLevel: 0, type: 'Defense Mastery', description: 'Train to withstand stronger enemy attacks.', stats: [['Armor', '+6%'], ['Guard Strength', '+4%']] },
  { id: 'astral-resonance', name: 'Astral Resonance', category: 'Special', sprite: 6, icon: '◈', x: 50, y: 86, maxLevel: 3, startingLevel: 0, type: 'Special Mastery', description: 'Attune your skills to the energy of the stars.', stats: [['Skill Power', '+7%'], ['Energy Cost', '-3%']] },
]

const lockedNodes: SkillNode[] = [
  { id: 'locked-left-top', name: 'Ember Chain', category: 'Attack', sprite: 2, icon: '⚔', x: 12, y: 39, maxLevel: 5, startingLevel: 0, locked: true, type: 'Locked Skill', description: 'Unlock this technique by progressing through the attack tree.', stats: [['Requirement', 'Attack Rank 2']] },
  { id: 'locked-right-top', name: 'Astral Ward', category: 'Defense', sprite: 4, icon: '⬡', x: 88, y: 39, maxLevel: 5, startingLevel: 0, locked: true, type: 'Locked Skill', description: 'Unlock this technique by progressing through the defense tree.', stats: [['Requirement', 'Defense Rank 2']] },
  { id: 'locked-left-bottom', name: 'Nightfall', category: 'Magic', sprite: 6, icon: '◈', x: 12, y: 61, maxLevel: 5, startingLevel: 0, locked: true, type: 'Locked Skill', description: 'Unlock this technique by progressing through the magic tree.', stats: [['Requirement', 'Magic Rank 2']] },
  { id: 'locked-right-bottom', name: 'Renewal', category: 'Support', sprite: 3, icon: '✦', x: 88, y: 61, maxLevel: 5, startingLevel: 0, locked: true, type: 'Locked Skill', description: 'Unlock this technique by progressing through the support tree.', stats: [['Requirement', 'Support Rank 2']] },
  { id: 'locked-lower-left', name: 'Phantom Rush', category: 'Special', sprite: 7, icon: '◉', x: 34, y: 89, maxLevel: 5, startingLevel: 0, locked: true, type: 'Locked Skill', description: 'Unlock this technique by progressing through the special tree.', stats: [['Requirement', 'Special Rank 2']] },
  { id: 'locked-lower-right', name: 'Celestial Burst', category: 'Special', sprite: 5, icon: '✧', x: 66, y: 89, maxLevel: 5, startingLevel: 0, locked: true, type: 'Locked Skill', description: 'Unlock this technique by progressing through the special tree.', stats: [['Requirement', 'Special Rank 3']] },
]

const allSkillNodes = [...skillNodes, ...lockedNodes]
const modeSkills: Record<(typeof modes)[number], SkillNode[]> = {
  'Skill Tree': allSkillNodes,
  Passive: passiveNodes,
  Mastery: masteryNodes,
}
const initialLevels = [...allSkillNodes, ...passiveNodes, ...masteryNodes].reduce<Record<string, number>>((result, node) => {
  result[node.id] = node.startingLevel
  return result
}, {})

export default function SkillTreePanel({ open, characterLevel, onClose, onAssignSkill, onSkillDragChange }: SkillTreePanelProps) {
  const startingPoints = Math.max(1, Math.floor(characterLevel / 6))
  const [activeCategory, setActiveCategory] = useState<SkillCategory>('Attack')
  const [activeMode, setActiveMode] = useState<(typeof modes)[number]>('Skill Tree')
  const [selectedId, setSelectedId] = useState('flame-slash')
  const [skillPoints, setSkillPoints] = useState(startingPoints)
  const [levels, setLevels] = useState<Record<string, number>>(initialLevels)
  const [applied, setApplied] = useState(false)
  const [isDraggingSkill, setIsDraggingSkill] = useState(false)
  const currentNodes = modeSkills[activeMode]
  const selectedSkill = currentNodes.find((node) => node.id === selectedId) ?? currentNodes[0]
  const selectedLevel = levels[selectedSkill.id] ?? 0
  const canLearn = !selectedSkill.locked && selectedLevel < selectedSkill.maxLevel && skillPoints > 0
  const canAssign = activeMode === 'Skill Tree'
    && !selectedSkill.locked
    && selectedLevel > 0
    && combatSkills.some((skill) => skill.sprite === selectedSkill.sprite)

  const learnNextLevel = () => {
    if (!canLearn) return
    setLevels((current) => ({ ...current, [selectedSkill.id]: (current[selectedSkill.id] ?? 0) + 1 }))
    setSkillPoints((current) => current - 1)
    setApplied(false)
  }

  const resetSkills = () => {
    setLevels(initialLevels)
    setSkillPoints(startingPoints)
    setApplied(false)
  }

  return (
    <div className={`skill-tree-overlay${open ? ' is-open' : ''}${isDraggingSkill ? ' is-dragging' : ''}`} aria-hidden={!open}>
      <button className="skill-tree-backdrop" type="button" aria-label="Close skills" onClick={onClose} tabIndex={open ? 0 : -1} />
      <section className="skill-tree-panel" role="dialog" aria-modal="true" aria-label="Skills" aria-hidden={!open}>
        <header className="skill-tree-header">
          <div className="skill-tree-title"><span>✦</span><strong>SKILLS</strong></div>
          <nav className="skill-category-tabs" aria-label="Skill categories">
            {categories.map(({ name, icon }) => (
              <button
                type="button"
                key={name}
                className={activeCategory === name ? 'active' : ''}
                aria-pressed={activeCategory === name}
                onClick={() => {
                  setActiveCategory(name)
                  const firstSkill = currentNodes.find((node) => node.category === name && !node.locked)
                  if (firstSkill) setSelectedId(firstSkill.id)
                }}
              >
                <span>{icon}</span><small>{name}</small>
              </button>
            ))}
          </nav>
          <button className="skill-tree-close" type="button" aria-label="Close skills" onClick={onClose}>×</button>
        </header>

        <div className="skill-tree-body">
          <nav className="skill-tree-sidebar" aria-label="Skill views">
            {modes.map((mode, index) => (
              <button
                type="button"
                key={mode}
                className={activeMode === mode ? 'active' : ''}
                aria-pressed={activeMode === mode}
                onClick={() => {
                  setActiveMode(mode)
                  const firstNode = modeSkills[mode][0]
                  if (firstNode) {
                    setActiveCategory(firstNode.category)
                    setSelectedId(firstNode.id)
                  }
                }}
              >
                <span>{['✦', '⬡', '♛'][index]}</span>{mode}
              </button>
            ))}
          </nav>

          <section className="skill-tree-workspace" aria-label={`${activeMode}: ${activeCategory}`}>
            <div className="skill-tree-mode-label">{activeMode} · {activeCategory}</div>
            <div className="skill-tree-canvas">
              <svg className="skill-tree-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {activeMode === 'Skill Tree' ? (
                  <>
                    <line className={activeCategory === 'Attack' ? 'active' : ''} x1="50" y1="50" x2="50" y2="15" />
                    <line className={activeCategory === 'Support' ? 'active' : ''} x1="50" y1="50" x2="29" y2="29" />
                    <line className={activeCategory === 'Magic' ? 'active' : ''} x1="50" y1="50" x2="71" y2="29" />
                    <line className={activeCategory === 'Attack' ? 'active' : ''} x1="50" y1="50" x2="28" y2="50" />
                    <line className={activeCategory === 'Magic' ? 'active' : ''} x1="50" y1="50" x2="72" y2="50" />
                    <line className={activeCategory === 'Special' ? 'active' : ''} x1="50" y1="50" x2="29" y2="71" />
                    <line className={activeCategory === 'Defense' ? 'active' : ''} x1="50" y1="50" x2="71" y2="71" />
                    <line className={activeCategory === 'Support' ? 'active' : ''} x1="50" y1="50" x2="50" y2="86" />
                    <line className={activeCategory === 'Attack' ? 'active' : ''} x1="29" y1="29" x2="12" y2="39" />
                    <line className={activeCategory === 'Defense' ? 'active' : ''} x1="71" y1="29" x2="88" y2="39" />
                    <line className={activeCategory === 'Magic' ? 'active' : ''} x1="28" y1="50" x2="12" y2="61" />
                    <line className={activeCategory === 'Support' ? 'active' : ''} x1="72" y1="50" x2="88" y2="61" />
                    <line className={activeCategory === 'Special' ? 'active' : ''} x1="29" y1="71" x2="34" y2="89" />
                    <line className={activeCategory === 'Special' ? 'active' : ''} x1="71" y1="71" x2="66" y2="89" />
                  </>
                ) : currentNodes.filter((node) => node.x !== 50 || node.y !== 50).map((node) => (
                  <line
                    key={node.id}
                    className={activeCategory === node.category ? 'active' : ''}
                    x1="50"
                    y1="50"
                    x2={node.x}
                    y2={node.y}
                  />
                ))}
              </svg>
              {currentNodes.map((node) => {
                const level = levels[node.id] ?? 0
                const isSelected = selectedSkill.id === node.id
                const canDrag = activeMode === 'Skill Tree'
                  && !node.locked
                  && level > 0
                  && combatSkills.some((skill) => skill.sprite === node.sprite)
                return (
                  <button
                    type="button"
                    key={node.id}
                    className={`skill-tree-node${isSelected ? ' selected' : ''}${node.category !== activeCategory ? ' dimmed' : ''}${node.locked ? ' locked' : ''}`}
                    style={{ left: `${node.x}%`, top: `${node.y}%` }}
                    draggable={canDrag}
                    aria-label={`${node.name}, ${node.locked ? 'locked' : `level ${level} of ${node.maxLevel}`}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(node.id)}
                    onDragStart={(event) => {
                      const assignment = { sprite: node.sprite, name: node.name, icon: node.icon }
                      event.dataTransfer.effectAllowed = 'copy'
                      event.dataTransfer.setData('text/plain', node.id)
                      setIsDraggingSkill(true)
                      onSkillDragChange(assignment)
                    }}
                    onDragEnd={() => {
                      setIsDraggingSkill(false)
                      onSkillDragChange(null)
                    }}
                  >
                    <span className="skill-node-art">
                      <span className={`skill-icon skill-node-icon skill-${node.sprite}`}>{node.icon}</span>
                      {node.locked && <span className="skill-node-lock">🔒</span>}
                    </span>
                    <small>{node.locked ? 'LOCKED' : `${level}/${node.maxLevel}`}</small>
                  </button>
                )
              })}
            </div>
          </section>

          <aside className="skill-tree-details" aria-label="Selected skill details">
            <div className="skill-detail-art">
              <span className={`skill-icon skill-node-icon skill-${selectedSkill.sprite}`}>{selectedSkill.icon}</span>
            </div>
            <h2>{selectedSkill.name}</h2>
            <div className="skill-detail-type"><span>✦</span> {selectedSkill.type}</div>
            <div className="skill-detail-level">Lv. {selectedLevel} / {selectedSkill.maxLevel}</div>
            <p>{selectedSkill.description}</p>
            <ul>
              {selectedSkill.stats.map(([label, value]) => (
                <li key={label}><span>{label}</span><strong>{value}</strong></li>
              ))}
            </ul>
            <div className="skill-detail-action">
              {selectedSkill.locked
                ? 'Locked'
                : selectedLevel >= selectedSkill.maxLevel
                  ? 'Max Level Reached'
                  : skillPoints === 0
                    ? 'No Skill Points'
                    : 'Next Level'}
              <button type="button" onClick={learnNextLevel} disabled={!canLearn}>
                {canLearn ? 'Upgrade Skill' : selectedLevel >= selectedSkill.maxLevel ? 'Mastered' : 'Unavailable'}
              </button>
              <button
                className="skill-assign-button"
                type="button"
                disabled={!canAssign}
                onClick={() => onAssignSkill({
                  sprite: selectedSkill.sprite,
                  name: selectedSkill.name,
                  icon: selectedSkill.icon,
                })}
              >
                Assign to Skill Bar
              </button>
            </div>
          </aside>
        </div>

        <footer className="skill-tree-footer">
          <div className="skill-points"><span>✦</span><strong>SKILL POINTS</strong><b>{skillPoints}</b></div>
          <button className="skill-reset" type="button" onClick={resetSkills}><span>↻</span> Reset</button>
          <span className="skill-apply-status" aria-live="polite">{applied ? 'Changes applied' : ''}</span>
          <button className="skill-apply" type="button" onClick={() => setApplied(true)}>
            <span>✓</span> {applied ? 'Applied' : 'Apply'}
          </button>
        </footer>
      </section>
    </div>
  )
}
