import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { terrainHeight } from "../world/terrain";
import warriorModelUrl from "../assets/pixellabs-dark-fantasy-knight.glb?url";

interface PlayerProps {
  onPositionChange: (position: [number, number]) => void;
  rootRef: RefObject<THREE.Group | null>;
  combatTargetRef: RefObject<PlayerCombatTarget | null>;
}

export interface PlayerCombatTarget {
  model: THREE.Group
  approachRange: number | null
  castSequence: number | null
  castDuration: number
}

interface WalkVertex {
  index: number
  x: number
  y: number
  z: number
  weight: number
  lowerLeg: boolean
}

interface WalkGeometry {
  geometry: THREE.BufferGeometry
  basePositions: Float32Array
  modelPositions: Float32Array
  modelToLocal: THREE.Matrix4
  leftLeg: WalkVertex[]
  rightLeg: WalkVertex[]
}

interface PlayerModelData {
  model: THREE.Group
  baseY: number
  walkGeometries: WalkGeometry[]
  hipY: number
  kneeY: number
  centerZ: number
}

function applyWalkPose(data: PlayerModelData, gaitWeight: number, cycle: number) {
  for (const walkGeometry of data.walkGeometries) {
    const position = walkGeometry.geometry.getAttribute("position")
    for (let index = 0; index < position.count; index += 1) {
      const offset = index * 3
      position.setXYZ(
        index,
        walkGeometry.basePositions[offset],
        walkGeometry.basePositions[offset + 1],
        walkGeometry.basePositions[offset + 2],
      )
    }
    const matrix = walkGeometry.modelToLocal.elements

    for (const [vertices, phase] of [
      [walkGeometry.leftLeg, 0],
      [walkGeometry.rightLeg, Math.PI],
    ] as const) {
      const swing = Math.sin(cycle + phase)
      const hipAngle = -swing * 0.5 * gaitWeight
      const hipCos = Math.cos(hipAngle)
      const hipSin = Math.sin(hipAngle)
      const kneeAngle = Math.max(0, swing) * 0.9 * gaitWeight
      const kneeCos = Math.cos(kneeAngle)
      const kneeSin = Math.sin(kneeAngle)
      const kneeOffsetY = data.kneeY - data.hipY
      const kneeY = data.hipY + kneeOffsetY * hipCos
      const kneeZ = data.centerZ + kneeOffsetY * hipSin

      for (const vertex of vertices) {
        const hipWeight = vertex.weight
        const dy = vertex.y - data.hipY
        const dz = vertex.z - data.centerZ
        let y = data.hipY + dy * hipCos - dz * hipSin
        let z = data.centerZ + dy * hipSin + dz * hipCos

        if (vertex.lowerLeg) {
          const kneeDy = y - kneeY
          const kneeDz = z - kneeZ
          y = kneeY + kneeDy * kneeCos - kneeDz * kneeSin
          z = kneeZ + kneeDy * kneeSin + kneeDz * kneeCos
        }

        const x = vertex.x
        const offset = vertex.index * 3
        const base = walkGeometry.basePositions
        const localX = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]
        const localY = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]
        const localZ = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]
        position.setXYZ(
          vertex.index,
          base[offset] + (localX - base[offset]) * hipWeight,
          base[offset + 1] + (localY - base[offset + 1]) * hipWeight,
          base[offset + 2] + (localZ - base[offset + 2]) * hipWeight,
        )
      }
    }

    position.needsUpdate = true
    walkGeometry.geometry.computeVertexNormals()
  }
}

