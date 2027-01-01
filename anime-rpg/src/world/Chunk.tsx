import { useEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { DDSLoader } from 'three/addons/loaders/DDSLoader.js'
import * as THREE from 'three'
import { makeTerrainGeometry } from './terrain'
import groundTextureUrl from '../assets/ran-sps-grass.dds?url'

interface ChunkProps {
  chunkX: number
  chunkZ: number
  areaTargeting: boolean
  onGroundClick: (position: [number, number, number]) => void
  onGroundMove: (position: [number, number, number]) => void
}

export default function Chunk({ chunkX, chunkZ, areaTargeting, onGroundClick, onGroundMove }: ChunkProps) {
  const geometry = useMemo(() => makeTerrainGeometry(chunkX, chunkZ), [chunkX, chunkZ])
  const groundTexture = useLoader(DDSLoader, groundTextureUrl)

  useEffect(() => {
    groundTexture.wrapS = THREE.RepeatWrapping
    groundTexture.wrapT = THREE.RepeatWrapping
    groundTexture.colorSpace = THREE.SRGBColorSpace
    groundTexture.needsUpdate = true
  }, [groundTexture])

  return (
    <group>
      <mesh
        geometry={geometry}
        receiveShadow
        onClick={areaTargeting ? (event) => {
          event.stopPropagation()
          onGroundClick([event.point.x, event.point.y, event.point.z])
        } : undefined}
        onPointerMove={areaTargeting ? (event) => {
          onGroundMove([event.point.x, event.point.y, event.point.z])
        } : undefined}
      >
        <meshStandardMaterial map={groundTexture} vertexColors roughness={1} />
      </mesh>
    </group>
  )
}
