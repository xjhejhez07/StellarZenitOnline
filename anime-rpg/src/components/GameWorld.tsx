import { Canvas, useLoader } from '@react-three/fiber'
import { Environment, Float, Html, Sky, useGLTF } from '@react-three/drei'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { DDSLoader } from 'three/addons/loaders/DDSLoader.js'
import combatSkills, { type CombatSkill } from '../combatSkills'
import Player, { type PlayerCombatTarget } from './Player'
import WorldChunks from '../world/World'
import { terrainHeight } from '../world/terrain'
import type { AreaTargeting, CastingStatus, CombatCommand, MonsterStatus, PlayerStatus } from '../App'
import skillEffectUrl from '../assets/ran-skill-effect.dds?url'
import secondarySkillEffectUrl from '../assets/ran-skill-effect-secondary.dds?url'
import mushroomWarriorUrl from '../assets/mushroom-warrior.glb?url'
import whiteBirchUrl from '../assets/white-birch-mediterranean.glb?url'
import oakUrl from '../assets/mediterranean-pedunculate-oak.glb?url'
import stumpUrl from '../assets/realistic-tree-stump.glb?url'
import bareStumpUrl from '../assets/mediterranean-stump-bare.glb?url'
import flowersUrl from '../assets/field-flowers-varied.glb?url'
import cliffUrl from '../assets/cliff-overhang.glb?url'

interface GameWorldProps {
  onStatusChange: (status: PlayerStatus) => void
  onMonsterSelect: (monster: MonsterStatus | null) => void
  selectedMonsterId: string | null
  combatCommand: CombatCommand | null
  areaTargeting: AreaTargeting | null
  onAreaTarget: (position: [number, number, number]) => void
  onCastingChange: (casting: CastingStatus | null) => void
}

type DamageKind = 'taken' | 'dealt'

interface FloatingDamage {
  id: number
  amount: number
  kind: DamageKind
  position: [number, number, number]
}

interface MonsterFootVertex {
  index: number
  y: number
  z: number
  left: number
  right: number
}

interface MonsterMeshAnimation {
  geometry: THREE.BufferGeometry
  vertices: MonsterFootVertex[]
}

interface ActiveSkillCast {
  sequence: number
  targetId: string | null
  targetPosition: [number, number] | null
  skill: CombatSkill
  skillName: string
  phase: 'approaching' | 'casting'
  remaining: number
}

function FloatingDamageNumber({
  damage,
  onFinish,
}: {
  damage: FloatingDamage
  onFinish: () => void
}) {
  const finishRef = useRef(onFinish)

  useEffect(() => {
    finishRef.current = onFinish
  }, [onFinish])

  useEffect(() => {
    const timeout = window.setTimeout(() => finishRef.current(), 1150)
    return () => window.clearTimeout(timeout)
  }, [])

  return (
    <Html position={damage.position} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
      <span className={`floating-damage-number ${damage.kind}`} aria-label={`${damage.amount} damage ${damage.kind}`}>
        -{damage.amount}
      </span>
    </Html>
  )
}

function Ruins() {
  const pillars = [[-8, -9], [-5, -11], [8, -10], [11, -7]] as [number, number][]
  return (
    <group>
      {pillars.map(([x, z], index) => (
        <group key={index} position={[x, terrainHeight(x, z), z]} rotation={[0, index * 0.35, 0]}>
          <mesh castShadow position={[0, 1.5, 0]}>
            <cylinderGeometry args={[0.42, 0.65, 3, 8]} />
            <meshStandardMaterial color="#a7ad9d" roughness={0.9} />
          </mesh>
          <mesh castShadow position={[0, 3.05, 0]}>
            <boxGeometry args={[1.15, 0.18, 1.15]} />
            <meshStandardMaterial color="#d9c997" roughness={0.8} />
          </mesh>
        </group>
      ))}
      <mesh receiveShadow position={[0, terrainHeight(0, -12) + 0.08, -12]} rotation={[0.08, 0.1, 0]}>
        <boxGeometry args={[7, 0.15, 2]} />
        <meshStandardMaterial color="#c4b987" roughness={0.9} />
      </mesh>
    </group>
  )
}

function Crystals() {
  return (
    <group>
      {[
        [-13, -5, 2.4], [-11, -7, 1.8], [14, -12, 2.1], [16, -8, 1.5],
        [-55, -15, 3.5], [-51, -18, 2.6], [-59, -12, 2.2],
      ].map(([x, z, height], index) => (
        <Crystal key={index} position={[x, terrainHeight(x, z) + height / 2, z]} size={height / 1.8} phase={index * 1.7} />
      ))}
    </group>
  )
}

