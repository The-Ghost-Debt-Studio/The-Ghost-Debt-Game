import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { loadCachedGlb } from "@/core/areaLoader";
import { villageBrandTextureUrl } from "./VillageBrandLibrary";

/**
 * The comb from the servants' hut: a plain wooden one (tools/areas/build-comb.py), with ច
 * scratched into it (tools/build-chanthou-clues.mjs), and the long hair that came out with it.
 */
export async function loadHutComb(scene: Scene): Promise<AssetContainer> {
  const url = `${import.meta.env.BASE_URL}assets/ep1/hut_comb.glb`;
  return loadCachedGlb(url, scene, "ep1_hut_comb");
}

/** A glTF laid face up, stood as the comb is held: teeth down local Y, its letter to local -Z. */
const FACE_UP_TO_HELD = Quaternion.FromRotationMatrix(
  Matrix.FromValues(-1, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0, 0, 0, 0, 0, 1),
);

export function makeHutComb(asset: AssetContainer, rand: () => number): TransformNode {
  const scene = asset.scene;
  const root = new TransformNode("hut_comb", scene);
  const held = new TransformNode("hut_comb_held", scene);
  held.parent = root;
  held.rotationQuaternion = FACE_UP_TO_HELD.clone();
  dressComb(asset, held, "hut_comb_wood", "M_hut_comb_wood");

  // A few hairs still caught between the teeth, trailing away from them.
  const paths: Vector3[][] = [];
  for (let i = 0; i < 22; i++) {
    const x = (Math.floor(rand() * 30) - 14.5) * 0.00358;
    const length = 0.05 + rand() ** 2 * 0.16;
    const bend = (rand() - 0.5) * 2.4;
    const curl = 2 + rand() * 3;
    const phase = rand() * 6;
    paths.push(
      strand(26, (s) => [
        x + bend * length * s * s * 0.6 + Math.sin(s * curl + phase) * 0.006 * s,
        -0.005 - s * length * Math.cos(bend * s * 0.7),
        Math.sin(s * 9 + phase) * 0.0016 * (1 - s) + 0.0015 * s,
      ]),
    );
  }
  const hair = hairMesh("hut_comb_hairs", paths, scene);
  hair.parent = root;
  root.rotation.set(0.2, 0.9, 1.25);
  // Larger than a real one (18 cm): it has to be found on dark leaves from standing height.
  root.scaling.setAll(1.45);
  return root;
}

/**
 * The same comb lying face up, its ច on top: the one Yay Mey kept in her camphor chest in the
 * attic. No hair is caught in it; she kept it clean.
 */
export function makeLyingComb(asset: AssetContainer, name: string): TransformNode {
  const root = new TransformNode(name, asset.scene);
  dressComb(asset, root, `${name}_wood`, `M_${name}_wood`);
  return root;
}

/** Adds the comb's glTF to the scene under `parent`, in its old teak with the letter cut in. */
function dressComb(
  asset: AssetContainer,
  parent: TransformNode,
  meshName: string,
  materialName: string,
): void {
  const scene = asset.scene;
  asset.addAllToScene();
  const map = (id: "comb_wood_bc" | "comb_wood_n") =>
    new Texture(villageBrandTextureUrl(id), scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  const wood = new PBRMaterial(materialName, scene);
  wood.albedoTexture = map("comb_wood_bc");
  wood.bumpTexture = map("comb_wood_n");
  wood.albedoTexture.anisotropicFilteringLevel = 8;
  wood.invertNormalMapX = true;
  // Old teak, dark with years of hair oil.
  wood.albedoColor = new Color3(0.62, 0.5, 0.4);
  wood.roughness = 0.46;
  wood.metallic = 0;
  wood.maxSimultaneousLights = 8;
  for (const node of asset.rootNodes) node.parent = parent;
  for (const mesh of asset.meshes) {
    if (!mesh.getTotalVertices()) continue;
    mesh.name = meshName;
    mesh.material = wood;
    mesh.isPickable = false;
    mesh.metadata = { glowOnly: true };
    mesh.receiveShadows = true;
  }
}

/** A thin, loose coil of long shed hair on the wet leaves at the foot of the hut's ladder. */
export function makeShedHair(scene: Scene, rand: () => number): TransformNode {
  const root = new TransformNode("hut_wet_hair_tangle", scene);
  const paths: Vector3[][] = [];
  for (let i = 0; i < 46; i++) {
    // Shed together, most lie one way: along the same loose coil, a few strayed from it.
    const stray = i % 9 === 0 ? 1 : 0.28;
    const from = -0.9 + (rand() - 0.5) * 1.5 * stray;
    const turn = 2.4 + rand() * 2.6;
    const size = 0.055 + (rand() - 0.5) * 0.05;
    const dx = (rand() - 0.5) * 0.05 * stray;
    const dz = (rand() - 0.5) * 0.05 * stray;
    const open = 0.035 + rand() * 0.06;
    const phase = rand() * 6;
    paths.push(
      strand(34, (s) => {
        const a = from + turn * s;
        const r = size + open * s * s + Math.sin(s * 7 + phase) * 0.004;
        return [
          dx + Math.cos(a) * r * 1.35,
          0.002 + 0.003 * Math.abs(Math.sin(s * 8 + phase)),
          dz + Math.sin(a) * r * 0.8,
        ];
      }),
    );
  }
  hairMesh("hut_wet_hair_mesh", paths, scene).parent = root;
  return root;
}

function strand(steps: number, at: (s: number) => [number, number, number]): Vector3[] {
  return Array.from({ length: steps + 1 }, (_, k) => new Vector3(...at(k / steps)));
}

/** Wet black hair: strands hardly thicker than real ones, finer still towards their ends. */
function hairMesh(name: string, paths: Vector3[][], scene: Scene): Mesh {
  const strands = paths.map((path, i) =>
    CreateTube(
      `${name}_${i}`,
      {
        path,
        tessellation: 3,
        radiusFunction: (k) => 0.00034 * (1 - 0.75 * (k / (path.length - 1)) ** 2),
      },
      scene,
    ),
  );
  const mesh = Mesh.MergeMeshes(strands, true, true)!;
  mesh.name = name;
  const hair = new PBRMaterial(`M_${name}`, scene);
  hair.albedoColor = new Color3(0.012, 0.01, 0.009);
  hair.roughness = 0.38;
  hair.metallic = 0;
  hair.maxSimultaneousLights = 8;
  mesh.material = hair;
  mesh.isPickable = false;
  return mesh;
}
