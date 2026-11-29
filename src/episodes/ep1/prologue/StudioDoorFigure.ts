import type { Scene } from "@babylonjs/core/scene";
import { Constants } from "@babylonjs/core/Engines/constants";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { seededRandom } from "@/audio/synth";

/** Canvas size of the door's frosted pane (its 0.57 x 1.01 m, at about 2.2 mm a pixel). */
const PANE = { width: 256, height: 448 };
/** Canvas size of the light under the door (the leaf's width, 20 cm out over the floor). */
const STRIP = { width: 512, height: 128 };

/**
 * The bathroom door seen from the back room, lit from behind by the bathroom's bulb
 * (beat 3): its frosted pane glows warm, brightest towards the bulb, and a strip of the
 * same light lies on the tiles under the leaf. When the woman stands behind it the
 * glass shows her as frosted glass shows anyone close behind it: a soft dark shape, head
 * and long hair and shoulders, darkest where she is nearest the glass, swaying a little
 * as she breathes; and the strip of light under the door is broken by her feet.
 */
export class StudioDoorFigure {
  private readonly glow: Mesh;
  private readonly figure: Mesh;
  private readonly strip: Mesh;
  private readonly feet: Mesh;
  private readonly glowMat: StandardMaterial;
  private readonly figureMat: StandardMaterial;
  private readonly stripMat: StandardMaterial;
  private readonly feetMat: StandardMaterial;
  private readonly figureRest: Vector3;
  /** 0 gone, 1 there: how present she is (eased). */
  private presence = 0;
  private want = 0;
  private time = 0;

  constructor(scene: Scene, door: TransformNode) {
    door.computeWorldMatrix(true);
    const pane = door.getChildMeshes(false).find((m) => /frosted_pane/.test(m.name));
    const leaf = door.getHierarchyBoundingVectors(true);
    const box = pane
      ? (pane.computeWorldMatrix(true), pane.getHierarchyBoundingVectors(true))
      : {
          min: new Vector3(leaf.min.x + 0.08, 1.01, leaf.min.z),
          max: new Vector3(leaf.max.x - 0.08, 2.02, leaf.max.z),
        };
    // The back room is south of the door (runtime +z): everything is laid on that side.
    const face = Math.max(box.max.z, box.min.z) + 0.0009;
    const width = box.max.x - box.min.x;
    const height = box.max.y - box.min.y;
    const middle = new Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, face);

    const plane = (name: string, w: number, h: number, at: Vector3) => {
      const mesh = CreatePlane(name, { width: w, height: h }, scene);
      mesh.position.copyFrom(at);
      // Turned to face the back room (a plane faces -z as made).
      mesh.rotation.y = Math.PI;
      mesh.isPickable = false;
      mesh.receiveShadows = false;
      return mesh;
    };
    const material = (name: string, texture: DynamicTexture, add: boolean) => {
      const m = new StandardMaterial(name, scene);
      m.disableLighting = true;
      m.diffuseColor = Color3.Black();
      m.specularColor = Color3.Black();
      // The texture is the light (its level set each frame): emissiveColor would be
      // added to it, not multiplied, so it stays black.
      m.emissiveColor = Color3.Black();
      m.emissiveTexture = texture;
      m.opacityTexture = texture;
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      m.alphaMode = add ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
      return m;
    };

    // The frosted pane, glowing with the bulb behind it.
    const glowTex = paneGlow(scene);
    this.glowMat = material("M_bath_door_glass_glow", glowTex, true);
    this.glow = plane("bath_door_glass_glow", width, height, middle);
    this.glow.material = this.glowMat;

    // Her shape on the glass: black, its alpha the shape, eased in and out.
    const figureTex = paneFigure(scene);
    this.figureMat = new StandardMaterial("M_bath_door_figure", scene);
    this.figureMat.disableLighting = true;
    this.figureMat.diffuseColor = Color3.Black();
    this.figureMat.emissiveColor = Color3.Black();
    this.figureMat.specularColor = Color3.Black();
    this.figureMat.opacityTexture = figureTex;
    this.figureMat.backFaceCulling = false;
    this.figureMat.disableDepthWrite = true;
    this.figureRest = middle.add(new Vector3(0, 0, 0.0006));
    this.figure = plane("bath_door_figure", width, height, this.figureRest);
    this.figure.material = this.figureMat;
    this.figure.visibility = 0;

    // The light under the door, and the same light broken by two feet.
    const floorAt = new Vector3(
      (leaf.min.x + leaf.max.x) / 2,
      0.003,
      Math.max(leaf.max.z, leaf.min.z) + 0.15,
    );
    const lay = (mesh: Mesh) => {
      mesh.rotation.set(Math.PI / 2, Math.PI, 0);
      return mesh;
    };
    const leafWidth = leaf.max.x - leaf.min.x - 0.02;
    this.stripMat = material("M_bath_door_underlight", underLight(scene, false), true);
    this.strip = lay(plane("bath_door_underlight", leafWidth, 0.3, floorAt));
    this.strip.material = this.stripMat;
    this.feetMat = material("M_bath_door_underlight_feet", underLight(scene, true), true);
    this.feet = lay(
      plane("bath_door_underlight_feet", leafWidth, 0.3, floorAt.add(new Vector3(0, 0.0005, 0))),
    );
    this.feet.material = this.feetMat;
    this.feet.visibility = 0;