function MushroomWarriors({
  onMonsterSelect,
  selectedMonsterId,
  combatCommand,
  combatTargetRef,
  onCastingChange,
  player,
  onPlayerDamage,
  onDamageNumber,
}: {
  onMonsterSelect: GameWorldProps['onMonsterSelect']
  selectedMonsterId: GameWorldProps['selectedMonsterId']
  combatCommand: GameWorldProps['combatCommand']
  combatTargetRef: RefObject<PlayerCombatTarget | null>
  onCastingChange: GameWorldProps['onCastingChange']
  player: RefObject<THREE.Group | null>
  onPlayerDamage: (amount: number) => boolean
  onDamageNumber: (amount: number, kind: DamageKind, position: [number, number, number]) => void
}) {
  const { scene } = useGLTF(mushroomWarriorUrl)
  const monsters = useMemo(() => [
    { id: 'mushroom-guard-1', name: 'Mushroom Warrior', level: 4, health: 380, maxHealth: 380, x: 9, z: 12, phase: 0, radius: 7, speed: 1.15 },
    { id: 'mushroom-guard-2', name: 'Mushroom Warrior', level: 5, health: 460, maxHealth: 460, x: -18, z: 16, phase: 1.7, radius: 9, speed: 1.35 },
    { id: 'mushroom-guard-3', name: 'Mushroom Warrior', level: 6, health: 520, maxHealth: 520, x: 24, z: -14, phase: 3.1, radius: 8, speed: 1.05 },
  ], [])
  const monsterHealth = useRef<Record<string, number>>(
    Object.fromEntries(monsters.map((monster) => [monster.id, monster.health])),
  )
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const models = useRef<(THREE.Group | null)[]>([])
  const bodies = useRef<(THREE.Group | null)[]>([])
  const nextAttackAt = useRef(monsters.map(() => 0))
  const handledCombatSequence = useRef<number | null>(null)
  const activeCast = useRef<ActiveSkillCast | null>(null)
  const areaAimModel = useRef(new THREE.Group())
  const wanderers = useRef(monsters.map((monster, index) => ({
    x: monster.x,
    z: monster.z,
    targetX: monster.x + Math.cos(index * 2.1) * monster.radius * 0.6,
    targetZ: monster.z + Math.sin(index * 2.1) * monster.radius * 0.6,
    pauseUntil: 0,
    gait: 0,
    aggro: false,
  })))

  const normalizedModel = useMemo(() => {
    const clone = scene.clone(true)
    clone.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true
        object.receiveShadow = true
      }
    })

    const bounds = new THREE.Box3().setFromObject(clone)
    const size = bounds.getSize(new THREE.Vector3())
    const scale = size.y > 0 ? 3.4 / size.y : 1
    clone.scale.setScalar(scale)
    clone.updateMatrixWorld(true)

    const scaledBounds = new THREE.Box3().setFromObject(clone)
    const center = scaledBounds.getCenter(new THREE.Vector3())
    clone.position.set(-center.x, -scaledBounds.min.y, -center.z)
    return clone
  }, [scene])

  const monsterModels = useMemo(() => monsters.map(() => {
    const model = normalizedModel.clone(true)
    const meshAnimations: MonsterMeshAnimation[] = []
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry = object.geometry.clone()
      const geometry = object.geometry
      const positions = geometry.getAttribute('position')
      const vertices: MonsterFootVertex[] = []

      for (let index = 0; index < positions.count; index += 1) {
        const x = positions.getX(index)
        const y = positions.getY(index)
        const z = positions.getZ(index)
        const lowerBodyWeight = 1 - THREE.MathUtils.smoothstep(-z, 0.035, 0.25)
        const leftWeight = lowerBodyWeight * THREE.MathUtils.smoothstep(x, 0.015, 0.09)
        const rightWeight = lowerBodyWeight * THREE.MathUtils.smoothstep(-x, 0.015, 0.09)

        if (leftWeight > 0.01 || rightWeight > 0.01) {
          vertices.push({ index, y, z, left: leftWeight, right: rightWeight })
        }
      }
      meshAnimations.push({ geometry, vertices })
    })
    return { model, meshAnimations }
  }), [monsters, normalizedModel])

  useEffect(() => {
    if (!combatCommand || handledCombatSequence.current === combatCommand.sequence) return
    handledCombatSequence.current = combatCommand.sequence

    const skill = combatSkills.find((item) => item.sprite === combatCommand.skill)
    if (!skill) {
      activeCast.current = null
      combatTargetRef.current = null
      onCastingChange(null)
      return
    }

    if (skill.targeting === 'area') {
      const targetPosition = combatCommand.targetPosition
      if (!targetPosition) return
      areaAimModel.current.position.set(...targetPosition)
      activeCast.current = {
        sequence: combatCommand.sequence,
        targetId: null,
        targetPosition: [targetPosition[0], targetPosition[2]],
        skill,
        skillName: combatCommand.skillName,
        phase: 'casting',
        remaining: skill.castTime,
      }
      onCastingChange({
        sequence: combatCommand.sequence,
        skillName: combatCommand.skillName,
        duration: skill.castTime,
      })
      combatTargetRef.current = {
        model: areaAimModel.current,
        approachRange: null,
        castSequence: combatCommand.sequence,
        castDuration: skill.castTime,
      }
      return
    }

    const monsterIndex = monsters.findIndex((monster) => monster.id === selectedMonsterId)
    const monster = monsters[monsterIndex]
    const playerModel = player.current
    const model = models.current[monsterIndex]
    if (!monster || (monsterHealth.current[monster.id] ?? 0) <= 0 || !model) {
      activeCast.current = null
      combatTargetRef.current = null
      onCastingChange(null)
      return
    }

    activeCast.current = {
      sequence: combatCommand.sequence,
      targetId: monster.id,
      targetPosition: null,
      skill,
      skillName: combatCommand.skillName,
      phase: skill.style === 'melee' ? 'approaching' : 'casting',
      remaining: skill.style === 'melee' ? 0 : skill.castTime,
    }
    onCastingChange(skill.style === 'ranged'
      ? { sequence: combatCommand.sequence, skillName: combatCommand.skillName, duration: skill.castTime }
      : null)
    combatTargetRef.current = {
      model,
      approachRange: skill.style === 'melee' ? skill.range : null,
      castSequence: skill.style === 'melee' ? null : combatCommand.sequence,
      castDuration: skill.castTime,
    }

    const wanderer = wanderers.current[monsterIndex]
    if (playerModel && wanderer) {
      wanderer.aggro = true
      wanderer.pauseUntil = 0
      wanderer.targetX = playerModel.position.x
      wanderer.targetZ = playerModel.position.z
    }

  }, [areaAimModel, combatCommand, combatTargetRef, monsters, onCastingChange, player, selectedMonsterId])

  useFrame(({ clock }, delta) => {
    const time = clock.elapsedTime
    const frameDelta = Math.min(delta, 0.05)

    monsters.forEach((monster, index) => {
      const model = models.current[index]
      const body = bodies.current[index]
      const wanderer = wanderers.current[index]
      if (!model || !body || !wanderer) return
      if ((monsterHealth.current[monster.id] ?? 0) <= 0) {
        model.visible = false
        return
      }
      model.visible = true

      if (wanderer.aggro && player.current) {
        wanderer.targetX = player.current.position.x
        wanderer.targetZ = player.current.position.z
      }
      let dx = wanderer.targetX - wanderer.x
      let dz = wanderer.targetZ - wanderer.z
      let distance = Math.hypot(dx, dz)

      if (!wanderer.aggro && distance < 0.65 && time >= wanderer.pauseUntil) {
        const angle = monster.phase + time * 0.37 + index * 2.4
        const radius = monster.radius * (0.3 + ((Math.sin(time * 0.19 + index * 3) + 1) * 0.24))
        wanderer.targetX = monster.x + Math.cos(angle) * radius
        wanderer.targetZ = monster.z + Math.sin(angle) * radius
        wanderer.pauseUntil = time + 1.1 + (Math.sin(time * 0.43 + index) + 1) * 1.2
        dx = wanderer.targetX - wanderer.x
        dz = wanderer.targetZ - wanderer.z
        distance = Math.hypot(dx, dz)
      }

      const isWalking = distance >= 0.65 && time >= wanderer.pauseUntil
      if (isWalking) {
        const speed = wanderer.aggro ? monster.speed * 2 : monster.speed
        const step = Math.min(speed * frameDelta, distance)
        wanderer.x += (dx / distance) * step
        wanderer.z += (dz / distance) * step

        const targetRotation = Math.atan2(dx, dz)
        const rotationDifference = Math.atan2(
          Math.sin(targetRotation - model.rotation.y),
          Math.cos(targetRotation - model.rotation.y),
        )
        model.rotation.y += rotationDifference * Math.min(1, frameDelta * 4)
        wanderer.gait += frameDelta * (5.5 + monster.speed)
      }

      model.position.set(wanderer.x, terrainHeight(wanderer.x, wanderer.z), wanderer.z)
      body.position.y = isWalking ? Math.abs(Math.sin(wanderer.gait * 2)) * 0.09 : Math.sin(time * 1.2 + monster.phase) * 0.025
      body.rotation.x = isWalking ? Math.sin(wanderer.gait) * 0.035 : 0
      body.rotation.z = isWalking ? Math.cos(wanderer.gait) * 0.045 : Math.sin(time * 0.8 + monster.phase) * 0.018

      if (isWalking) {
        monsterModels[index]?.meshAnimations.forEach(({ geometry, vertices }) => {
          const positions = geometry.getAttribute('position') as THREE.BufferAttribute
          const leftStride = Math.sin(wanderer.gait) * 0.12
          const rightStride = Math.sin(wanderer.gait + Math.PI) * 0.12
          const leftLift = Math.max(0, Math.cos(wanderer.gait)) * 0.055
          const rightLift = Math.max(0, Math.cos(wanderer.gait + Math.PI)) * 0.055

          vertices.forEach(({ index: vertexIndex, y, z, left, right }) => {
            const stride = left * leftStride + right * rightStride
            const lift = left * leftLift + right * rightLift
            positions.setXYZ(vertexIndex, positions.getX(vertexIndex), y + stride, z - lift)
          })
          positions.needsUpdate = true
        })
      } else if (wanderer.gait !== 0) {
        monsterModels[index]?.meshAnimations.forEach(({ geometry, vertices }) => {
          const positions = geometry.getAttribute('position') as THREE.BufferAttribute
          vertices.forEach(({ index: vertexIndex, y, z }) => positions.setXYZ(vertexIndex, positions.getX(vertexIndex), y, z))
          positions.needsUpdate = true
        })
        wanderer.gait = 0
      }

      const playerModel = player.current
      if (playerModel && time >= nextAttackAt.current[index]) {
        const distanceToPlayer = Math.hypot(
          playerModel.position.x - model.position.x,
          playerModel.position.z - model.position.z,
        )
        if (distanceToPlayer <= 3.5) {
          const damage = 14 + monster.level * 2
          nextAttackAt.current[index] = time + 2.6
          if (onPlayerDamage(damage)) {
            onDamageNumber(damage, 'taken', [
              playerModel.position.x,
              playerModel.position.y + 2.8,
              playerModel.position.z,
            ])
          }
        }
      }
    })

    const action = activeCast.current
    if (!action) return
    const playerModel = player.current
    const monsterIndex = action.targetId === null
      ? -1
      : monsters.findIndex((monster) => monster.id === action.targetId)
    const monster = monsterIndex < 0 ? null : monsters[monsterIndex]
    const targetModel = action.targetId === null ? areaAimModel.current : models.current[monsterIndex]
    if (
      !playerModel
      || !targetModel
      || (action.targetId !== null && (
        selectedMonsterId !== action.targetId
        || !monster
        || (monsterHealth.current[action.targetId] ?? 0) <= 0
      ))
    ) {
      activeCast.current = null
      combatTargetRef.current = null
      onCastingChange(null)
      return
    }

    const distance = Math.hypot(
      targetModel.position.x - playerModel.position.x,
      targetModel.position.z - playerModel.position.z,
    )
    if (action.phase === 'approaching') {
      if (distance <= action.skill.range) {
        action.phase = 'casting'
        action.remaining = action.skill.castTime
        combatTargetRef.current = {
          model: targetModel,
          approachRange: null,
          castSequence: action.sequence,
          castDuration: action.skill.castTime,
        }
        onCastingChange({
          sequence: action.sequence,
          skillName: action.skillName,
          duration: action.skill.castTime,
        })
      }
      return
    }

    action.remaining -= frameDelta
    if (action.remaining > 0) return

    if (action.skill.targeting === 'area' && action.targetPosition && distance <= action.skill.range) {
      const [targetX, targetZ] = action.targetPosition
      monsters.forEach((targetMonster, index) => {
        const monsterModel = models.current[index]
        if (!monsterModel || (monsterHealth.current[targetMonster.id] ?? 0) <= 0) return
        if (Math.hypot(monsterModel.position.x - targetX, monsterModel.position.z - targetZ) > (action.skill.areaRadius ?? 0)) return

        const health = Math.max(0, (monsterHealth.current[targetMonster.id] ?? targetMonster.health) - action.skill.damage)
        monsterHealth.current[targetMonster.id] = health
        monsterModel.visible = health > 0
        onDamageNumber(action.skill.damage, 'dealt', [
          monsterModel.position.x,
          monsterModel.position.y + 3.2,
          monsterModel.position.z,
        ])
        const wanderer = wanderers.current[index]
        if (wanderer && playerModel) {
          wanderer.aggro = true
          wanderer.pauseUntil = 0
          wanderer.targetX = playerModel.position.x
          wanderer.targetZ = playerModel.position.z
        }
        if (selectedMonsterId === targetMonster.id) {
          onMonsterSelect(health > 0 ? { ...targetMonster, health } : null)
        }
      })
    } else if (action.targetId !== null && monster && distance <= action.skill.range) {
      const health = Math.max(0, (monsterHealth.current[monster.id] ?? monster.health) - action.skill.damage)
      monsterHealth.current[monster.id] = health
      targetModel.visible = health > 0
      onDamageNumber(action.skill.damage, 'dealt', [
        targetModel.position.x,
        targetModel.position.y + 3.2,
        targetModel.position.z,
      ])
      onMonsterSelect(health > 0 ? { ...monster, health } : null)
    }
    activeCast.current = null
    combatTargetRef.current = null
    onCastingChange(null)
  })

  return (
    <group>
      {monsters.map((monster, index) => (
        <group
          key={`${monster.x}-${monster.z}`}
          ref={(node) => { models.current[index] = node }}
          position={[monster.x, terrainHeight(monster.x, monster.z), monster.z]}
          onPointerOver={(event) => {
            if ((monsterHealth.current[monster.id] ?? 0) <= 0) return
            event.stopPropagation()
            setHoveredId(monster.id)
          }}
          onPointerOut={() => setHoveredId((current) => current === monster.id ? null : current)}
          onClick={(event) => {
            event.stopPropagation()
            const health = monsterHealth.current[monster.id] ?? 0
            if (health <= 0) return
            onMonsterSelect({
              id: monster.id,
              name: monster.name,
              level: monster.level,
              health,
              maxHealth: monster.maxHealth,
            })
          }}
        >
          {selectedMonsterId === monster.id && (
            <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.05, 0.055, 8, 48]} />
              <meshBasicMaterial color="#ffe36b" toneMapped={false} />
            </mesh>
          )}
          <group ref={(node) => { bodies.current[index] = node }}>
            <primitive object={monsterModels[index].model} />
            {hoveredId === monster.id && (
              <Html position={[0, -0.35, 0]} center distanceFactor={9} style={{ pointerEvents: 'none' }}>
                <div className="monster-hover-label">
                  <strong>{monster.name}</strong>
                  <span>Lv. {monster.level}</span>
                </div>
              </Html>
            )}
          </group>
        </group>
      ))}
    </group>
  )
}

