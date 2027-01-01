import { useCallback, useRef, useState } from 'react'
import combatSkills from './combatSkills'
import GameWorld from './components/GameWorld'
import GameHUD from './components/GameHUD'
import './App.css'

export interface PlayerStatus {
  position: [number, number]
  health: number
  stamina: number
  level: number
  xp: number
  region: string
  discoveredRegions: number
}

export interface MonsterStatus {
  id: string
  name: string
  level: number
  health: number
  maxHealth: number
}

export interface CombatCommand {
  sequence: number
  skill: number
  skillName: string
  targetPosition?: [number, number, number]
}

export interface AreaTargeting {
  sequence: number
  skill: number
  skillName: string
}

export interface CastingStatus {
  sequence: number
  skillName: string
  duration: number
}

function App() {
  const [status, setStatus] = useState<PlayerStatus>({
    position: [0, 0],
    health: 842,
    stamina: 96,
    level: 12,
    xp: 68,
    region: 'Celestial Plains',
    discoveredRegions: 1,
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const [selectedMonster, setSelectedMonster] = useState<MonsterStatus | null>(null)
  const [combatCommand, setCombatCommand] = useState<CombatCommand | null>(null)
  const [areaTargeting, setAreaTargeting] = useState<AreaTargeting | null>(null)
  const [casting, setCasting] = useState<CastingStatus | null>(null)
  const combatSequence = useRef(0)
  const areaTargetingRef = useRef<AreaTargeting | null>(null)
  const castingLock = useRef(false)
  const handleSkillUse = useCallback((skill: number, skillName: string) => {
    if (castingLock.current) return false
    combatSequence.current += 1
    const command = { sequence: combatSequence.current, skill, skillName }
    if (combatSkills.find((ability) => ability.sprite === skill)?.targeting === 'area') {
      areaTargetingRef.current = command
      setAreaTargeting(command)
      return true
    }
    areaTargetingRef.current = null
    castingLock.current = true
    setAreaTargeting(null)
    setCombatCommand(command)
    return true
  }, [])
  const handleAreaTarget = useCallback((targetPosition: [number, number, number]) => {
    const targeting = areaTargetingRef.current
    if (!targeting) return
    areaTargetingRef.current = null
    castingLock.current = true
    setAreaTargeting(null)
    setCombatCommand({ ...targeting, targetPosition })
  }, [])
  const cancelAreaTargeting = useCallback(() => {
    areaTargetingRef.current = null
    setAreaTargeting(null)
  }, [])
  const handleCastingChange = useCallback((nextCasting: CastingStatus | null) => {
    castingLock.current = nextCasting !== null
    setCasting(nextCasting)
  }, [])

  return (
    <main className="game-shell">
      <GameWorld
        onStatusChange={setStatus}
        onMonsterSelect={setSelectedMonster}
        selectedMonsterId={selectedMonster?.id ?? null}
        combatCommand={combatCommand}
        areaTargeting={areaTargeting}
        onAreaTarget={handleAreaTarget}
        onCastingChange={handleCastingChange}
      />
      <GameHUD
        status={status}
        menuOpen={menuOpen}
        selectedMonster={selectedMonster}
        casting={casting}
        areaTargeting={areaTargeting}
        areaCastSequence={combatCommand?.targetPosition ? combatCommand.sequence : null}
        onSkillUse={handleSkillUse}
        onCancelAreaTargeting={cancelAreaTargeting}
        onMonsterDeselect={() => setSelectedMonster(null)}
        onMenuToggle={() => setMenuOpen((open) => !open)}
      />
    </main>
  )
}

export default App