    // They swing with the leaf (and are hidden whenever it is open).
    for (const mesh of [this.glow, this.figure, this.strip, this.feet]) mesh.setParent(door);
    this.figureRest = this.figure.position.clone();
  }

  /** Is she behind the glass (or coming or going)? */
  get present(): boolean {
    return this.want > 0 || this.presence > 0.02;
  }

  /** She is there, from now (eased over `seconds`; 0 for at once, when unseen). */
  show(seconds = 0): void {
    this.want = 1;
    if (seconds <= 0) this.presence = 1;
  }

  /** She is gone (at once: the bulb has dipped and come back without her). */
  hide(): void {
    this.want = 0;
    this.presence = 0;
  }

  /**
   * `light`: the bathroom bulb now (1 as it usually burns). `closed`: the door shut, so
   * that the glass and the gap under it are what Sora sees of that light.
   */
  update(dt: number, light: number, closed: boolean): void {
    this.time += dt;
    const t = this.time;
    this.presence += (this.want - this.presence) * Math.min(1, dt * 4);
    const lit = Math.max(0, light);
    for (const mesh of [this.glow, this.strip, this.feet, this.figure]) mesh.setEnabled(closed);
    if (!closed) return;
    // Tungsten light through frosted glass: warm, and flickering with the bulb.
    const level = (m: StandardMaterial, k: number) => {
      if (m.emissiveTexture) m.emissiveTexture.level = k * lit;
    };
    level(this.glowMat, 0.62);
    level(this.stripMat, 0.75);
    level(this.feetMat, 0.75);
    this.strip.visibility = 1 - this.presence;
    this.feet.visibility = this.presence;
    // Her shape is only a shape because the light is behind her.
    this.figure.visibility = this.presence * Math.min(1, lit * 1.1);
    // Standing, breathing: the slow sway of someone keeping still, the chest's rise.
    this.figure.position.set(
      this.figureRest.x + 0.0035 * Math.sin(t * 0.55) + 0.0012 * Math.sin(t * 1.9),
      this.figureRest.y + 0.0018 * Math.sin(t * 1.35),
      this.figureRest.z,
    );
    this.figure.scaling.y = 1 + 0.0045 * Math.sin(t * 1.35);
    this.figure.rotation.z = 0.008 * Math.sin(t * 0.31);
  }

  warmupMeshes(): AbstractMesh[] {
    return [this.glow, this.figure, this.strip, this.feet];
  }
}