function Crystal({ position, size, phase }: { position: [number, number, number], size: number, phase: number }) {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.MeshStandardMaterial>(null)

  useFrame(({ clock }) => {
    const time = clock.elapsedTime + phase
    if (mesh.current) {
      mesh.current.rotation.y += 0.004
      mesh.current.scale.y = 0.94 + Math.sin(time * 1.8) * 0.06
    }
    if (material.current) {
      material.current.emissiveIntensity = 0.8 + (Math.sin(time * 2) + 1) * 0.35
    }
  })

  return (
    <Float speed={1.5} floatIntensity={0.25}>
      <mesh ref={mesh} castShadow position={position} rotation={[0.08, phase, 0.12]}>
        <octahedronGeometry args={[size, 0]} />
        <meshStandardMaterial ref={material} color="#62dce2" emissive="#2ab7bd" emissiveIntensity={1.1} metalness={0.2} roughness={0.15} />
      </mesh>
    </Float>
  )
}

function Fireflies() {
  const motes = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () => Array.from({ length: 48 }, (_, index) => ({
      angle: index * 2.399,
      radius: 5 + (index * 17 % 160) / 10,
      height: 0.8 + (index * 13 % 36) / 10,
      speed: 0.12 + (index % 7) * 0.025,
      phase: index * 1.31,
    })),
    [],
  )

  useFrame(({ clock }) => {
    if (!motes.current) return
    const time = clock.elapsedTime
    seeds.forEach((seed, index) => {
      const angle = seed.angle + time * seed.speed
      const x = Math.cos(angle) * seed.radius
      const z = Math.sin(angle) * seed.radius
      dummy.position.set(
        x,
        terrainHeight(x, z) + seed.height + Math.sin(time * 0.8 + seed.phase) * 0.45,
        z,
      )
      dummy.scale.setScalar(0.55 + (Math.sin(time * 2 + seed.phase) + 1) * 0.25)
      dummy.updateMatrix()
      motes.current?.setMatrixAt(index, dummy.matrix)
    })
    motes.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={motes} args={[undefined, undefined, seeds.length]} frustumCulled={false}>
      <sphereGeometry args={[0.045, 8, 8]} />
      <meshBasicMaterial color="#a7fff0" toneMapped={false} />
    </instancedMesh>
  )
}

