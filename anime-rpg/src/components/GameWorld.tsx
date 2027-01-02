import { Canvas, useLoader } from '@react-three/fiber'
import { Environment, Float, Html, Sky, useGLTF } from '@react-three/drei'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { DDSLoader } from 'three/addons/loaders/DDSLoader.js'
import combatSkills, { type CombatSkill, type SkillEffect } from '../combatSkills'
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
import flameSlashUrl from '../assets/skill-effect/01_flame_slash.glb?url'
import blazingEdgeUrl from '../assets/skill-effect/02_blazing_edge.glb?url'
import windStepUrl from '../assets/skill-effect/03_wind_step.glb?url'
import frostBurstUrl from '../assets/skill-effect/04_frost_burst.glb?url'

const skillEffectUrls: Record<Exclude<SkillEffect, 'void-spiral'>, string> = {
  'flame-slash': flameSlashUrl,
  'blazing-edge': blazingEdgeUrl,
  'wind-step': windStepUrl,
  'frost-burst': frostBurstUrl,
}

Object.values(skillEffectUrls).forEach((url) => useGLTF.preload(url))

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

type SkillEffectInstance =
  | {
      id: number
      effect: Exclude<SkillEffect, 'void-spiral'>
      position: [number, number, number]
    }
  | {
      id: number
      effect: 'void-spiral'
      position: [number, number, number]
      target: THREE.Object3D
      duration: number
      sequence: number
    }

function SkillEffectBurst({
  instance,
  onFinish,
  onImpact,
}: {
  instance: SkillEffectInstance
  onFinish: (id: number) => void
  onImpact: (sequence: number) => void
}) {
  if (instance.effect === 'void-spiral') {
    return <VoidSpiralEffect instance={instance} onFinish={onFinish} onImpact={onImpact} />
  }

  return <GlbSkillEffectBurst instance={instance} onFinish={onFinish} />
}

function GlbSkillEffectBurst({
  instance,
  onFinish,
}: {
  instance: SkillEffectInstance & { effect: Exclude<SkillEffect, 'void-spiral'> }
  onFinish: (id: number) => void
}) {
  const group = useRef<THREE.Group>(null)
  const elapsed = useRef(0)
  const { scene } = useGLTF(skillEffectUrls[instance.effect])
  const model = useMemo(() => scene.clone(true), [scene])
  const groundAligned = instance.effect === 'wind-step' || instance.effect === 'frost-burst'
  const baseScale = instance.effect === 'wind-step' ? 1.65 : 1.35

  useEffect(() => {
    const timeout = window.setTimeout(() => onFinish(instance.id), 1000)
    return () => window.clearTimeout(timeout)
  }, [instance.id, onFinish])

  useFrame((_, delta) => {
    if (!group.current) return
    elapsed.current += delta
    const progress = Math.min(elapsed.current, 1)
    const pulse = Math.sin(progress * Math.PI)
    group.current.scale.setScalar(baseScale * (0.72 + pulse * 0.36))
    if (groundAligned) group.current.rotation.y += delta * 0.8
  })

  return (
    <group
      ref={group}
      position={[
        instance.position[0],
        instance.position[1] + (groundAligned ? 0.14 : 1.45),
        instance.position[2],
      ]}
      rotation={groundAligned ? [-Math.PI / 2, 0, 0] : [0, 0, 0]}
    >
      <primitive object={model} />
    </group>
  )
}

function createHelixGeometry(radius: number, length: number, turns: number, phase: number) {
  const points = Array.from({ length: 96 }, (_, index) => {
    const progress = index / 95
    const angle = progress * turns * Math.PI * 2 + phase
    const taperedRadius = radius * (0.24 + progress * 0.76)
    return new THREE.Vector3(
      Math.cos(angle) * taperedRadius,
      Math.sin(angle) * taperedRadius,
      -progress * length,
    )
  })
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 160, 0.055, 7, false)
}

function createLightningGeometry(phase: number) {
  const points = Array.from({ length: 19 }, (_, index) => {
    const progress = index / 18
    const angle = progress * 8 * Math.PI + phase
    const radius = 0.34 + Math.sin(progress * 17 + phase) * 0.12
    return new THREE.Vector3(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      -progress * 3.5,
    )
  })
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 72, 0.018, 5, false)
}

const voidCoreVertexShader = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPosition;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    vLocalPosition = position;
    gl_Position = projectionMatrix * viewPosition;
  }
