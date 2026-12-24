import { LETTERS } from "@/episodes/ep1/data/letters";
import { paperSheet } from "@/ui/diegetic/paperProp";
import type { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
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
      bc.anisotropicFilteringLevel = 8;
      m.albedoTexture = bc;
      if (nUrl) {
        const nt = new Texture(nUrl, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
        nt.wrapU = wrap;
        nt.wrapV = wrap;
        nt.anisotropicFilteringLevel = 8;
        nt.level = bumpLevel;
        m.bumpTexture = nt;
      }
      m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      m.roughness = roughness;
      m.metallic = metallic;
      m.maxSimultaneousLights = 8;
      return m;
    };

    const uvBox = (
      parent: TransformNode,
      name: string,
      size: readonly [number, number, number],
      pos: readonly [number, number, number],
      mat: PBRMaterial,
      tile = 0.42,
      uvOffset: readonly [number, number] = [0, 0],
      rotateGrain = false,
    ): Mesh => {
      const m = c.box(parent, name, size, pos, mat);
      const uvs = m.getVerticesData(VertexBuffer.UVKind);
      if (uvs && uvs.length >= 48) {
        const [w, h, d] = size;
        const faceScales: [number, number][] = [
          [w / tile, h / tile],
          [w / tile, h / tile],
          [d / tile, h / tile],
          [d / tile, h / tile],
          [w / tile, d / tile],
          [w / tile, d / tile],
        ];
        for (let f = 0; f < 6; f++) {
          const [su, sv] = faceScales[f];
          for (let v = 0; v < 4; v++) {
            const idx = (f * 4 + v) * 2;
            const u = uvs[idx];
            const vv = uvs[idx + 1];
            if (rotateGrain) {
              uvs[idx] = vv * sv + uvOffset[0];
              uvs[idx + 1] = u * su + uvOffset[1];
            } else {
              uvs[idx] = u * su + uvOffset[0];
              uvs[idx + 1] = vv * sv + uvOffset[1];
            }
          }
        }
        m.setVerticesData(VertexBuffer.UVKind, uvs);
      }
      return m;
    };

    const tableTeak = makeWebpPbr(
      "M_arrival_table_teak",
      villageBrandTextureUrl("oa_teak_bc"),
      villageBrandTextureUrl("oa_teak_n"),
      "#a8947c",
      0.84,
      0.02,
      1.45,
    );
    const tableDarkWood = makeWebpPbr(
      "M_arrival_table_dark_wood",
      villageBrandTextureUrl("gate_aged_hardwood_bc"),
      villageBrandTextureUrl("gate_aged_hardwood_n"),
      "#7c6a58",
      0.9,
      0,
      1.5,
    );
    const tableIron = makeWebpPbr(
      "M_arrival_table_iron",
      villageBrandTextureUrl("forged_iron_bc"),
      villageBrandTextureUrl("forged_iron_n"),
      "#686460",
      0.58,
      0.8,
      1.3,
    );
    const table = c.root("arrival_note_table", [2.7, 0, -2.6]);
    // Recessed dark sub-board so plank seams read as real shadowed crevices
    uvBox(table, "arrival_table_subboard", [0.61, 0.012, 0.47], [0, 0.744, 0], tableDarkWood, 0.45);
    // Four distinct weathered teak planks (top flush at y = 0.78 m)
    const plankZs = [-0.186, -0.062, 0.062, 0.186];
    plankZs.forEach((pz, i) => {
      uvBox(
        table,
        `arrival_table_plank_${i}`,
        [0.56, 0.032, 0.118],
        [0, 0.764, pz],
        tableTeak,
        0.44,
        [i * 0.27, i * 0.19],
      );
    });
    // Cross-grain breadboard end-cleats pinned with wooden dowel pegs
    for (const sx of [-0.304, 0.304]) {
      uvBox(
        table,
        "arrival_table_cleat",
        [0.048, 0.036, 0.5],
        [sx, 0.762, 0],
        tableDarkWood,
        0.4,
        [sx > 0 ? 0.31 : 0.07, 0.13],
        true,
      );
      for (const pz of [-0.186, -0.062, 0.062, 0.186]) {
        uvBox(table, "arrival_table_peg", [0.012, 0.038, 0.012], [sx, 0.762, pz], tableTeak, 0.12);
      }
    }
    // Four-sided mortised apron frame + corner iron brackets and nail heads
    for (const sz of [-0.185, 0.185]) {
      uvBox(table, "arrival_table_apron_x", [0.47, 0.068, 0.028], [0, 0.704, sz], tableTeak, 0.4);
    }
    for (const sx of [-0.255, 0.255]) {
      uvBox(table, "arrival_table_apron_z", [0.028, 0.068, 0.33], [sx, 0.704, 0], tableTeak, 0.4);
    }
    for (const sx of [-0.255, 0.255]) {
      for (const sz of [-0.185, 0.185]) {
        const ox = sx > 0 ? 0.03 : -0.03;
        const oz = sz > 0 ? 0.03 : -0.03;
        uvBox(
          table,
          "arrival_table_bracket_x",
          [0.062, 0.028, 0.006],
          [sx - Math.sign(sx) * 0.03, 0.704, sz + oz * 0.86],
          tableIron,
          0.16,
        );
        uvBox(
          table,
          "arrival_table_bracket_z",
          [0.006, 0.028, 0.062],
          [sx + ox * 0.86, 0.704, sz - Math.sign(sz) * 0.03],
          tableIron,
          0.16,
        );
        for (const ny of [0.694, 0.714]) {
          c.box(
            table,
            "arrival_table_nail",
            [0.007, 0.007, 0.007],
            [sx - Math.sign(sx) * 0.044, ny, sz + oz * 0.96],
            tableIron,
          );
          c.box(
            table,
            "arrival_table_nail",
            [0.007, 0.007, 0.007],
            [sx + ox * 0.96, ny, sz - Math.sign(sz) * 0.044],
            tableIron,
          );
        }
        // Stepped/tapered leg: shoulder block, vertical-grain shaft, damp dirt-stained foot cuff
        uvBox(
          table,
          "arrival_table_leg_shoulder",
          [0.058, 0.14, 0.058],
          [sx, 0.67, sz],
          tableTeak,
          0.32,
          [sx > 0 ? 0.15 : 0.41, sz > 0 ? 0.22 : 0.05],
          true,
        );
        uvBox(
          table,
          "arrival_table_leg",
          [0.048, 0.48, 0.048],
          [sx, 0.36, sz],
          tableTeak,
          0.36,
          [sx > 0 ? 0.33 : 0.11, sz > 0 ? 0.08 : 0.29],
          true,
        );
        uvBox(
          table,
          "arrival_table_leg_foot",
          [0.052, 0.12, 0.052],
          [sx, 0.06, sz],
          tableDarkWood,
          0.28,
          [sx > 0 ? 0.07 : 0.27, sz > 0 ? 0.17 : 0.37],
          true,
        );
      }
    }
    // Lower H-stretchers
    for (const sx of [-0.255, 0.255]) {
      uvBox(
        table,
        "arrival_table_stretcher_z",
        [0.034, 0.042, 0.37],
        [sx, 0.19, 0],
        tableDarkWood,
        0.38,
        [sx > 0 ? 0.21 : 0.47, 0.09],
      );
    }
    uvBox(
      table,
      "arrival_table_stretcher_x",
      [0.51, 0.036, 0.042],
      [0, 0.19, 0],
      tableDarkWood,
      0.38,
      [0.14, 0.31],
    );
    this.note = c.root("arrival_note", [2.7, 0.784, -2.6]);
    const sheet = paperSheet(scene, "arrival_note_paper", LETTERS.arrival, { height: 0.3 });
    sheet.parent = this.note;
    sheet.position.y = -0.003;
    // Turned to whoever comes in from the road.
    sheet.rotation.y = Math.PI + 0.08;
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