function SanctuarySigil() {
  const sigil = useRef<THREE.Group>(null)
  const effectTexture = useLoader(DDSLoader, skillEffectUrl)
  const secondaryEffectTexture = useLoader(DDSLoader, secondarySkillEffectUrl)

  useEffect(() => {
    effectTexture.colorSpace = THREE.SRGBColorSpace
    effectTexture.needsUpdate = true
    secondaryEffectTexture.colorSpace = THREE.SRGBColorSpace
    secondaryEffectTexture.needsUpdate = true
  }, [effectTexture, secondaryEffectTexture])

  useFrame((_, delta) => {
    if (sigil.current) sigil.current.rotation.y += delta * 0.12
  })

  return (
    <group ref={sigil} position={[0, terrainHeight(0, 0) + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh position={[0, 0.02, 0]} scale={4.2}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={effectTexture}
          color="#7deaff"
          transparent
          opacity={0.32}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 0.025, 0]} scale={3.1} rotation={[0, 0, Math.PI / 4]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={secondaryEffectTexture}
          color="#e8b3ff"
          transparent
          opacity={0.28}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh>
        <torusGeometry args={[1.45, 0.025, 8, 96]} />
        <meshBasicMaterial color="#55dff4" transparent opacity={0.65} toneMapped={false} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 4]}>
        <torusGeometry args={[1.05, 0.012, 6, 4]} />
        <meshBasicMaterial color="#8bfbff" transparent opacity={0.5} toneMapped={false} />
      </mesh>
    </group>
  )
}