export default function Player({ onPositionChange, rootRef, combatTargetRef }: PlayerProps) {
  const player = useRef<THREE.Group>(null);
  const visualModel = useRef<THREE.Group>(null);
  const keys = useRef<Record<string, boolean>>({});
  const cameraZoom = useRef(1);
  const cameraYaw = useRef(Math.atan2(8, 11));
  const cameraPitch = useRef(Math.atan2(8, Math.hypot(8, 11)));
  const velocity = useRef(0);
  const gaitPhase = useRef(0);
  const gaitWeight = useRef(0);
  const jumpRequested = useRef(false);
  const lastCastSequence = useRef<number | null>(null);
  const castStartedAt = useRef(Number.NEGATIVE_INFINITY);
  const reportedPosition = useRef<[number, number]>([0, 0]);
  const { camera, gl } = useThree();
  const { scene } = useGLTF(warriorModelUrl);
  const modelData = useMemo<PlayerModelData>(() => {
    const clone = scene.clone(true);
    clone.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry = object.geometry.clone();
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    clone.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = bounds.getSize(new THREE.Vector3());
    clone.scale.setScalar(size.y > 0 ? 3.2 / size.y : 1);
    clone.updateMatrixWorld(true);
    const scaledBounds = new THREE.Box3().setFromObject(clone);
    const center = scaledBounds.getCenter(new THREE.Vector3());
    clone.position.set(-center.x, -scaledBounds.min.y, -center.z);
    clone.updateMatrixWorld(true);

    const worldToModel = clone.matrixWorld.clone().invert();
    const modelBounds = new THREE.Box3();
    const walkGeometries: WalkGeometry[] = [];
    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;

      const geometry = object.geometry;
      const position = geometry.getAttribute("position");
      const localToModel = worldToModel.clone().multiply(object.matrixWorld);
      const modelPositions = new Float32Array(position.count * 3);
      const basePositions = new Float32Array(position.count * 3);
      const point = new THREE.Vector3();
      for (let index = 0; index < position.count; index += 1) {
        const offset = index * 3;
        basePositions[offset] = position.getX(index);
        basePositions[offset + 1] = position.getY(index);
        basePositions[offset + 2] = position.getZ(index);
        point
          .fromBufferAttribute(position, index)
          .applyMatrix4(localToModel);
        modelPositions[offset] = point.x;
        modelPositions[offset + 1] = point.y;
        modelPositions[offset + 2] = point.z;
        modelBounds.expandByPoint(point);
      }

      walkGeometries.push({
        geometry,
        basePositions,
        modelPositions,
        modelToLocal: localToModel.invert(),
        leftLeg: [],
        rightLeg: [],
      });
    });

    const modelSize = modelBounds.getSize(new THREE.Vector3());
    const modelCenter = modelBounds.getCenter(new THREE.Vector3());
    const hipY = modelBounds.min.y + modelSize.y * 0.43;
    const kneeY = modelBounds.min.y + modelSize.y * 0.24;

    for (const walkGeometry of walkGeometries) {
      for (let index = 0; index < walkGeometry.modelPositions.length / 3; index += 1) {
        const offset = index * 3;
        const x = walkGeometry.modelPositions[offset];
        const y = walkGeometry.modelPositions[offset + 1];
        const z = walkGeometry.modelPositions[offset + 2];
        const height = y - modelBounds.min.y;
        if (height > modelSize.y * 0.49) continue;

        const lateralWeight = THREE.MathUtils.smoothstep(
          Math.abs(x - modelCenter.x),
          modelSize.x * 0.08,
          modelSize.x * 0.24,
        );
        const bodyFade = 1 - THREE.MathUtils.smoothstep(
          height,
          modelSize.y * 0.36,
          modelSize.y * 0.49,
        );
        const weight = lateralWeight * bodyFade;
        if (weight < 0.05) continue;

        const vertex = {
          index,
          x,
          y,
          z,
          weight,
          lowerLeg: y < kneeY,
        };
        (x < modelCenter.x ? walkGeometry.leftLeg : walkGeometry.rightLeg).push(vertex);
      }
    }

    return {
      model: clone,
      baseY: clone.position.y,
      walkGeometries,
      hipY,
      kneeY,
      centerZ: modelCenter.z,
    };
  }, [scene]);
  const model = modelData.model;
  const modelBaseY = modelData.baseY;

  useEffect(() => {
    let rotating = false;
    const down = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        event.preventDefault();
        if (!keys.current.Space) jumpRequested.current = true;
      }
      keys.current[event.code] = true;
      if (event.repeat) return;
      if (event.code === "Equal" || event.code === "NumpadAdd") {
        cameraZoom.current = THREE.MathUtils.clamp(
          cameraZoom.current - 0.2,
          0.55,
          12,
        );
      }
      if (event.code === "Minus" || event.code === "NumpadSubtract") {
        cameraZoom.current = THREE.MathUtils.clamp(
          cameraZoom.current + 0.2,
          0.55,
          12,
        );
      }
    };
    const up = (event: KeyboardEvent) => {
      keys.current[event.code] = false;
    };
    const blur = () => {
      keys.current = {};
      jumpRequested.current = false;
      rotating = false;
    };
    const zoom = (event: WheelEvent) => {
      event.preventDefault();
      cameraZoom.current = THREE.MathUtils.clamp(
        cameraZoom.current + event.deltaY * 0.0015,
        0.55,
        12,
      );
    };
    const pointerDown = (event: PointerEvent) => {
      if (event.button !== 2) return;
      event.preventDefault();
      rotating = true;
      gl.domElement.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (!rotating) return;
      cameraYaw.current -= event.movementX * 0.005;
      cameraPitch.current = THREE.MathUtils.clamp(
        cameraPitch.current - event.movementY * 0.005,
        0.14,
        1.28,
      );
    };
    const pointerUp = (event: PointerEvent) => {
      if (event.button !== 2) return;
      rotating = false;
      if (gl.domElement.hasPointerCapture(event.pointerId)) {
        gl.domElement.releasePointerCapture(event.pointerId);
      }
    };
    const pointerCancel = () => {
      rotating = false;
    };
    const preventContextMenu = (event: MouseEvent) => event.preventDefault();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    gl.domElement.addEventListener("wheel", zoom, { passive: false });
    gl.domElement.addEventListener("pointerdown", pointerDown);
    gl.domElement.addEventListener("pointermove", pointerMove);
    gl.domElement.addEventListener("pointerup", pointerUp);
    gl.domElement.addEventListener("pointercancel", pointerCancel);
    gl.domElement.addEventListener("contextmenu", preventContextMenu);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      gl.domElement.removeEventListener("wheel", zoom);
      gl.domElement.removeEventListener("pointerdown", pointerDown);
      gl.domElement.removeEventListener("pointermove", pointerMove);
      gl.domElement.removeEventListener("pointerup", pointerUp);
      gl.domElement.removeEventListener("pointercancel", pointerCancel);
      gl.domElement.removeEventListener("contextmenu", preventContextMenu);
    };
  }, [gl]);

  useFrame(({ clock }, delta) => {
    if (!player.current) return;
    const frameDelta = Math.min(delta, 0.04);
    const target = combatTargetRef.current
    if (target?.castSequence !== null && target && target.castSequence !== lastCastSequence.current) {
      lastCastSequence.current = target.castSequence
      castStartedAt.current = clock.elapsedTime
    }
    const castElapsed = clock.elapsedTime - castStartedAt.current
    const castProgress = target?.castSequence !== null && target
      ? THREE.MathUtils.clamp(castElapsed / target.castDuration, 0, 1)
      : 1
    const isCasting = !!target && target.castSequence !== null && castProgress < 1
    const castPose = isCasting ? Math.sin(castProgress * Math.PI) : 0

    const forwardInput =
      Number(!!(keys.current.KeyS || keys.current.ArrowDown)) -
      Number(!!(keys.current.KeyW || keys.current.ArrowUp));
    const strafeInput =
      Number(!!(keys.current.KeyD || keys.current.ArrowRight)) -
      Number(!!(keys.current.KeyA || keys.current.ArrowLeft));
    const sinYaw = Math.sin(cameraYaw.current);
    const cosYaw = Math.cos(cameraYaw.current);
    const movement = new THREE.Vector3(
      strafeInput * cosYaw + forwardInput * sinYaw,
      0,
      -strafeInput * sinYaw + forwardInput * cosYaw,
    );

    let isAutoMoving = false
    if (target?.approachRange !== null && target) {
      const dx = target.model.position.x - player.current.position.x
      const dz = target.model.position.z - player.current.position.z
      const distance = Math.hypot(dx, dz)
      if (distance > target.approachRange) {
        movement.set(dx, 0, dz)
        isAutoMoving = true
      } else {
        movement.set(0, 0, 0)
      }
    }
    const isMoving = movement.lengthSq() > 0;
    const isSprinting = keys.current.ShiftLeft || keys.current.ShiftRight;
    if (isMoving) gaitPhase.current += frameDelta * (isSprinting ? 13 : 8);
    const cycle = gaitPhase.current;
    const previousGaitWeight = gaitWeight.current;
    gaitWeight.current = THREE.MathUtils.damp(
      gaitWeight.current,
      isMoving ? 1 : 0,
      isMoving ? 14 : 8,
      frameDelta,
    );
    if (gaitWeight.current > 0.001 || previousGaitWeight > 0.001) {
      applyWalkPose(modelData, gaitWeight.current, cycle);
    }
    if (isMoving) {
      movement.normalize();
      const speed = isAutoMoving ? 9 : isSprinting ? 16 : 8;
      player.current.position.addScaledVector(movement, speed * frameDelta);
    }
    if (target || isMoving) {
      const angle = target
        ? Math.atan2(target.model.position.x - player.current.position.x, target.model.position.z - player.current.position.z)
        : Math.atan2(movement.x, movement.z);
      let rotationDifference = angle - player.current.rotation.y;
      rotationDifference = Math.atan2(
        Math.sin(rotationDifference),
        Math.cos(rotationDifference),
      );
      player.current.rotation.y +=
        rotationDifference * Math.min(frameDelta * 10, 1);
    }

    if (visualModel.current) {
      visualModel.current.position.y = modelBaseY + (isMoving
        ? Math.abs(Math.sin(cycle * 2)) * 0.06
        : Math.sin(clock.elapsedTime * 1.5) * 0.015)
      visualModel.current.rotation.z = isMoving
        ? Math.sin(cycle) * 0.025
        : castPose * 0.035
    }

    const ground = terrainHeight(
      player.current.position.x,
      player.current.position.z,
    );
    if (jumpRequested.current) {
      if (player.current.position.y <= ground + 0.02) velocity.current = 10.5;
      jumpRequested.current = false;
    }
    velocity.current -= 25 * frameDelta;
    player.current.position.y += velocity.current * frameDelta;
    if (player.current.position.y < ground) {
      player.current.position.y = ground;
      velocity.current = 0;
    }

    const x = player.current.position.x;
    const z = player.current.position.z;
    if (
      movement.lengthSq() > 0 &&
      Math.hypot(
        x - reportedPosition.current[0],
        z - reportedPosition.current[1],
      ) >= 0.5
    ) {
      reportedPosition.current = [x, z];
      onPositionChange([x, z]);
    }

    const cameraDistance = 15.8 * cameraZoom.current;
    const horizontalDistance = cameraDistance * Math.cos(cameraPitch.current);
    const cameraTarget = new THREE.Vector3(
      player.current.position.x +
        Math.sin(cameraYaw.current) * horizontalDistance,
      player.current.position.y +
        Math.sin(cameraPitch.current) * cameraDistance,
      player.current.position.z +
        Math.cos(cameraYaw.current) * horizontalDistance,
    );
    camera.position.lerp(cameraTarget, Math.min(frameDelta * 6, 1));
    camera.lookAt(
      player.current.position.x,
      player.current.position.y + 1,
      player.current.position.z,
    );
  });

  return (
    <group
      ref={(node) => {
        player.current = node;
        rootRef.current = node;
      }}
      position={[0, terrainHeight(0, 0), 0]}
      scale={1.1}
    >
      <primitive ref={visualModel} object={model} />
    </group>
  );
}
