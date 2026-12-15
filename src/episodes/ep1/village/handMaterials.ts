import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/** "close" fills the screen; "world" stands in its place, a few metres off. */
export type CloseUpDetail = "close" | "world";

/** Material maps baked to `<name>_bc`, `<name>_n` and `<name>_orm`. */
type BakedName =
  Extract<VillageBrandId, `${string}_orm`> extends `${infer Name}_orm` ? Name : never;

/**
 * The materials of a thing Sora works with her hands. The one in its place and the one held close
 * are made here alike, so they are the same thing; only the lights around them differ.
 */
export class HandMaterials {
  readonly all: PBRMaterial[] = [];
  readonly textures: (Texture | RawCubeTexture)[];

  constructor(
    private readonly scene: Scene,
    private readonly name: string,
    readonly detail: CloseUpDetail,
    private readonly reflection: RawCubeTexture,
  ) {
    this.textures = [reflection];
  }

  load(id: VillageBrandId, uScale = 1, vScale = uScale, level = 1): Texture {
    const texture = new Texture(
      villageBrandTextureUrl(id),
      this.scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    texture.uScale = uScale;
    texture.vScale = vScale;
    texture.level = level;
    texture.anisotropicFilteringLevel = 8;
    this.textures.push(texture);
    return texture;
  }

  plain(name: string, tint: string, metallic: number, roughness: number): PBRMaterial {
    const m = new PBRMaterial(`M_${this.name}_${name}`, this.scene);
    m.albedoColor = Color3.FromHexString(tint).toLinearSpace();
    m.metallic = metallic;
    m.roughness = roughness;
    m.reflectionTexture = this.reflection;
    m.maxSimultaneousLights = this.detail === "close" ? 2 : 8;
    this.all.push(m);
    return m;
  }

  /** A photographed surface, tinted. */
  surface(
    name: string,
    map: "prop_antique_brass" | "prop_dark_iron" | "al_rosewood",
    look: {
      tint: string;
      metallic: number;
      roughness: number;
      tile?: [u: number, v: number];
      bump: number;
    },
  ): PBRMaterial {
    const m = this.plain(name, look.tint, look.metallic, look.roughness);
    const [u, v] = look.tile ?? [1, 1];
    m.albedoTexture = this.load(`${map}_bc`, u, v);
    m.bumpTexture = this.load(`${map}_n`, u, v, look.bump);
    return m;
  }

  /** A surface drawn for this one thing, `count` times over where parts are lit by themselves. */
  baked(map: BakedName, count = 1): PBRMaterial[] {
    const bc = this.load(`${map}_bc`);
    const n = this.load(`${map}_n`);
    const orm = this.load(`${map}_orm`);
    return Array.from({ length: count }, (_, i) => {
      const m = this.plain(`${map}_${i}`, "#ffffff", 1, 1);
      m.albedoTexture = bc;
      m.bumpTexture = n;
      m.metallicTexture = orm;
      m.useRoughnessFromMetallicTextureAlpha = false;
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useMetallnessFromMetallicTextureBlue = true;
      m.useAmbientOcclusionFromMetallicTextureRed = true;
      return m;
    });
  }
}