`

const voidCoreFragmentShader = `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPosition;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int octave = 0; octave < 4; octave++) {
      value += noise3(p) * amplitude;
      p = p * 2.03 + vec3(7.1, 3.7, 5.3);
      amplitude *= 0.5;
    }
    return value;
  }

  float voronoi(vec3 p) {
    vec3 cell = floor(p);
    vec3 local = fract(p);
    float nearest = 1.0;
    for (int z = -1; z <= 1; z++) {
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec3 offset = vec3(float(x), float(y), float(z));
          vec3 feature = offset + vec3(hash31(cell + offset), hash31(cell + offset + 19.1), hash31(cell + offset + 43.7));
          nearest = min(nearest, length(feature - local));
        }
      }
    }
    return nearest;
  }

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDirection = normalize(vViewPosition);
    float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.4);
    vec3 flowPosition = vLocalPosition * 8.0 + vec3(0.0, 0.0, uTime * 1.8);
    float turbulence = fbm(flowPosition);
    float cells = voronoi(flowPosition * 0.72);
    float crackle = smoothstep(0.34, 0.39, cells + turbulence * 0.16);
    float radius = length(vLocalPosition);
    float innerGlow = 1.0 - smoothstep(0.08, 0.43, radius);

    vec3 color = mix(vec3(0.012, 0.004, 0.028), vec3(0.12, 0.012, 0.31), turbulence * 0.75);
    color += vec3(0.34, 0.025, 0.8) * (fresnel * 0.9 + crackle * 0.42);
    color += vec3(0.47, 0.12, 1.0) * innerGlow * (0.3 + turbulence * 0.5);

    vec3 tangent = normalize(vec3(-normal.y, normal.x, 0.12));
    float anisotropic = pow(max(dot(reflect(-viewDirection, normal), tangent), 0.0), 20.0);
    color += vec3(0.64, 0.36, 1.0) * anisotropic * (0.55 + crackle * 0.8);
    gl_FragColor = vec4(color, 1.0);
  }
`

const voidRimVertexShader = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`

const voidRimFragmentShader = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 3.0);
    float rim = smoothstep(0.18, 0.78, fresnel);
    gl_FragColor = vec4(vec3(0.055, 0.008, 0.11), rim * 0.96);
  }
`

const voidRibbonVertexShader = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`

const voidRibbonFragmentShader = `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 flowUv = vec2(vUv.x * 5.0 - uTime * 2.8, vUv.y * 8.0);
    float turbulence = noise2(flowUv) * 0.65 + noise2(flowUv * 2.4) * 0.35;
    float crackle = smoothstep(0.52, 0.82, turbulence);
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 1.7);
    float specular = pow(max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 12.0);
    float alpha = 0.72 + crackle * 0.25 + fresnel * 0.18;
    vec3 color = uColor * (0.55 + turbulence * 0.65) + vec3(0.48, 0.3, 1.0) * (fresnel * 0.55 + specular);
    gl_FragColor = vec4(color, alpha);
  }
`

