import { useRef, useState, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import Chunk from './Chunk'
import { CHUNK_SIZE, VIEW_DISTANCE } from './terrain'

interface WorldChunksProps {
  player: RefObject<THREE.Group | null>
  areaTargeting: boolean
  onGroundClick: (position: [number, number, number]) => void
  onGroundMove: (position: [number, number, number]) => void
}

export default function WorldChunks({ player, areaTargeting, onGroundClick, onGroundMove }: WorldChunksProps) {
  const [center, setCenter] = useState({ x: 0, z: 0 })
  const currentChunk = useRef({ x: 0, z: 0 })

  useFrame(() => {
    if (!player.current) return
    const x = Math.floor(player.current.position.x / CHUNK_SIZE)
    const z = Math.floor(player.current.position.z / CHUNK_SIZE)
    if (x === currentChunk.current.x && z === currentChunk.current.z) return

    currentChunk.current = { x, z }
    setCenter({ x, z })
  })

  const chunks = []
  for (let z = center.z - VIEW_DISTANCE; z <= center.z + VIEW_DISTANCE; z++) {
    for (let x = center.x - VIEW_DISTANCE; x <= center.x + VIEW_DISTANCE; x++) {
      chunks.push(
        <Chunk
          key={`${x}:${z}`}
          chunkX={x}
          chunkZ={z}
          areaTargeting={areaTargeting}
          onGroundClick={onGroundClick}
          onGroundMove={onGroundMove}
        />,
      )
    }
  }
  return <>{chunks}</>
}