function FloatingIslands() {
  return (
    <group>
      {[
        [-32, 4, -20, 0.72],
        [31, 7, -28, 0.9],
        [4, 10, -39, 0.6],
      ].map(([x, y, z, size], index) => (
        <Float key={index} speed={0.35 + index * 0.08} floatIntensity={0.45}>
          <group position={[x, y, z]} scale={size}>
            <mesh receiveShadow castShadow>
              <cylinderGeometry args={[6, 5.2, 1.2, 9]} />
              <meshStandardMaterial color="#88c875" roughness={1} />
            </mesh>
            <mesh position={[0, -2.1, 0]} castShadow>
              <coneGeometry args={[5.1, 3.5, 9]} />
              <meshStandardMaterial color="#8a7962" roughness={1} />
            </mesh>
            {[[-2, 0, 1], [2, 0, -1]].map(([tx, tz, offset], treeIndex) => (
              <group key={treeIndex} position={[tx, 0.55, tz + offset]} scale={0.55}>
                <mesh position={[0, 1, 0]}>
                  <cylinderGeometry args={[0.14, 0.2, 2, 7]} />
                  <meshStandardMaterial color="#79553c" />
                </mesh>
                <mesh position={[0, 2.5, 0]}>
                  <coneGeometry args={[1.15, 2.4, 8]} />
                  <meshStandardMaterial color={index % 2 ? '#70c77d' : '#ed9da7'} />
                </mesh>
              </group>
            ))}
          </group>
        </Float>
      ))}
    </group>
  )
}

