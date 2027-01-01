import * as THREE from 'three'

export const CHUNK_SIZE = 64
export const CHUNK_SEGMENTS = 32
export const VIEW_DISTANCE = 2

function hash(x: number, z: number, seed = 1337) {
  let value = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295
}

const smooth = (value: number) => value * value * (3 - 2 * value)

function valueNoise(x: number, z: number) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = smooth(x - ix)
  const fz = smooth(z - iz)
  const a = hash(ix, iz)
  const b = hash(ix + 1, iz)
  const c = hash(ix, iz + 1)
  const d = hash(ix + 1, iz + 1)
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, fx), THREE.MathUtils.lerp(c, d, fx), fz) * 2 - 1
}

export function terrainHeight(x: number, z: number) {
  const broad = valueNoise(x / 240, z / 240) * 15
  const hills = valueNoise(x / 82 + 17, z / 82 - 9) * 5.5
  const detail = valueNoise(x / 24 - 4, z / 24 + 8) * 1.25
  const ridge = Math.max(0, valueNoise(x / 360 + 2, z / 360 + 3) - 0.18) * 32
  const valley = -Math.max(0, 0.22 - valueNoise(x / 190 - 5, z / 190 + 2)) * 19
  return broad + hills + detail + ridge + valley
}

export function makeTerrainGeometry(chunkX: number, chunkZ: number) {
  const segments = CHUNK_SEGMENTS
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const startX = chunkX * CHUNK_SIZE
  const startZ = chunkZ * CHUNK_SIZE
  const grass = new THREE.Color()
  const rockColor = new THREE.Color('#9b9b8c')
  const grassColor = new THREE.Color('#79ad64')
  const dryColor = new THREE.Color('#b5a277')

  for (let row = 0; row <= segments; row++) {
    for (let column = 0; column <= segments; column++) {
      const x = startX + (column / segments) * CHUNK_SIZE
      const z = startZ + (row / segments) * CHUNK_SIZE
      const y = terrainHeight(x, z)
      positions.push(x, y, z)
      uvs.push(
        (column / segments) * (CHUNK_SIZE / 12),
        (row / segments) * (CHUNK_SIZE / 12),
      )

      const moisture = (valueNoise(x / 95 + 100, z / 95 + 100) + 1) / 2
      const altitude = THREE.MathUtils.clamp((y + 5) / 42, 0, 1)
      grass.copy(grassColor).lerp(rockColor, THREE.MathUtils.smoothstep(altitude, 0.58, 0.9))
      grass.lerp(dryColor, (1 - moisture) * 0.22)
      colors.push(grass.r, grass.g, grass.b)
    }
  }

  for (let row = 0; row < segments; row++) {
    for (let column = 0; column < segments; column++) {
      const a = row * (segments + 1) + column
      const b = a + 1
      const c = a + segments + 1
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export interface TerrainTree {
  x: number
  z: number
  scale: number
  kind: number
}

export function chunkTrees(chunkX: number, chunkZ: number): TerrainTree[] {
  const trees: TerrainTree[] = []
  const count = 18

  for (let index = 0; index < count; index++) {
    const xSeed = hash(chunkX * count + index, chunkZ * count - index, 987)
    const zSeed = hash(chunkX * count - index, chunkZ * count + index, 321)
    const x = chunkX * CHUNK_SIZE + xSeed * CHUNK_SIZE
    const z = chunkZ * CHUNK_SIZE + zSeed * CHUNK_SIZE

    if (Math.hypot(x, z) < 34 || hash(Math.floor(x / 12), Math.floor(z / 12), 44) < 0.24) continue
    trees.push({
      x,
      z,
      scale: 0.75 + hash(index + chunkX, chunkZ - index, 88),
      kind: hash(index, chunkZ + chunkX, 99) > 0.78 ? 1 : 0,
    })
  }
  return trees
}
