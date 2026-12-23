// Glue the small pieces of each body part into one mesh per material,
// so the headset has far fewer things to draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Groups marked userData.joint move on their own and are baked separately.
export function bake(part) {
  part.updateMatrixWorld(true);
  const inverse = part.matrixWorld.clone().invert();
  const byMaterial = new Map(), meshes = [], joints = [];
  const visit = (o) => {
    for (const child of o.children) {
      if (child.userData.joint) { joints.push(child); continue; }
      if (child.isMesh && !child.userData.keep) {
        const g = child.geometry.clone().applyMatrix4(inverse.clone().multiply(child.matrixWorld));
        if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
        byMaterial.get(child.material).push(g);
        meshes.push(child);
      }
      visit(child);
    }
  };
  visit(part);
  meshes.forEach((m) => m.removeFromParent());
  for (const [material, list] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = meshes.some((m) => m.castShadow);
    part.add(mesh);
  }
  joints.forEach(bake);
}