function WorldLandmarks() {
  const windmill = useRef<THREE.Group>(null)
  useFrame((_, delta) => {
    if (windmill.current) windmill.current.rotation.z -= delta * 0.65
  })

  return (
    <group>
      <group position={[0, terrainHeight(0, 58), 58]}>
        <mesh castShadow position={[0, 1.4, 0]}>
          <boxGeometry args={[6, 2.8, 5]} />
          <meshStandardMaterial color="#f2d39b" roughness={0.9} />
        </mesh>
        <mesh castShadow position={[0, 3.45, 0]}>
          <coneGeometry args={[4.5, 1.5, 4]} />
          <meshStandardMaterial color="#d77f72" roughness={0.85} />
        </mesh>
        <mesh position={[0, 1.3, 2.52]}>
          <boxGeometry args={[1.05, 1.9, 0.08]} />
          <meshStandardMaterial color="#815644" roughness={0.9} />
        </mesh>
        <group position={[8, 0, -2]}>
          <mesh position={[0, 5, 0]}>
            <cylinderGeometry args={[0.18, 0.24, 9, 8]} />
            <meshStandardMaterial color="#e9d5a9" roughness={0.85} />
          </mesh>
          <group ref={windmill} position={[0, 9.4, 0]}>
            <mesh>
              <sphereGeometry args={[0.4, 10, 8]} />
              <meshStandardMaterial color="#bd805a" />
            </mesh>
            {[0, Math.PI / 2].map((angle) => (
              <mesh key={angle} rotation={[0, 0, angle]}>
                <boxGeometry args={[0.28, 7.5, 0.16]} />
                <meshStandardMaterial color="#fff0c9" />
              </mesh>
            ))}
          </group>
        </group>
      </group>
      <group position={[0, terrainHeight(0, -58), -58]}>
        {[-3, 3].map((x) => (
          <mesh key={x} castShadow position={[x, 3, 0]}>
            <cylinderGeometry args={[0.65, 0.9, 6, 8]} />
            <meshStandardMaterial color="#c4bb9b" roughness={0.9} />
          </mesh>
        ))}
        <mesh castShadow position={[0, 6, 0]}>
          <boxGeometry args={[7.2, 1, 1.5]} />
          <meshStandardMaterial color="#e2d3a5" roughness={0.8} />
        </mesh>
        <mesh position={[0, 3.8, 0.82]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.5, 0.12, 10, 32]} />
          <meshStandardMaterial color="#63d9db" emissive="#38aebd" emissiveIntensity={1.4} />
        </mesh>
      </group>
    </group>
  )
}