/** The pane lit from behind: warm, brightest up towards the bulb (the bathroom's west). */
function paneGlow(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture("T_bath_door_glass_glow", PANE, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRandom(1408);
  c.clearRect(0, 0, PANE.width, PANE.height);
  // Seen from the back room the bulb is up and to the left of the door.
  const g = c.createRadialGradient(
    PANE.width * 0.1,
    -PANE.height * 0.15,
    20,
    PANE.width * 0.35,
    PANE.height * 0.35,
    PANE.height * 1.05,
  );
  g.addColorStop(0, "rgba(255,196,120,0.9)");
  g.addColorStop(0.45, "rgba(232,152,82,0.58)");
  g.addColorStop(1, "rgba(160,92,42,0.22)");
  c.fillStyle = g;
  c.fillRect(0, 0, PANE.width, PANE.height);
  // Frosting: the acid-etched glass is never even, a fine mottle over it.
  for (let i = 0; i < 2600; i++) {
    const a = rand() * 0.07;
    c.fillStyle = rand() < 0.5 ? `rgba(255,240,215,${a})` : `rgba(60,40,20,${a})`;
    const s = 1 + rand() * 3;
    c.fillRect(rand() * PANE.width, rand() * PANE.height, s, s);
  }
  // Grime in the corners of the frame and along the bottom.
  const edge = c.createLinearGradient(0, PANE.height * 0.75, 0, PANE.height);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(0,0,0,0.35)");
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = edge;
  c.fillRect(0, 0, PANE.width, PANE.height);
  c.globalCompositeOperation = "source-over";
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

/**
 * A woman 30–40 cm behind frosted glass, lit from behind and above: head a little bowed
 * and turned, long hair down over her shoulders, her shoulders and arms. Frosted glass
 * blurs anything not touching it, the more the further: a soft core, a wide halo.
 */
function paneFigure(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture("T_bath_door_figure", PANE, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  c.clearRect(0, 0, PANE.width, PANE.height);
  // The pane runs from 1.01 m (bottom) to 2.02 m (top): y = (2.02 - height) / 1.01 * 448.
  const y = (m: number) => ((2.02 - m) / 1.01) * PANE.height;
  const x = (m: number) => PANE.width / 2 + (m / 0.57) * PANE.width;
  // Her shoulders and arms, a hand's breadth further from the glass than her hair: the
  // right shoulder lower, the arms hanging close to her sides.
  const body = (alpha: number) => {
    c.fillStyle = `rgba(0,0,0,${alpha})`;
    c.beginPath();
    c.moveTo(x(-0.07), y(1.47));
    c.lineTo(x(0.0), y(1.47));
    c.quadraticCurveTo(x(0.11), y(1.42), x(0.18), y(1.34));
    c.lineTo(x(0.2), y(1.0));
    c.lineTo(x(-0.25), y(1.0));
    c.lineTo(x(-0.23), y(1.36));
    c.quadraticCurveTo(x(-0.16), y(1.43), x(-0.07), y(1.47));
    c.fill();
  };
  // Head small and bowed, tipped to her right; long hair down from it over her face and
  // breast in a narrowing fall, nearer the glass than the rest of her.
  const hair = (alpha: number) => {
    c.fillStyle = `rgba(0,0,0,${alpha})`;
    c.save();
    c.translate(x(-0.035), y(1.56));
    c.rotate(-0.22);
    c.beginPath();
    c.ellipse(0, 0, (0.07 / 0.57) * PANE.width, (0.098 / 1.01) * PANE.height, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.beginPath();
    c.moveTo(x(-0.1), y(1.62));
    c.bezierCurveTo(x(-0.14), y(1.5), x(-0.12), y(1.3), x(-0.11), y(1.08));
    c.lineTo(x(-0.07), y(1.04));
    c.lineTo(x(-0.02), y(1.07));
    c.lineTo(x(0.03), y(1.03));
    c.bezierCurveTo(x(0.05), y(1.3), x(0.06), y(1.48), x(0.03), y(1.63));
    c.closePath();
    c.fill();
  };
  // The glass scatters what is behind it: the further, the wider and fainter.
  c.filter = "blur(28px)";
  body(0.34);
  c.filter = "blur(13px)";
  body(0.6);
  c.filter = "blur(10px)";
  hair(0.5);
  c.filter = "blur(5px)";
  hair(0.6);
  c.filter = "none";
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

/**
 * The light under the door on the floor tiles: bright at the gap, falling away over
 * 30 cm. With `feet`, two bare feet stand just behind the gap: dark breaks in the line,
 * their shadows fanning out over the tiles.
 */
function underLight(scene: Scene, feet: boolean): DynamicTexture {
  const tex = new DynamicTexture(
    feet ? "T_bath_door_underlight_feet" : "T_bath_door_underlight",
    STRIP,
    scene,
    true,
  );
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  c.clearRect(0, 0, STRIP.width, STRIP.height);
  // Row 0 is the gap under the door; the light falls off into the room.
  const g = c.createLinearGradient(0, 0, 0, STRIP.height);
  g.addColorStop(0, "rgba(255,215,160,1)");
  g.addColorStop(0.06, "rgba(250,196,140,0.75)");
  g.addColorStop(0.3, "rgba(225,165,110,0.34)");
  g.addColorStop(0.65, "rgba(200,140,90,0.1)");
  g.addColorStop(1, "rgba(180,120,70,0)");
  c.fillStyle = g;
  c.fillRect(STRIP.width * 0.02, 0, STRIP.width * 0.96, STRIP.height);
  // The ends of the gap are darker (the jambs).
  const ends = c.createLinearGradient(0, 0, STRIP.width, 0);
  ends.addColorStop(0, "rgba(0,0,0,1)");
  ends.addColorStop(0.06, "rgba(0,0,0,0)");
  ends.addColorStop(0.94, "rgba(0,0,0,0)");
  ends.addColorStop(1, "rgba(0,0,0,1)");
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = ends;
  c.fillRect(0, 0, STRIP.width, STRIP.height);
  if (feet) {
    // Two feet, a hand's width apart, a little left of the middle: each cuts the line
    // (about 9 cm of it) and throws a shadow that widens into the room.
    c.filter = "blur(4px)";
    for (const [mid, half] of [
      [0.4, 0.052],
      [0.55, 0.05],
    ]) {
      c.fillStyle = "rgba(0,0,0,0.92)";
      c.beginPath();
      c.moveTo(STRIP.width * (mid - half), 0);
      c.lineTo(STRIP.width * (mid + half), 0);
      c.lineTo(STRIP.width * (mid + half * 1.9), STRIP.height);
      c.lineTo(STRIP.width * (mid - half * 1.9), STRIP.height);
      c.closePath();
      c.fill();
    }
    c.filter = "none";
  }
  c.globalCompositeOperation = "source-over";
  tex.hasAlpha = true;
  tex.update();
  return tex;
}
