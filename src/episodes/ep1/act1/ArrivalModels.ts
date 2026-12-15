import type { Scene } from "@babylonjs/core/scene";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { RelicCraft } from "@/shared/RelicCraft";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";
import { WallTelephone } from "./WallTelephone";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** The family have left: their note, a hall telephone and a real-branded blessed safety matchbox. */
export class ArrivalModels {
  readonly note;
  readonly phone;
  readonly receiver;
  readonly matches;
  private readonly telephone: WallTelephone;
  constructor(scene: Scene) {
    const c = new RelicCraft(scene);

    const makeWebpPbr = (
      name: string,
      bcUrl: string,
      nUrl: string | null,
      hex: string,
      roughness: number,
      metallic = 0,
      bumpLevel = 1.0,
      clamp = false,
    ): PBRMaterial => {
      const m = new PBRMaterial(name, scene);
      const wrap = clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
      const bc = new Texture(bcUrl, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      bc.wrapU = wrap;
      bc.wrapV = wrap;
      bc.anisotropicFilteringLevel = 4;
      m.albedoTexture = bc;
      if (nUrl) {
        const nt = new Texture(nUrl, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
        nt.wrapU = wrap;
        nt.wrapV = wrap;
        nt.level = bumpLevel;
        m.bumpTexture = nt;
      }
      m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      m.roughness = roughness;
      m.metallic = metallic;
      m.maxSimultaneousLights = 8;
      return m;
    };

    const wood = makeWebpPbr(
      "M_arrival_table_teak",
      villageBrandTextureUrl("prop_teak_aged_bc"),
      villageBrandTextureUrl("prop_teak_aged_n"),
      "#b8a894",
      0.8,
      0,
      1.2,
    );
    const table = c.root("arrival_note_table", [2.7, 0, -2.6]);
    c.box(table, "arrival_table_top", [0.65, 0.06, 0.5], [0, 0.75, 0], wood);
    for (const x of [-0.25, 0.25])
      for (const z of [-0.18, 0.18])
        c.box(table, "arrival_table_leg", [0.055, 0.72, 0.055], [x, 0.36, z], wood);
    this.note = c.root("arrival_note", [2.7, 0.784, -2.6]);
    // Photorealistic aged Cambodian exercise-book paper with real Khmer handwritten note from Mak Yey
    const noteMat = new PBRMaterial("M_arrival_mak_yey_note_real", scene);
    const noteTex = new Texture(
      villageBrandTextureUrl("mak_yey_note_real"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    noteTex.wrapU = Texture.CLAMP_ADDRESSMODE;
    noteTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    noteTex.anisotropicFilteringLevel = 4;
    const noteBump = new Texture(
      villageBrandTextureUrl("paper_fiber_n"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    noteBump.level = 0.7;
    noteMat.albedoTexture = noteTex;
    noteMat.bumpTexture = noteBump;
    noteMat.albedoColor = new Color3(0.92, 0.9, 0.86);
    noteMat.roughness = 0.92;
    noteMat.metallic = 0;
    noteMat.maxSimultaneousLights = 8;
    const sheet = CreateBox(
      "arrival_note_paper",
      { width: 0.24, height: 0.003, depth: 0.3 },
      scene,
    );
    sheet.parent = this.note;
    sheet.rotation.y = 0.08;
    sheet.material = noteMat;
    const telephone = (this.telephone = new WallTelephone(scene));
    this.phone = telephone.root;
    this.receiver = telephone.receiver;

    // Real-branded vintage Jönköpings Westra / Elephant Safety Matches (Straits & F.M.S.)
    // on the hall altar step before Sok's photograph, tied in twisted crimson sacred thread!
    this.matches = c.root("arrival_blessed_matches", [-0.05, 3.6125, -16.97]);
    const sleeveBodyMat = makeWebpPbr(
      "M_arrival_match_sleeve_body",
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      villageBrandTextureUrl("paper_fiber_n"),
      "#b8aa8a",
      0.9,
      0,
      0.7,
    );
    const matchLabelMat = makeWebpPbr(
      "M_arrival_match_label_real",
      studioBrandTextureUrl("matchbox_label"),
      villageBrandTextureUrl("paper_fiber_n"),
      "#786e5c",
      0.9,
      0,
      0.65,
      true,
    );
    const strikerMat = makeWebpPbr(
      "M_arrival_match_striker",
      villageBrandTextureUrl("prop_dark_iron_bc"),
      villageBrandTextureUrl("prop_dark_iron_n"),
      "#6e3c2c",
      0.96,
      0,
      1.35,
    );
    const trayWoodMat = makeWebpPbr(
      "M_arrival_match_tray",
      villageBrandTextureUrl("bamboo_culm_bc"),
      villageBrandTextureUrl("bamboo_culm_n"),
      "#c8b48c",
      0.88,
      0,
      0.85,
    );
    const matchHeadMat = c.mat("arrival_match_head", "#6e1812", 0.78, 0);
    const threadMat = makeWebpPbr(
      "M_arrival_blessed_thread",
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      villageBrandTextureUrl("aged_cotton_linen_n"),
      "#480806",
      0.96,
      0,
      1.15,
    );

    // Outer cardboard sleeve + real photographic Elephant Safety Matches top/bottom label panels
    c.box(this.matches, "arrival_matchbox", [0.095, 0.025, 0.065], [0, 0, 0], sleeveBodyMat);
    c.box(
      this.matches,
      "arrival_matchbox_art_top",
      [0.091, 0.0012, 0.061],
      [0, 0.0128, 0],
      matchLabelMat,
    );
    // Gritty dark-brown phosphorus striker strips along both long sides
    for (const z of [-0.0328, 0.0328]) {
      c.box(
        this.matches,
        "arrival_matchbox_striker",
        [0.088, 0.018, 0.0012],
        [0, 0, z],
        strikerMat,
      );
    }
    // Slightly pulled-out veneer inner match tray revealing real wooden matchsticks + red tips
    c.box(
      this.matches,
      "arrival_matchbox_drawer",
      [0.096, 0.021, 0.06],
      [0.014, 0, 0],
      trayWoodMat,
    );
    for (let k = -2; k <= 2; k++) {
      const mz = k * 0.0085;
      c.box(
        this.matches,
        `arrival_match_stick_${k}`,
        [0.022, 0.003, 0.003],
        [0.052, 0.002, mz],
        trayWoodMat,
      );
      c.sphere(
        this.matches,
        `arrival_match_tip_${k}`,
        [0.0055, 0.0042, 0.0042],
        [0.062, 0.002, mz],
        matchHeadMat,
      );
    }
    // Multi-loop crimson sacred blessing cord wrapped tightly around the matchbox + knot
    for (const x of [-0.003, 0, 0.003])
      c.tube(
        this.matches,
        "arrival_matchbox_red_thread",
        [
          [x, -0.013, -0.0335],
          [x, 0.0138, -0.0335],
          [x, 0.0138, 0.0335],
          [x, -0.013, 0.0335],
          [x, -0.013, -0.0335],
        ],
        0.0007,
        threadMat,
      );
    c.sphere(
      this.matches,
      "arrival_matchbox_knot",
      [0.008, 0.0035, 0.0045],
      [0, 0.0145, 0.009],
      threadMat,
    );
    for (const side of [-1, 1])
      c.tube(
        this.matches,
        "arrival_matchbox_thread_end",
        [
          [0, 0.0145, 0.009],
          [side * 0.01, 0.0145, 0.015],
          [side * 0.015, 0.0138, 0.012],
        ],
        0.0006,
        threadMat,
      );
    mergeRigidHierarchy(table);
    mergeRigidHierarchy(this.matches);
  }

  updateTelephoneCord(heldEnd: Vector3 | null): void {
    this.telephone.updateTelephoneCord(heldEnd);
  }
}