function RealisticNature() {
  const birch = useGLTF(whiteBirchUrl).scene
  const oak = useGLTF(oakUrl).scene
  const stump = useGLTF(stumpUrl).scene
  const bareStump = useGLTF(bareStumpUrl).scene
  const flowers = useGLTF(flowersUrl).scene
  const cliff = useGLTF(cliffUrl).scene

  const normalized = (source: THREE.Object3D, targetHeight: number) => {
    const clone = source.clone(true)
    clone.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true
        object.receiveShadow = true
      }
    })
    const bounds = new THREE.Box3().setFromObject(clone)
    const size = bounds.getSize(new THREE.Vector3())
    const scale = size.y > 0 ? targetHeight / size.y : 1
    clone.scale.setScalar(scale)
    clone.updateMatrixWorld(true)
    const scaledBounds = new THREE.Box3().setFromObject(clone)
    const center = scaledBounds.getCenter(new THREE.Vector3())
    clone.position.set(-center.x, -scaledBounds.min.y, -center.z)
    return clone
  }

  const birchModel = useMemo(() => normalized(birch, 8), [birch])
  const oakModel = useMemo(() => normalized(oak, 9.2), [oak])
  const stumpModel = useMemo(() => normalized(stump, 1.25), [stump])
  const bareStumpModel = useMemo(() => normalized(bareStump, 1.35), [bareStump])
  const flowersModel = useMemo(() => normalized(flowers, 1.1), [flowers])
  const cliffModel = useMemo(() => normalized(cliff, 14), [cliff])

  const birchPositions = [
    [-22, -18, 0.0], [-28, 8, 0.7], [-16, 24, 1.2], [26, -22, 0.4],
    [38, 18, 1.1], [48, 32, 0.2], [-46, 38, 1.7], [54, -38, 0.8],
  ] as [number, number, number][]
  const oakPositions = [
    [-38, -26, 0.3], [18, 30, 1.8], [42, -12, 0.9], [-14, 46, 2.5],
  ] as [number, number, number][]
  const stumpPositions = [
    [-8, 18, 0.4], [14, 22, 1.1], [31, -28, 0.2], [-44, 12, 1.5],
  ] as [number, number, number][]
  const flowerPositions = [
    [-12, -8], [-8, -12], [8, 12], [13, 9], [21, 18], [-24, 16],
    [-31, -14], [28, 7], [36, 24], [5, -26], [-18, 34], [48, 12],
  ] as [number, number][]

  return (
    <group>
      {birchPositions.map(([x, z, rotation], index) => (
        <group key={`birch-${index}`} position={[x, terrainHeight(x, z), z]} rotation={[0, rotation, 0]} scale={0.9 + (index % 3) * 0.12}>
          <primitive object={birchModel.clone(true)} />
        </group>
      ))}
      {oakPositions.map(([x, z, rotation], index) => (
        <group key={`oak-${index}`} position={[x, terrainHeight(x, z), z]} rotation={[0, rotation, 0]} scale={0.92 + (index % 2) * 0.16}>
          <primitive object={oakModel.clone(true)} />
        </group>
      ))}
      {stumpPositions.map(([x, z, rotation], index) => (
        <group key={`stump-${index}`} position={[x, terrainHeight(x, z), z]} rotation={[0, rotation, 0]} scale={index % 2 ? 0.85 : 1}>
          <primitive object={(index % 2 ? bareStumpModel : stumpModel).clone(true)} />
        </group>
      ))}
      {flowerPositions.map(([x, z], index) => (
        <group key={`flowers-${index}`} position={[x, terrainHeight(x, z), z]} rotation={[0, (index * 1.37) % (Math.PI * 2), 0]} scale={0.7 + (index % 4) * 0.12}>
          <primitive object={flowersModel.clone(true)} />
        </group>
      ))}
      <group position={[-52, terrainHeight(-52, -48) - 1.5, -48]} rotation={[0, 0.55, 0]} scale={1.15}>
        <primitive object={cliffModel.clone(true)} />
      </group>
    </group>
  )
}

