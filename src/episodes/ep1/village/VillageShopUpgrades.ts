import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { swapMaterialAlbedoTexture, villageBrandTextureUrl } from "./VillageBrandLibrary";

/*
 * The road shops' share of the village's realism pass (VillageRealisticUpgrades.ts), on its own
 * so that the taxi ride's shops, which are these same shops, get it too.
 */

function hideMesh(mesh: Mesh): void {
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.setEnabled(false);
}

function worldBox(mesh: Mesh) {
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

/** The enamel pots and the bottles' glass. Returns the textures it loaded, to dispose of. */
export function refineShopMaterials(scene: Scene, container: AssetContainer): Texture[] {
  const swappedTextures: Texture[] = [];
  // =========================================================================
  // 1. CLEAN VINTAGE ENAMELWARE POT TEXTURE (fixes garish red-flame pot_enamel_01)
  // =========================================================================
  for (const mat of container.materials) {
    if (mat instanceof PBRMaterial && /^pot_enamel_01/i.test(mat.name)) {
      const t = swapMaterialAlbedoTexture(
        scene,
        mat.name,
        villageBrandTextureUrl("enamel_pot_clean"),
        {
          albedoColor: new Color3(0.88, 0.9, 0.94),
          roughness: 0.28,
          clearCoat: 0.52,
          defaultInvertY: false,
        },
      );
      if (t) swappedTextures.push(t);
    }
  }

  // Polish shop glass bottle materials so Barber, Noodle & Grocery glass looks damp and realistic
  const polishGlass = (
    matName: string,
    hex: string,
    alpha: number,
    roughness: number,
    clearCoatIntensity = 0.55,
  ) => {
    const mat = scene.getMaterialByName(matName);
    if (!(mat instanceof PBRMaterial)) return;
    mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = 0.04;
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.clearCoat.isEnabled = true;
    mat.clearCoat.intensity = clearCoatIntensity;
    mat.clearCoat.roughness = Math.max(0.08, roughness);
  };
  // Polish shop glass materials: subtle dark-tinted glass without blinding mirror pinpoints
  polishGlass("M_vroad_goods_glass", "#182226", 0.14, 0.1, 0.42);
  polishGlass("M_vroad_goods_glass_green", "#195e30", 0.46, 0.09, 0.55);
  polishGlass("M_vroad_goods_glass_amber", "#3d1c06", 0.42, 0.08, 0.55);
  return swappedTextures;
}

/** What `refineNoodleShop` made, under the parent it was given. */
export interface NoodleShopPieces {
  meshes: Mesh[];
  textures: Texture[];
  material: PBRMaterial | null;
}

/** Shop 0, the noodle shop: its cart's bowls turned again, its veranda's jars spaced out. */
export function refineNoodleShop(
  scene: Scene,
  container: AssetContainer,
  root: TransformNode,
  maxLights = 8,
): NoodleShopPieces {
  const meshes: Mesh[] = [];
  const textures: Texture[] = [];
  let material: PBRMaterial | null = null;
  const findMesh = (name: string): Mesh | undefined =>
    container.meshes.find((m): m is Mesh => m instanceof Mesh && m.name === name);

  // =========================================================================
  // 7. NOODLE SHOP FIXES (Images 3 & 4):
  //    - Rebuild the noodle cart's stoneware bowl stacks with clean glazed ceramic
  //      geometry & generous space away from the big soup stockpot (fixes the bowl
  //      stack that clipped into the pot and looked like a broken/chipped plate!).
  //    - Give clean breathing space between Shop 0's big rain jar, medium handled
  //      jar, wicker basket, and wooden crate on the left veranda.
  // =========================================================================
  const shiftWorld = (mesh: Mesh, dx: number, dy: number, dz: number): void => {
    mesh.computeWorldMatrix(true);
    const cur = mesh.getAbsolutePosition().clone();
    mesh.setAbsolutePosition(new Vector3(cur.x + dx, cur.y + dy, cur.z + dz));
    mesh.computeWorldMatrix(true);
  };

  const noodleBowlsMesh = findMesh("r6_noodle_cart_M_r7_stoneware_bowl");
  if (noodleBowlsMesh) {
    hideMesh(noodleBowlsMesh);
    const bowlMat = new PBRMaterial("M_vreal_noodle_stoneware_bowl", scene);
    const bowlBc = new Texture(
      villageBrandTextureUrl("stoneware_bowl_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bowlBc.wrapU = Texture.WRAP_ADDRESSMODE;
    bowlBc.wrapV = Texture.WRAP_ADDRESSMODE;
    bowlBc.anisotropicFilteringLevel = 4;
    const bowlN = new Texture(
      villageBrandTextureUrl("stoneware_bowl_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bowlN.wrapU = Texture.WRAP_ADDRESSMODE;
    bowlN.wrapV = Texture.WRAP_ADDRESSMODE;
    bowlN.level = 0.7;
    bowlMat.albedoTexture = bowlBc;
    bowlMat.bumpTexture = bowlN;
    bowlMat.albedoColor = Color3.FromHexString("#f2eee4").toLinearSpace();
    bowlMat.roughness = 0.24;
    bowlMat.metallic = 0.02;
    bowlMat.clearCoat.isEnabled = true;
    bowlMat.clearCoat.intensity = 0.62;
    bowlMat.clearCoat.roughness = 0.14;
    bowlMat.maxSimultaneousLights = maxLights;
    textures.push(bowlBc, bowlN);
    material = bowlMat;

    // Preserve the shallow stoneware dish holding the 4 limes inside the display case
    const limeDish = CreateLathe(
      "vreal_noodle_lime_dish",
      {
        shape: [
          new Vector3(0.0, 0.0, 0),
          new Vector3(0.052, 0.0, 0),
          new Vector3(0.072, 0.022, 0),
          new Vector3(0.066, 0.024, 0),
          new Vector3(0.046, 0.006, 0),
          new Vector3(0.0, 0.006, 0),
        ],
        tessellation: 28,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    limeDish.parent = root;
    limeDish.position.set(-0.475, 1.592, 57.872);
    limeDish.material = bowlMat;
    limeDish.isPickable = false;
    meshes.push(limeDish);

    // Two crisp, smoothly turned glazed ceramic noodle bowl stacks seated on the brushed-steel
    // counter (`y = 1.578`), along its front edge: clear of the display case's corner post
    // (x 0.08), of the soup pot, and of each other.
    const rB = 0.062;
    const hB = 0.048;
    const bowlProfile = [
      new Vector3(0.0, 0.004, 0),
      new Vector3(rB * 0.4, 0.004, 0),
      new Vector3(rB * 0.4, 0.0, 0),
      new Vector3(rB * 0.46, 0.0, 0),
      new Vector3(rB * 0.76, hB * 0.34, 0),
      new Vector3(rB * 0.96, hB * 0.78, 0),
      new Vector3(rB, hB, 0),
      new Vector3(rB - 0.004, hB + 0.001, 0),
      new Vector3(rB * 0.91, hB * 0.74, 0),
      new Vector3(rB * 0.68, hB * 0.28, 0),
      new Vector3(0.0, 0.008, 0),
    ];
    const stackSpecs: readonly [string, number, number, number][] = [
      ["front", 0.175, 57.565, 5],
      ["rear", 0.345, 57.56, 4],
    ];
    for (const [tag, sx, sz, count] of stackSpecs) {
      for (let bk = 0; bk < count; bk++) {
        const bowl = CreateLathe(
          `vreal_noodle_bowl_${tag}_${bk}`,
          {
            shape: bowlProfile,
            tessellation: 32,
            sideOrientation: Mesh.DOUBLESIDE,
          },
          scene,
        );
        bowl.parent = root;
        bowl.position.set(sx, 1.578 + bk * hB * 0.42, sz);
        bowl.material = bowlMat;
        bowl.isPickable = false;
        meshes.push(bowl);
      }
    }
  }

  // Shop 0 left veranda jars & baskets spacing (Image 4): pull big rain jar slightly forward-inward
  // away from the railing and medium jar, nudge medium handled jar back, and pull the rectangular
  // wicker basket + wooden crate cleanly clear of the big water jar belly!
  for (const m of container.meshes) {
    if (!(m instanceof Mesh) || !m.isVisible) continue;
    if (/^r6_shop_0_rain_(jar|lid_)/.test(m.name)) {
      shiftWorld(m, -0.08, 0, -0.14);
    } else if (/^vroad_shop_0_jar_handles/.test(m.name)) {
      shiftWorld(m, 0.04, 0, 0.11);
    } else if (/^vroad_shop_0_ph_wooden_crate_01/.test(m.name)) {
      shiftWorld(m, -0.08, 0, -0.12);
    } else if (/^vroad_shop_0_ph_wicker_basket_01/.test(m.name)) {
      const bb = worldBox(m);
      const oldBaseY = bb.minimumWorld.y;
      m.scaling.scaleInPlace(0.78);
      m.computeWorldMatrix(true);
      const afterScale = worldBox(m);
      shiftWorld(
        m,
        1.54 - afterScale.centerWorld.x,
        oldBaseY - afterScale.minimumWorld.y,
        58.08 - afterScale.centerWorld.z,
      );
    }
  }
  return { meshes, textures, material };
}