function VoidSpiralEffect({
  instance,
  onFinish,
  onImpact,
}: {
  instance: Extract<SkillEffectInstance, { effect: 'void-spiral' }>
  onFinish: (id: number) => void
  onImpact: (sequence: number) => void
}) {
  const group = useRef<THREE.Group>(null)
  const flash = useRef<THREE.Mesh>(null)
  const flashMaterial = useRef<THREE.MeshBasicMaterial>(null)
  const impactFlash = useRef<THREE.Mesh>(null)
  const impactFlashMaterial = useRef<THREE.MeshBasicMaterial>(null)
  const outerRing = useRef<THREE.Mesh>(null)
  const innerRing = useRef<THREE.Mesh>(null)
  const firstRibbon = useRef<THREE.Mesh>(null)
  const secondRibbon = useRef<THREE.Mesh>(null)
  const elapsed = useRef(0)
  const hasImpacted = useRef(false)
  const startPosition = useMemo(() => new THREE.Vector3(...instance.position), [instance.position])
  const targetPosition = useRef(new THREE.Vector3())
  const trajectory = useRef(new THREE.Vector3())
  const duration = Math.max(instance.duration ?? 0.45, 0.15)
  const longHelixGeometry = useMemo(() => createHelixGeometry(0.46, 3.8, 3.6, 0), [])
  const counterHelixGeometry = useMemo(() => createHelixGeometry(0.35, 3.2, 3.0, Math.PI), [])
  const lightningGeometries = useMemo(
    () => [0, Math.PI * 0.67, Math.PI * 1.34].map(createLightningGeometry),
    [],
  )
  const coreMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: voidCoreVertexShader,
    fragmentShader: voidCoreFragmentShader,
    toneMapped: false,
  }), [])
  const rimMaterial = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: voidRimVertexShader,
    fragmentShader: voidRimFragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }), [])
  const ribbonMaterials = useMemo(() => [
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#b323ff') } },
      vertexShader: voidRibbonVertexShader,
      fragmentShader: voidRibbonFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#4d28ff') } },
      vertexShader: voidRibbonVertexShader,
      fragmentShader: voidRibbonFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  ], [])
  const lightningMaterials = useMemo(
    () => lightningGeometries.map((_, index) => new THREE.MeshBasicMaterial({
      color: index === 1 ? '#f0d5ff' : '#b64cff',
      toneMapped: false,
    })),
    [lightningGeometries],
  )
  const horizonMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#08030f',
    toneMapped: false,
  }), [])
  const ringMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#bd54ff',
    toneMapped: false,
  }), [])
  const tailMaterial = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#321052',
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  }), [])

  useEffect(() => {
    const timeout = window.setTimeout(() => onFinish(instance.id), duration * 1000 + 450)
    return () => window.clearTimeout(timeout)
  }, [duration, instance.id, onFinish])

  useFrame((_, delta) => {
    if (!group.current) return
    elapsed.current += delta
    const progress = THREE.MathUtils.clamp(elapsed.current / duration, 0, 1)
    instance.target.getWorldPosition(targetPosition.current)
    targetPosition.current.y += 1.55
    trajectory.current.copy(targetPosition.current).sub(startPosition)
    group.current.position.copy(startPosition).addScaledVector(trajectory.current, progress)
    group.current.rotation.y = Math.atan2(trajectory.current.x, trajectory.current.z)
    if (progress >= 1 && !hasImpacted.current) {
      hasImpacted.current = true
      onImpact(instance.sequence)
    }
    coreMaterial.uniforms.uTime.value = elapsed.current
    ribbonMaterials.forEach((material) => {
      material.uniforms.uTime.value = elapsed.current
    })
    if (flash.current) {
      const flashStrength = Math.max(0, 1 - elapsed.current / 0.12)
      flash.current.scale.setScalar(0.55 + flashStrength * 1.1)
      if (flashMaterial.current) flashMaterial.current.opacity = flashStrength
    }
    if (impactFlash.current) {
      const impactStrength = THREE.MathUtils.clamp((progress - 0.86) / 0.14, 0, 1)
      impactFlash.current.scale.setScalar(0.2 + impactStrength * 1.8)
      if (impactFlashMaterial.current) impactFlashMaterial.current.opacity = impactStrength
    }
    if (outerRing.current) outerRing.current.rotation.z = elapsed.current * 2.1
    if (innerRing.current) innerRing.current.rotation.z = -elapsed.current * 1.6
    if (firstRibbon.current) firstRibbon.current.rotation.z = elapsed.current * 2.8
    if (secondRibbon.current) secondRibbon.current.rotation.z = -elapsed.current * 2.2
  })

  return (
    <group ref={group} position={instance.position} scale={1.45}>
      <mesh ref={flash} position={[0, 0, 0.18]}>
        <sphereGeometry args={[0.32, 16, 12]} />
        <meshBasicMaterial ref={flashMaterial} color="#f2dcff" transparent opacity={1} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.44, 32, 24]} />
        <primitive object={coreMaterial} attach="material" />
      </mesh>
      <mesh scale={1.38}>
        <sphereGeometry args={[0.44, 32, 24]} />
        <primitive object={rimMaterial} attach="material" />
      </mesh>
      <mesh ref={impactFlash}>
        <sphereGeometry args={[0.52, 16, 12]} />
        <meshBasicMaterial ref={impactFlashMaterial} color="#d59aff" transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, -1.65]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.78, 3.3, 20, 1, true]} />
        <primitive object={tailMaterial} attach="material" />
      </mesh>
      <mesh ref={firstRibbon} geometry={longHelixGeometry} material={ribbonMaterials[0]} />
      <mesh ref={secondRibbon} geometry={counterHelixGeometry} material={ribbonMaterials[1]} />
      {lightningGeometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={lightningMaterials[index]} />
      ))}
      <mesh ref={outerRing}>
        <torusGeometry args={[0.62, 0.035, 8, 48]} />
        <primitive object={ringMaterial} attach="material" />
      </mesh>
      <mesh ref={innerRing} scale={0.78}>
        <torusGeometry args={[0.62, 0.025, 8, 48]} />
        <primitive object={ringMaterial} attach="material" />
      </mesh>
      <mesh position={[0, 0, 0.25]} scale={0.7}>
        <sphereGeometry args={[0.44, 24, 18]} />
        <primitive object={horizonMaterial} attach="material" />
      </mesh>
    </group>
  )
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
  const [skillEffects, setSkillEffects] = useState<SkillEffectInstance[]>([])
  const models = useRef<(THREE.Group | null)[]>([])
  const bodies = useRef<(THREE.Group | null)[]>([])
  const nextAttackAt = useRef(monsters.map(() => 0))
  const handledCombatSequence = useRef<number | null>(null)
  const skillEffectSequence = useRef(0)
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
  const addSkillEffect = useCallback((skill: CombatSkill, position: [number, number, number]) => {
    skillEffectSequence.current += 1
    setSkillEffects((current) => [
      ...current,
      { id: skillEffectSequence.current, effect: skill.effect, position },
    ])
  }, [])
  const addVoidSpiralEffect = useCallback((
    position: [number, number, number],
    target: THREE.Object3D,
    duration: number,
    sequence: number,
  ) => {
    skillEffectSequence.current += 1
    setSkillEffects((current) => [
      ...current,
      { id: skillEffectSequence.current, effect: 'void-spiral', position, target, duration, sequence },
    ])
  }, [])
  const removeSkillEffect = useCallback((id: number) => {
    setSkillEffects((current) => current.filter((effect) => effect.id !== id))
  }, [])
  const resolveVoidSpiralHit = useCallback((sequence: number) => {
    const action = activeCast.current
    if (!action || action.sequence !== sequence || action.skillName !== 'Void Spiral' || action.targetId === null) return

    const monsterIndex = monsters.findIndex((monster) => monster.id === action.targetId)
    const monster = monsters[monsterIndex]
    const targetModel = models.current[monsterIndex]
    const playerModel = player.current
    if (
      !monster
      || !targetModel
      || !playerModel
      || selectedMonsterId !== action.targetId
      || (monsterHealth.current[action.targetId] ?? 0) <= 0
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
    if (distance <= action.skill.range) {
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
  }, [combatTargetRef, monsters, onCastingChange, onDamageNumber, onMonsterSelect, player, selectedMonsterId])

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

    const ability = combatSkills.find((item) => item.sprite === combatCommand.skill)
    if (!ability) {
      activeCast.current = null
      combatTargetRef.current = null
      onCastingChange(null)
      return
    }
    const skill: CombatSkill = combatCommand.skillName === 'Void Spiral'
      ? { ...ability, style: 'ranged', range: 10, castTime: 0.75 }
      : ability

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
        skill: combatCommand.skill,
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
      ? { sequence: combatCommand.sequence, skill: combatCommand.skill, skillName: combatCommand.skillName, duration: skill.castTime }
      : null)
    combatTargetRef.current = {
      model,
      approachRange: skill.style === 'melee' ? skill.range : null,
      castSequence: skill.style === 'melee' ? null : combatCommand.sequence,
      castDuration: skill.castTime,
    }
    if (combatCommand.skillName === 'Void Spiral' && skill.style === 'ranged' && playerModel) {
      addVoidSpiralEffect(
        [playerModel.position.x, playerModel.position.y + 1.55, playerModel.position.z],
        model,
        skill.castTime,
        combatCommand.sequence,
      )
    }

    const wanderer = wanderers.current[monsterIndex]
    if (playerModel && wanderer) {
      wanderer.aggro = true
      wanderer.pauseUntil = 0
      wanderer.targetX = playerModel.position.x
      wanderer.targetZ = playerModel.position.z
    }

  }, [addVoidSpiralEffect, areaAimModel, combatCommand, combatTargetRef, monsters, onCastingChange, player, selectedMonsterId])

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
        if (action.skillName === 'Void Spiral') {
          addVoidSpiralEffect(
            [playerModel.position.x, playerModel.position.y + 1.55, playerModel.position.z],
            targetModel,
            action.skill.castTime,
            action.sequence,
          )
        }
        combatTargetRef.current = {
          model: targetModel,
          approachRange: null,
          castSequence: action.sequence,
          castDuration: action.skill.castTime,
        }
        onCastingChange({
          sequence: action.sequence,
          skill: action.skill.sprite,
          skillName: action.skillName,
          duration: action.skill.castTime,
        })
      }
      return
    }

    if (action.skillName === 'Void Spiral') return
    action.remaining -= frameDelta
    if (action.remaining > 0) return

    if (action.skill.targeting === 'area' && action.targetPosition && distance <= action.skill.range) {
      const [targetX, targetZ] = action.targetPosition
      addSkillEffect(action.skill, [targetX, terrainHeight(targetX, targetZ), targetZ])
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
      if (action.skillName !== 'Void Spiral') {
        addSkillEffect(action.skill, [
          targetModel.position.x,
          targetModel.position.y,
          targetModel.position.z,
        ])
      }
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
      {skillEffects.map((instance) => (
        <SkillEffectBurst
          key={instance.id}
          instance={instance}
          onFinish={removeSkillEffect}
          onImpact={resolveVoidSpiralHit}
        />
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