function CloudPuffs() {
  const clouds = useRef<(THREE.Group | null)[]>([])
  useFrame((_, delta) => {
    clouds.current.forEach((cloud) => {
      if (cloud) cloud.position.x += delta * 0.18
      if (cloud && cloud.position.x > 48) cloud.position.x = -48
    })
  })

  return (
    <group>
      {[
        [-34, 15, -28],
        [22, 19, -36],
        [-6, 13, -48],
      ].map(([x, y, z], index) => (
        <group key={index} ref={(node) => { clouds.current[index] = node }} position={[x, y, z]}>
          <mesh>
            <sphereGeometry args={[3.6, 12, 10]} />
            <meshBasicMaterial color="#fff8e9" transparent opacity={0.46} depthWrite={false} />
          </mesh>
          <mesh position={[2.5, -0.4, 0]}>
            <sphereGeometry args={[2.8, 12, 10]} />
            <meshBasicMaterial color="#fff8e9" transparent opacity={0.42} depthWrite={false} />
          </mesh>
          <mesh position={[-2.4, -0.65, 0.2]}>
            <sphereGeometry args={[2.5, 12, 10]} />
            <meshBasicMaterial color="#fff8e9" transparent opacity={0.4} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export default function GameWorld({
  onStatusChange,
  onMonsterSelect,
  selectedMonsterId,
  combatCommand,
  areaTargeting,
  onAreaTarget,
  onCastingChange,
}: GameWorldProps) {
  const discoveredRegions = useRef(new Set(['Celestial Plains']))
  const playerRef = useRef<THREE.Group | null>(null)
  const combatTargetRef = useRef<PlayerCombatTarget | null>(null)
  const areaTargetMarker = useRef<THREE.Mesh | null>(null)
  const statusRef = useRef<PlayerStatus>({
    position: [0, 0],
    health: 842,
    stamina: 96,
    level: 12,
    xp: 68,
    region: 'Celestial Plains',
    discoveredRegions: 1,
  })
  const [damageNumbers, setDamageNumbers] = useState<FloatingDamage[]>([])
  const damageSequence = useRef(0)
  const handlePosition = useCallback(([x, z]: [number, number]) => {
    const region = x <= -35
      ? 'Prismfall Grove'
      : x >= 35
        ? 'Whispering Woods'
        : z >= 35
          ? 'Cloudrest Village'
          : z <= -35
            ? 'Skyreach Highlands'
            : 'Celestial Plains'
    discoveredRegions.current.add(region)
    const nextStatus: PlayerStatus = {
      ...statusRef.current,
      position: [x, z],
      region,
      discoveredRegions: discoveredRegions.current.size,
    }
    statusRef.current = nextStatus
    onStatusChange(nextStatus)
  }, [onStatusChange])
  const handlePlayerDamage = useCallback((amount: number) => {
    if (statusRef.current.health <= 0) return false
    const nextStatus = { ...statusRef.current, health: Math.max(0, statusRef.current.health - amount) }
    statusRef.current = nextStatus
    onStatusChange(nextStatus)
    return true
  }, [onStatusChange])
  const addDamageNumber = useCallback((amount: number, kind: DamageKind, position: [number, number, number]) => {
    damageSequence.current += 1
    setDamageNumbers((current) => [...current, { id: damageSequence.current, amount, kind, position }])
  }, [])
  const removeDamageNumber = useCallback((id: number) => {
    setDamageNumbers((current) => current.filter((damage) => damage.id !== id))
  }, [])
  const handleGroundMove = useCallback((position: [number, number, number]) => {
    if (!areaTargeting || !areaTargetMarker.current) return
    areaTargetMarker.current.position.set(position[0], position[1] + 0.08, position[2])
  }, [areaTargeting])
  const handleGroundClick = useCallback((position: [number, number, number]) => {
    if (!areaTargeting || !playerRef.current) return
    const skill = combatSkills.find((ability) => ability.sprite === areaTargeting.skill)
    if (!skill) return
    const distance = Math.hypot(
      position[0] - playerRef.current.position.x,
      position[2] - playerRef.current.position.z,
    )
    if (distance > skill.range) return
    onAreaTarget(position)
  }, [areaTargeting, onAreaTarget])
  const areaTargetRadius = combatSkills.find((skill) => skill.sprite === areaTargeting?.skill)?.areaRadius ?? 1

  return (
    <Canvas
      shadows
      camera={{ position: [8, 8, 19], fov: 42, near: 0.1, far: 420 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      onPointerMissed={() => onMonsterSelect(null)}
    >
      <color attach="background" args={['#9edcf5']} />
      <Sky distance={450} sunPosition={[30, 22, 10]} turbidity={6} rayleigh={1.7} />
      <ambientLight intensity={1.1} color="#d9f2ff" />
      <directionalLight castShadow position={[12, 22, 10]} intensity={2.4} color="#fff2d5"
        shadow-mapSize-width={2048} shadow-mapSize-height={2048}
        shadow-camera-far={50} shadow-camera-left={-25} shadow-camera-right={25}
        shadow-camera-top={25} shadow-camera-bottom={-25} />
      <fog attach="fog" args={['#b8e8f4', 95, 310]} />
      <WorldChunks
        player={playerRef}
        areaTargeting={areaTargeting !== null}
        onGroundClick={handleGroundClick}
        onGroundMove={handleGroundMove}
      />
      <mesh
        ref={areaTargetMarker}
        visible={areaTargeting !== null}
        position={[0, 0, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[areaTargetRadius - 0.18, areaTargetRadius, 48]} />
        <meshBasicMaterial color="#71ecff" transparent opacity={0.82} depthWrite={false} toneMapped={false} />
      </mesh>
      <FloatingIslands />
      <CloudPuffs />
      <RealisticNature />
      <Ruins />
      <Crystals />
      <MushroomWarriors
        onMonsterSelect={onMonsterSelect}
        selectedMonsterId={selectedMonsterId}
        combatCommand={combatCommand}
        combatTargetRef={combatTargetRef}
        onCastingChange={onCastingChange}
        player={playerRef}
        onPlayerDamage={handlePlayerDamage}
        onDamageNumber={addDamageNumber}
      />
      <WorldLandmarks />
      <Fireflies />
      <SanctuarySigil />
      <Player
        rootRef={playerRef}
        onPositionChange={handlePosition}
        combatTargetRef={combatTargetRef}
      />
      {damageNumbers.map((damage) => (
        <FloatingDamageNumber
          key={damage.id}
          damage={damage}
          onFinish={() => removeDamageNumber(damage.id)}
        />
      ))}
      <Environment preset="forest" />
    </Canvas>
  )
}
