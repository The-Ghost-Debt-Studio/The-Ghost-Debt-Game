import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { easeBetween } from "@/shared/motion/spring";
import { Notice } from "@/shared/notice";
import { Tumble } from "@/shared/motion/tumble";
import { wisp } from "../act1/FuneralRoom";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import {
  BOWL_CLATTER_SPOT,
  DOOR_KNOCK_SPOT,
  HOUSE_FLOOR,
  OVERHEAD_STEPS_ROUTE,
  PHOTO_DROP_SPOT,
  WARDROBE_KNOCK_SPOT,
  hauntFlag,
  onHouseFloor,
  type VillageHauntId,
} from "../data/villageHaunts";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

export type PoltergeistEventId =
  "doorKnock" | "wardrobeKnock" | "photoDrop" | "bowlClatter" | "overheadSteps";

type ActiveRun = (t: number, dt: number) => boolean;

/**
 * Unseen physical house disturbances replacing excess direct ghost spawns in Act I:
 * - `doorKnock`: deliberate 3-knock cadence from inside Yay Mey's shut door, physically
 *   shuddering the wooden door panel with a puff of ceiling dust falling from the lintel.
 * - `wardrobeKnock`: two sharp hollow knuckle raps from inside the wardrobe in Sok's study.
 * - `photoDrop`: framed corridor family photograph tilts, snaps off its brass nail behind Sora
 *   with a sharp wood crack + glass crunch, drops onto the teak planks, and stays fallen.
 * - `bowlClatter`: antique brass bowl perched on a hall wall shelf slides off, bounces onto
 *   the floor, rolls across the dark planks with metallic clatter, and remains overturned.
 * - `overheadSteps`: slow, wet bare footsteps pacing across the upstairs ceiling floorboards
 *   directly above Sora during the funeral vigil, shaking fine dust down between the joists.
 *
 * Nothing resets: fallen frames and overturned bowls persist across saves via flags.
 */
export class HousePoltergeist {
  private time = 0;
  private runs: ActiveRun[] = [];
  private readonly photoRoot: TransformNode;
  private readonly photoCrackOverlay: Mesh;
  private readonly photoGlassShards: TransformNode;
  private readonly bowlRoot: TransformNode;
  private readonly bowlSpillAftermath: TransformNode;
  private readonly dustBurst: ParticleSystem | null = null;
  private knockDoorMesh: AbstractMesh | null = null;
  private knockDoorRestPos: Vector3 | null = null;
  private knockDoorRestRotY = 0;
  /** Kanha's rocking chair, rocking by itself: harder whenever Sora is not looking at it. */
  private chair: TransformNode | null = null;
  private chairRest: Quaternion | null = null;
  private chairPhase = 0;
  private chairSwing = 0.03;
  private chairLastSign = 0;
  /** How long Sora has been looking at it. */
  private chairWatched = 0;
  private photoSlipped = false;
  private readonly toChair = new Vector3();
  /** Is this point in Sora's view, with nothing in front of it? (VillageHorrorDirector.) */
  sees: (point: Vector3) => boolean = () => true;
  /** It called her and she never looked: it may happen again. */
  onMissed: (id: VillageHauntId) => void = () => {};
  /** Subtle dread-score sting hook wired by VillageHorrorDirector. */
  onImpact: (kind: "drop" | "shock" | "rise", volume: number) => void = () => {};
  private readonly gaze = new Vector3();

  constructor(
    private readonly game: Game,
    private readonly villageAudio: VillageAudio | null,
    private readonly lights: VillageLights | null = null,
  ) {
    const scene = game.scene;
    const { root: photoRoot, crack, shards } = this.buildCorridorPhoto(scene);
    this.photoRoot = photoRoot;
    this.photoCrackOverlay = crack;
    this.photoGlassShards = shards;
    const { root: bowlRoot, spill } = this.buildHallBowl(scene);
    this.bowlRoot = bowlRoot;
    this.bowlSpillAftermath = spill;

    if (typeof document !== "undefined") {
      this.dustBurst = this.createDustSystem(scene);
    }

    // Restore persistent aftermath state on reload (fallen props stay fallen!)
    if (game.flags.get(hauntFlag("photoDrop"), false)) {
      this.seatPhotoFallen();
    }
    if (game.flags.get(hauntFlag("bowlClatter"), false)) {
      this.seatBowlFallen();
    }
  }

  /** Resolves scene door leaf mesh once area meshes are loaded. */
  bindScene(): void {
    const scene = this.game.scene;
    const door =
      scene.getMeshByName("door_yaymey_leaf") ??
      scene.meshes.find((m) => /^door_yaymey/i.test(m.name)) ??
      null;
    if (door) {
      this.knockDoorMesh = door;
      this.knockDoorRestPos = door.position.clone();
      this.knockDoorRestRotY = door.rotation.y;
    }
    const chair = scene.getTransformNodeByName("kanha_rocking_chair");
    if (chair) {
      this.chair = chair;
      this.chairRest = (
        chair.rotationQuaternion ?? Quaternion.FromEulerVector(chair.rotation)
      ).clone();
    }
  }

  /**
   * Nobody sits in Kanha's chair, yet it rocks, the runners creaking at each end of the swing.
   * It is rocking hard when Sora turns to it and goes on long enough for her to be sure of it;
   * then it slows and stops, as if whoever sat there had put a foot down. Her back turned, it
   * starts again.
   */
  private rockChair(dt: number): void {
    const chair = this.chair;
    const rest = this.chairRest;
    if (!chair || !rest) return;
    const cam = this.game.camera;
    chair.getAbsolutePosition().subtractToRef(cam.globalPosition, this.toChair);
    const distance = this.toChair.length();
    if (distance > 14) return;
    cam.getDirectionToRef(Vector3.Forward(), this.gaze);
    const watched = Vector3.Dot(this.gaze, this.toChair) / Math.max(distance, 1e-3) > 0.55;
    this.chairWatched = watched
      ? this.chairWatched + dt
      : Math.max(0, this.chairWatched - dt * 0.6);
    const stopped = this.chairWatched > 2.6;
    const target = stopped ? 0 : distance < 8 ? 0.11 : 0.06;
    this.chairSwing += (target - this.chairSwing) * (1 - Math.exp(-dt * (stopped ? 1.5 : 0.9)));
    this.chairPhase += (dt * (Math.PI * 2)) / 1.9;
    const tilt = Math.sin(this.chairPhase) * this.chairSwing;
    // The rockers run along the chair's own z: it pitches about its own x.
    const pitch = Quaternion.RotationAxis(Vector3.RightReadOnly, tilt);
    chair.rotationQuaternion = rest.multiply(pitch);
    const sign = Math.sign(Math.cos(this.chairPhase));
    if (sign !== this.chairLastSign) {
      this.chairLastSign = sign;
      if (this.chairSwing > 0.045 && distance < 9)
        this.villageAudio?.play(
          "woodCreak",
          chair.getAbsolutePosition(),
          0.5 + this.chairSwing * 5,
          0.82,
        );
    }
  }

  get active(): boolean {
    return this.runs.length > 0;
  }

  /** Sora has gone off, out of the room or down the stairs: it does not go on without her. */
  private leftBehind(at: Vector3, metres: number): boolean {
    const feet = this.game.player.feet;
    return !onHouseFloor(feet) || Math.hypot(feet.x - at.x, feet.z - at.z) > metres;
  }

  update(dt: number): void {
    this.time += dt;
    this.rockChair(dt);
    if (this.runs.length === 0) return;
    const remaining: ActiveRun[] = [];
    for (const run of this.runs) {
      if (!run(this.time, dt)) remaining.push(run);
    }
    this.runs = remaining;
  }

  /**
   * Two knocks from inside the shut room, again and again until Sora turns to the door. Then three
   * blows that shake it in its frame.
   */
  triggerDoorKnock(): void {
    if (!this.knockDoorMesh) this.bindScene();
    const door = this.knockDoorMesh;
    const restPos = this.knockDoorRestPos?.clone() ?? null;
    const restRotY = this.knockDoorRestRotY;
    const start = this.time;
    const notice = new Notice(0.3, 7.5);
    const hits: { at: number; heavy: boolean }[] = [];
    let calls = 0;
    let ends = -1;
    const hit = (t: number, heavy: boolean) => {
      hits.push({ at: t, heavy });
      this.villageAudio?.play(heavy ? "doorPound" : "knock", DOOR_KNOCK_SPOT, heavy ? 0.92 : 0.84);
      this.emitDust(
        new Vector3(DOOR_KNOCK_SPOT.x - 0.08, DOOR_KNOCK_SPOT.y + 0.72, DOOR_KNOCK_SPOT.z),
        heavy ? 30 : 12,
      );
      if (!heavy) return;
      this.villageAudio?.play("doorLatch", DOOR_KNOCK_SPOT, 0.86);
      this.lights?.flickerBurst(0.5);
    };
    const blows = [0.45, 0.95, 1.4];
    let struck = 0;

    this.runs.push((t, dt) => {
      const elapsed = t - start;
      if (ends < 0) {
        // Two raps every 2.5 s.
        while (elapsed >= Math.floor(calls / 2) * 2.5 + (calls % 2) * 0.5) {
          hit(t, false);
          calls++;
        }
        if (notice.step(dt, this.sees(DOOR_KNOCK_SPOT)) && elapsed > 0.8) {
          ends = t;
          this.game.atmosphere.scare();
          this.onImpact("drop", 0.42);
        }
      } else
        while (struck < blows.length && t - ends >= blows[struck]) {
          hit(t, true);
          struck++;
        }
      if (door && restPos) {
        let shake = 0;
        for (const h of hits) {
          const after = t - h.at;
          if (after < 0.5)
            shake += (h.heavy ? 3.4 : 1.2) * Math.sin(after * 68) * Math.exp(-after * 11);
        }
        door.position.x = restPos.x - shake * 0.0055;
        door.rotation.y = restRotY + shake * 0.012;
      }
      const over =
        ends >= 0 ? t - ends > 2.2 : notice.missed || this.leftBehind(DOOR_KNOCK_SPOT, 6.5);
      if (!over) return false;
      if (door && restPos) {
        door.position.copyFrom(restPos);
        door.rotation.y = restRotY;
      }
      if (ends < 0) this.onMissed("doorKnock");
      return true;
    });
  }

  /** Two dry knuckle taps from inside the wardrobe in Sok's study until Sora looks, then its door is struck hard from within. */
  triggerWardrobeKnock(): void {
    const start = this.time;
    const notice = new Notice(0.28, 8.0);
    let taps = 0;
    let slammedAt = -1;
    this.runs.push((t, dt) => {
      const elapsed = t - start;
      if (slammedAt < 0) {
        // Two gentle knuckle taps every 2.4 s to draw Sora's gaze toward Sok's wardrobe
        while (elapsed >= Math.floor(taps / 2) * 2.4 + (taps % 2) * 0.38) {
          this.villageAudio?.play("panelTap", WARDROBE_KNOCK_SPOT, 0.95);
          taps++;
        }
        if (notice.missed || this.leftBehind(WARDROBE_KNOCK_SPOT, 6.5)) {
          this.onMissed("wardrobeKnock");
          return true;
        }
        if (notice.step(dt, this.sees(WARDROBE_KNOCK_SPOT)) && elapsed > 0.65) {
          slammedAt = t;
          this.villageAudio?.play("doorPound", WARDROBE_KNOCK_SPOT, 1.0);
          this.villageAudio?.play("doorCreak", WARDROBE_KNOCK_SPOT, 0.92);
          this.lights?.flickerBurst(0.55);
          this.game.atmosphere.scare();
          this.onImpact("drop", 0.48);
          this.emitDust(WARDROBE_KNOCK_SPOT, 22);
        }
        return false;
      }
      return t - slammedAt >= 1.6;
    });
  }

  /**
   * The corridor photo slips on its nail with a crack and hangs there swinging until Sora looks at
   * it; then it drops on its corner, slaps flat, and stays there.
   */
  triggerPhotoDrop(): void {
    const start = this.time;
    const hung = PHOTO_DROP_SPOT;
    const floorY = HOUSE_FLOOR + 0.014;
    const facing = -Math.PI / 2;
    const flat = Quaternion.FromEulerAngles(-Math.PI * 0.5, facing + 0.34, 0);
    // On its lower corner first (the frame is 35 cm high), then over on to its back.
    const onCorner = {
      at: new Vector3(hung.x - 0.12, floorY + 0.17, hung.z - 0.04),
      turn: Quaternion.FromEulerAngles(-0.28, facing + 0.12, 0.2),
    };
    const down = new Vector3(hung.x - 0.29, floorY, hung.z - 0.08);
    const fall = new Tumble(hung, Quaternion.FromEulerAngles(0, facing, 0.36), [
      onCorner,
      { at: down, turn: flat, hop: 0.015 },
      { at: down, turn: flat, hop: 0.012 },
    ]);
    let creaked = false;
    let struck = false;
    let broke = false;

    this.photoCrackOverlay.setEnabled(false);
    this.photoGlassShards.setEnabled(false);

    const notice = new Notice(0.35, 6);
    const again = this.photoSlipped;
    this.photoSlipped = true;
    let swings = 0;
    let dropAt = -1;
    this.runs.push((t, dt) => {
      const elapsed = t - start;
      if (!creaked) {
        creaked = true;
        this.villageAudio?.play("lockClick", hung, 0.88);
        this.villageAudio?.play("woodCreak", hung, 0.85);
      }
      if (dropAt < 0) {
        // Off one side of its nail, swinging on the other: the frame taps the boards.
        const settled = again ? 0.36 : 0.36 * easeBetween(0, 0.18, elapsed);
        // Set swinging afresh every other time it comes through the middle.
        const since = elapsed % ((Math.PI * 4) / 6.2);
        const swing = Math.exp(-since * 0.9) * Math.sin(since * 6.2);
        const roll = settled - 0.15 * swing * easeBetween(0.1, 0.4, elapsed);
        this.photoRoot.position.copyFrom(hung);
        this.photoRoot.rotationQuaternion = Quaternion.FromEulerAngles(0, facing, roll);
        if (elapsed > 0.5 + swings * 1.1) {
          swings++;
          this.villageAudio?.play("panelTap", hung, 0.9);
        }
        if (notice.missed || this.leftBehind(hung, 4.5)) {
          this.onMissed("photoDrop");
          return true;
        }
        if (!notice.step(dt, this.sees(hung)) || elapsed < 0.9 || Math.abs(roll - 0.36) > 0.01)
          return false;
        dropAt = t;
      }
      const falling = t - dropAt;
      fall.pose(falling, this.photoRoot);
      if (!struck && falling >= fall.lands(0)) {
        struck = true;
        this.villageAudio?.play("doorPound", onCorner.at, 0.82);
      }
      if (!broke && falling >= fall.lands(1)) {
        broke = true;
        this.villageAudio?.play("glassBreak", down, 0.9);
        this.lights?.flickerBurst(0.55);
        this.game.atmosphere.scare();
        this.onImpact("shock", 0.46);
        this.photoCrackOverlay.setEnabled(true);
        this.photoGlassShards.setEnabled(true);
        this.emitDust(down, 18);
      }
      if (falling < fall.seconds) return false;
      this.seatPhotoFallen();
      return true;
    });
  }

  /** The brass bowl scrapes to the edge of its shelf and teeters there until Sora looks; then it falls, rings on the teak planks, rolls, and stays overturned. */
  triggerBowlClatter(): void {
    const start = this.time;
    const shelf = BOWL_CLATTER_SPOT;
    const from = this.bowlRoot.position.clone();
    const creeps = 0.9;
    const notice = new Notice(0.35, 6.5);
    const again = Vector3.Distance(from, shelf) > 0.05;
    let dropAt = -1;
    let rattles = 0;
    const restY = HOUSE_FLOOR + 0.059;
    const lying = (spin: number) =>
      Quaternion.FromEulerAngles(Math.PI * 0.5 - 0.44, 0.75 + spin, 0);
    const on = (x: number, z: number) => new Vector3(shelf.x + x, restY, shelf.z + z);
    const edge = new Vector3(shelf.x + 0.1, shelf.y, shelf.z + 0.02);
    const tipped = -0.5;
    const fallFrom = (turn: Quaternion) =>
      new Tumble(edge, turn, [
        { at: on(0.3, 0.1), turn: lying(2.9) },
        { at: on(0.43, 0.16), turn: lying(1.9), hop: 0.07 },
        { at: on(0.5, 0.19), turn: lying(1.3), hop: 0.018 },
        { at: on(0.68, 0.28), turn: lying(0), roll: 1.1 },
      ]);
    let fall = fallFrom(Quaternion.Identity());
    let landed = 0;

    this.bowlSpillAftermath.setEnabled(false);

    this.runs.push((t, dt) => {
      const elapsed = t - start;
      if (dropAt < 0) {
        if (elapsed >= rattles * 1.3) {
          rattles++;
          this.villageAudio?.play("woodCreak", shelf, 0.82);
          this.villageAudio?.play("shrinePlace", shelf, 0.56, 1.3);
        }
        // Dragged to the edge; there it rocks, half over, by itself.
        Vector3.LerpToRef(from, edge, easeBetween(0, creeps, elapsed), this.bowlRoot.position);
        const over = again ? 1 : easeBetween(creeps * 0.7, creeps + 0.5, elapsed);
        const rock = 0.16 * over * Math.sin(elapsed * 5.2);
        const tilt = tipped * 0.45 * over + rock;
        this.bowlRoot.rotationQuaternion = Quaternion.FromEulerAngles(0, 0, tilt);
        if ((notice.missed || this.leftBehind(shelf, 6)) && Math.abs(rock) < 0.02) {
          this.onMissed("bowlClatter");
          return true;
        }
        if (!notice.step(dt, this.sees(shelf)) || over < 1 || tilt > tipped * 0.45 - 0.14)
          return false;
        dropAt = t;
        fall = fallFrom(this.bowlRoot.rotationQuaternion);
      }
      const falling = t - dropAt;
      fall.pose(falling, this.bowlRoot);
      // It rings on the boards each time it comes down, less each time.
      while (landed < 3 && falling >= fall.lands(landed)) {
        const at = this.bowlRoot.position.clone();
        this.villageAudio?.play("shrinePlace", at, [0.92, 0.68, 0.42][landed]);
        if (landed === 0) {
          this.villageAudio?.play("lockClick", at, 0.78);
          this.lights?.flickerBurst(0.42);
          this.onImpact("drop", 0.34);
          this.bowlSpillAftermath.setEnabled(true);
          this.emitDust(at, 12);
        }
        landed++;
      }
      // Coming to rest it rocks on its rim.
      const rocking = falling - fall.lands(2);
      if (rocking > 0)
        this.bowlRoot.rotate(
          Vector3.RightReadOnly,
          0.07 * easeBetween(0, 0.3, rocking) * Math.exp(-rocking * 2.4) * Math.sin(rocking * 17),
        );
      if (falling < fall.seconds + 0.9) return false;
      this.seatBowlFallen();
      return true;
    });
  }

  /** Heavy slow wet bare footsteps pacing across the ceiling planks directly above the funeral vigil. */
  triggerOverheadSteps(): void {
    const start = this.time;
    const count = OVERHEAD_STEPS_ROUTE.steps;
    const stepGap = 0.82;
    let nextStep = 0;

    this.runs.push((t) => {
      const elapsed = t - start;
      while (nextStep < count && elapsed >= nextStep * stepGap) {
        const f = nextStep / Math.max(1, count - 1);
        const at = Vector3.Lerp(OVERHEAD_STEPS_ROUTE.from, OVERHEAD_STEPS_ROUTE.to, f);
        at.x += (nextStep % 2 === 0 ? -1 : 1) * 0.14;
        if (nextStep === 0) {
          this.villageAudio?.play("ghostStepsHouse", at, 0.88, 1.0);
        } else if (nextStep % 2 === 1) {
          this.villageAudio?.play("ghostStepWood", at, 0.86, 0.94 + Math.random() * 0.12);
        } else {
          this.villageAudio?.play("woodCreak", at, 0.82, 0.92 + Math.random() * 0.14);
        }
        // Fine ceiling dust sifting down from the rafters overhead
        this.emitDust(new Vector3(at.x, HOUSE_FLOOR - 0.18, at.z), 26);
        nextStep++;
        // The last one stops right over the coffin, and comes down hard.
        if (nextStep === count) {
          this.villageAudio?.play("doorPound", at, 0.86);
          this.lights?.flickerBurst(0.5);
          this.onImpact("drop", 0.44);
        }
      }
      return elapsed >= count * stepGap + 0.8;
    });
  }

  /** Deterministic QA preview staging for WebGPU inspection. */
  stage(event: PoltergeistEventId): void {
    if (event === "photoDrop") {
      this.seatPhotoFallen();
    } else if (event === "bowlClatter") {
      this.seatBowlFallen();
    } else if (event === "doorKnock") {
      this.triggerDoorKnock();
    } else if (event === "wardrobeKnock") {
      this.triggerWardrobeKnock();
    } else if (event === "overheadSteps") {
      this.triggerOverheadSteps();
    }
  }

  /** Cancels in-flight poltergeist runs and re-seats photo/bowl props to rolled-back flags. */
  resetForRetry(): void {
    this.runs.length = 0;
    this.photoSlipped = false;
    if (this.knockDoorMesh && this.knockDoorRestPos) {
      this.knockDoorMesh.position.copyFrom(this.knockDoorRestPos);
      this.knockDoorMesh.rotation.y = this.knockDoorRestRotY;
    }
    if (this.game.flags.get(hauntFlag("photoDrop"), false)) {
      this.seatPhotoFallen();
    } else {
      this.photoRoot.position.copyFrom(PHOTO_DROP_SPOT);
      this.photoRoot.rotationQuaternion = null;
      this.photoRoot.rotation.set(0, -Math.PI / 2, 0.04);
      this.photoCrackOverlay.setEnabled(false);
      this.photoGlassShards.setEnabled(false);
    }
    if (this.game.flags.get(hauntFlag("bowlClatter"), false)) {
      this.seatBowlFallen();
    } else {
      this.bowlRoot.position.copyFrom(BOWL_CLATTER_SPOT);
      this.bowlRoot.rotationQuaternion = null;
      this.bowlRoot.rotation.set(0, 0, 0);
      this.bowlSpillAftermath.setEnabled(false);
    }
  }

  private seatPhotoFallen(): void {
    this.photoRoot.position.set(
      PHOTO_DROP_SPOT.x - 0.29,
      HOUSE_FLOOR + 0.014,
      PHOTO_DROP_SPOT.z - 0.08,
    );
    this.photoRoot.rotationQuaternion = null;
    this.photoRoot.rotation.set(-Math.PI * 0.5, -Math.PI / 2 + 0.34, 0);
    this.photoCrackOverlay.setEnabled(true);
    this.photoGlassShards.setEnabled(true);
  }

  private seatBowlFallen(): void {
    // Exact resting contact on the teak floor: both pedestal foot ring (r=0.064) and flared rim (r=0.112)
    // touch HOUSE_FLOOR cleanly when tilted at rx = Math.PI/2 - 0.44 with root at HOUSE_FLOOR + 0.059 (ZERO clipping!)
    this.bowlRoot.position.set(
      BOWL_CLATTER_SPOT.x + 0.68,
      HOUSE_FLOOR + 0.059,
      BOWL_CLATTER_SPOT.z + 0.28,
    );
    this.bowlRoot.rotationQuaternion = null;
    this.bowlRoot.rotation.set(Math.PI * 0.5 - 0.44, 0.75, 0);
    this.bowlSpillAftermath.setEnabled(true);
  }

  private pbrTex(
    scene: Scene,
    name: string,
    bcId: VillageBrandId,
    nId: VillageBrandId | null,
    albedoHex: string,
    roughness: number,
    metallic = 0,
    bumpLevel = 1.0,
    clamp = false,
  ): PBRMaterial {
    const m = new PBRMaterial(`M_poltergeist_${name}`, scene);
    const wrap = clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    const bc = new Texture(
      villageBrandTextureUrl(bcId),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bc.wrapU = wrap;
    bc.wrapV = wrap;
    bc.anisotropicFilteringLevel = 4;
    m.albedoTexture = bc;
    if (nId) {
      const nt = new Texture(
        villageBrandTextureUrl(nId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.wrapU = wrap;
      nt.wrapV = wrap;
      nt.level = bumpLevel;
      m.bumpTexture = nt;
    }
    m.albedoColor = Color3.FromHexString(albedoHex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    return m;
  }

  private buildCorridorPhoto(scene: Scene): {
    root: TransformNode;
    crack: Mesh;
    shards: TransformNode;
  } {
    const root = new TransformNode("corridor_haunt_photo", scene);
    root.position.copyFrom(PHOTO_DROP_SPOT);
    root.rotation.set(0, -Math.PI / 2, 0.04);

    const wood = this.pbrTex(
      scene,
      "photo_rosewood",
      "prop_rosewood_lacquer_bc",
      "prop_rosewood_lacquer_n",
      "#8c7260",
      0.48,
      0.03,
      1.3,
    );
    wood.clearCoat.isEnabled = true;
    wood.clearCoat.intensity = 0.28;
    wood.clearCoat.roughness = 0.32;

    const gilt = this.pbrTex(
      scene,
      "photo_gilt_fillet",
      "prop_antique_brass_bc",
      "prop_antique_brass_n",
      "#c8a862",
      0.42,
      0.82,
      0.9,
    );

    const matBoard = this.pbrTex(
      scene,
      "photo_mat_board",
      "aged_cotton_linen_bc",
      "paper_fiber_n",
      "#b8ab90",
      0.92,
      0,
      0.7,
    );

    const photoMat = this.pbrTex(
      scene,
      "photo_print",
      "kanha_photo_real",
      "paper_fiber_n",
      "#c8bea8",
      0.86,
      0,
      0.5,
      true,
    );

    // Backing board + recessed bevelled cream mat border
    const back = CreateBox(
      "corridor_photo_back",
      { width: 0.29, height: 0.35, depth: 0.016 },
      scene,
    );
    back.parent = root;
    back.material = wood;
    back.isPickable = false;

    const matPlane = CreateBox(
      "corridor_photo_mat",
      { width: 0.256, height: 0.316, depth: 0.004 },
      scene,
    );
    matPlane.parent = root;
    matPlane.position.set(0, 0, 0.0085);
    matPlane.material = matBoard;
    matPlane.isPickable = false;

    // Stepped molded carved rosewood outer rails + recessed inner gilt brass fillet slip
    for (const [w, h, x, y] of [
      [0.026, 0.354, -0.136, 0],
      [0.026, 0.354, 0.136, 0],
      [0.298, 0.026, 0, 0.166],
      [0.298, 0.026, 0, -0.166],
    ]) {
      const rail = CreateBox("corridor_photo_rail", { width: w, height: h, depth: 0.028 }, scene);
      rail.parent = root;
      rail.position.set(x, y, 0.006);
      rail.material = wood;
      rail.isPickable = false;
    }
    for (const [w, h, x, y] of [
      [0.007, 0.314, -0.12, 0],
      [0.007, 0.314, 0.12, 0],
      [0.246, 0.007, 0, 0.151],
      [0.246, 0.007, 0, -0.151],
    ]) {
      const fillet = CreateBox("corridor_photo_gilt", { width: w, height: h, depth: 0.014 }, scene);
      fillet.parent = root;
      fillet.position.set(x, y, 0.011);
      fillet.material = gilt;
      fillet.isPickable = false;
    }

    const print = CreatePlane(
      "corridor_photo_img",
      { width: 0.214, height: 0.274, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    print.parent = root;
    print.position.set(0, 0, 0.0112);
    print.rotation.y = Math.PI;
    print.material = photoMat;
    print.isPickable = false;

    // Glossy picture glass pane over the print
    const glassMat = new PBRMaterial("M_poltergeist_photo_glass", scene);
    glassMat.albedoColor = Color3.FromHexString("#d8e4ea").toLinearSpace();
    glassMat.roughness = 0.05;
    glassMat.metallic = 0.08;
    glassMat.alpha = 0.14;
    glassMat.clearCoat.isEnabled = true;
    glassMat.clearCoat.intensity = 0.96;
    glassMat.clearCoat.roughness = 0.04;
    glassMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    glassMat.maxSimultaneousLights = 8;
    const glassPane = CreatePlane(
      "corridor_photo_glass",
      { width: 0.242, height: 0.302, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    glassPane.parent = root;
    glassPane.position.set(0, 0, 0.0145);
    glassPane.material = glassMat;
    glassPane.isPickable = false;

    // Photorealistic spiderweb shattered glass overlay revealed when the frame crashes
    const crackMat = new PBRMaterial("M_poltergeist_photo_crack", scene);
    const crackTex = new Texture(
      villageBrandTextureUrl("haunt_shattered_glass_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    crackTex.hasAlpha = true;
    crackTex.wrapU = Texture.CLAMP_ADDRESSMODE;
    crackTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    crackMat.albedoTexture = crackTex;
    crackMat.useAlphaFromAlbedoTexture = true;
    crackMat.albedoColor = Color3.FromHexString("#eef6fa").toLinearSpace();
    crackMat.emissiveColor = new Color3(0.08, 0.095, 0.105);
    crackMat.roughness = 0.04;
    crackMat.clearCoat.isEnabled = true;
    crackMat.clearCoat.intensity = 0.95;
    crackMat.clearCoat.roughness = 0.04;
    crackMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    crackMat.maxSimultaneousLights = 8;
    const crack = CreatePlane(
      "corridor_photo_crack_group",
      { width: 0.242, height: 0.302, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    crack.parent = root;
    crack.position.set(0, 0, 0.0155);
    crack.material = crackMat;
    crack.isPickable = false;
    crack.setEnabled(false);

    // 9 razor-sharp irregular triangular translucent glass splinters scattered beside the fallen frame
    // (real crystal shards catching specular highlights — ZERO bright white boxes!)
    const shards = new TransformNode("corridor_photo_shards", scene);
    shards.position.set(PHOTO_DROP_SPOT.x - 0.29, HOUSE_FLOOR + 0.002, PHOTO_DROP_SPOT.z - 0.08);
    const shardMat = new PBRMaterial("M_poltergeist_glass_shard", scene);
    shardMat.albedoColor = Color3.FromHexString("#3c4b52").toLinearSpace();
    shardMat.roughness = 0.02;
    shardMat.metallic = 0.16;
    shardMat.alpha = 0.46;
    shardMat.clearCoat.isEnabled = true;
    shardMat.clearCoat.intensity = 1.0;
    shardMat.clearCoat.roughness = 0.02;
    shardMat.environmentIntensity = 2.0;
    shardMat.backFaceCulling = false;
    shardMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    shardMat.maxSimultaneousLights = 8;
    const shardSpecs: readonly [number, number, number, number, number][] = [
      [-0.17, 0.09, 0.032, 0.014, 0.42],
      [-0.21, -0.04, 0.024, 0.011, 1.35],
      [0.16, 0.12, 0.029, 0.012, -0.75],
      [0.19, -0.08, 0.022, 0.009, 2.25],
      [-0.13, 0.19, 0.019, 0.008, 0.88],
      [0.08, -0.19, 0.026, 0.011, -1.48],
      [-0.24, 0.03, 0.016, 0.007, 0.28],
      [0.14, 0.01, 0.015, 0.006, 1.85],
      [-0.07, -0.18, 0.021, 0.008, -0.35],
    ];
    for (const [i, [sx, sz, len, wid, ry]] of shardSpecs.entries()) {
      const shard = new Mesh(`corridor_photo_shard_${i}`, scene);
      const vd = new VertexData();
      // Sharp asymmetric triangular glass splinter lying paper-thin on the teak floorboards
      vd.positions = [
        -len * 0.55,
        0,
        -wid * 0.35,
        len * 0.65,
        0.0006,
        wid * 0.05,
        -len * 0.18,
        0.0004,
        wid * 0.68,
      ];
      vd.indices = [0, 1, 2];
      vd.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0];
      vd.applyToMesh(shard);
      shard.parent = shards;
      shard.position.set(sx, 0.0012, sz);
      shard.rotation.y = ry;
      shard.material = shardMat;
      shard.isPickable = false;
    }
    shards.setEnabled(false);

    // Bent forged iron wall nail left sticking out of `wall_lc_w` after the picture tears off
    const nailMat = this.pbrTex(
      scene,
      "photo_nail",
      "forged_iron_bc",
      "forged_iron_n",
      "#524a44",
      0.62,
      0.78,
    );
    const nail = CreateCylinder(
      "corridor_photo_nail",
      { diameterTop: 0.004, diameterBottom: 0.009, height: 0.032, tessellation: 10 },
      scene,
    );
    nail.position.set(PHOTO_DROP_SPOT.x + 0.008, PHOTO_DROP_SPOT.y + 0.16, PHOTO_DROP_SPOT.z);
    nail.rotation.z = Math.PI / 2 + 0.22;
    nail.material = nailMat;
    nail.isPickable = false;

    return { root, crack, shards };
  }

  private buildHallBowl(scene: Scene): { root: TransformNode; spill: TransformNode } {
    // Carved Khmer teak wall bracket shelf mounted against `wall_parlour_hall` (x = -2.97)
    const shelfWood = this.pbrTex(
      scene,
      "hall_shelf_teak",
      "prop_teak_aged_bc",
      "prop_teak_aged_n",
      "#8c7660",
      0.72,
      0.02,
      1.35,
    );
    const shelfTop = CreateBox(
      "hall_haunt_shelf",
      { width: 0.28, height: 0.026, depth: 0.56 },
      scene,
    );
    shelfTop.position.set(
      BOWL_CLATTER_SPOT.x - 0.01,
      BOWL_CLATTER_SPOT.y - 0.015,
      BOWL_CLATTER_SPOT.z,
    );
    shelfTop.material = shelfWood;
    shelfTop.isPickable = false;

    // Stepped molded underside apron lip
    const apron = CreateBox(
      "hall_haunt_shelf_apron",
      { width: 0.24, height: 0.016, depth: 0.52 },
      scene,
    );
    apron.position.set(
      BOWL_CLATTER_SPOT.x - 0.025,
      BOWL_CLATTER_SPOT.y - 0.035,
      BOWL_CLATTER_SPOT.z,
    );
    apron.material = shelfWood;
    apron.isPickable = false;

    // Stepped Khmer carved scroll wall corbels (3 tapered carved tiers instead of plain boxes)
    for (const dz of [-0.19, 0.19]) {
      for (const [tier, tw, th, tx, ty] of [
        [0, 0.22, 0.042, -0.04, -0.062],
        [1, 0.15, 0.048, -0.075, -0.104],
        [2, 0.085, 0.055, -0.108, -0.152],
      ] as const) {
        const step = CreateBox(
          `hall_haunt_corbel_${dz}_${tier}`,
          { width: tw, height: th, depth: 0.028 },
          scene,
        );
        step.position.set(
          BOWL_CLATTER_SPOT.x + tx,
          BOWL_CLATTER_SPOT.y + ty,
          BOWL_CLATTER_SPOT.z + dz,
        );
        step.material = shelfWood;
        step.isPickable = false;
      }
    }

    // Museum-grade chased Khmer antique brass offering bowl (`ផ្តិល`) with lotus frieze & pedestal foot
    const root = new TransformNode("hall_haunt_bowl", scene);
    root.position.copyFrom(BOWL_CLATTER_SPOT);
    const brass = this.pbrTex(
      scene,
      "hall_brass_bowl",
      "haunt_brass_chased_bc",
      "haunt_brass_chased_n",
      "#d8be7c",
      0.34,
      0.86,
      1.45,
    );
    brass.backFaceCulling = false;
    brass.twoSidedLighting = true;
    const bowl = CreateLathe(
      "hall_haunt_bowl_mesh",
      {
        shape: [
          new Vector3(0, 0.006, 0),
          new Vector3(0.056, 0.006, 0),
          new Vector3(0.062, 0.0, 0),
          new Vector3(0.066, 0.01, 0),
          new Vector3(0.054, 0.018, 0),
          new Vector3(0.086, 0.036, 0),
          new Vector3(0.106, 0.066, 0),
          new Vector3(0.104, 0.092, 0),
          new Vector3(0.112, 0.102, 0),
          new Vector3(0.105, 0.106, 0),
          new Vector3(0.097, 0.094, 0),
          new Vector3(0.096, 0.064, 0),
          new Vector3(0.074, 0.03, 0),
          new Vector3(0.044, 0.018, 0),
          new Vector3(0, 0.018, 0),
        ],
        tessellation: 40,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    bowl.parent = root;
    bowl.material = brass;
    bowl.isPickable = false;

    // Spilled dried jasmine/marigold blossoms & scattered white rice spilling out of the overturned bowl's mouth
    const spill = new TransformNode("hall_haunt_bowl_spill", scene);
    spill.position.set(BOWL_CLATTER_SPOT.x + 0.78, HOUSE_FLOOR + 0.002, BOWL_CLATTER_SPOT.z + 0.36);
    const petalMat = this.pbrTex(
      scene,
      "hall_spilled_marigold",
      "prop_marigold_petal_bc",
      "prop_marigold_petal_n",
      "#b8781c",
      0.9,
      0,
      1.0,
    );
    const jasmineMat = new PBRMaterial("M_poltergeist_spilled_jasmine", scene);
    jasmineMat.albedoColor = Color3.FromHexString("#d6ccb2").toLinearSpace();
    jasmineMat.roughness = 0.85;
    jasmineMat.maxSimultaneousLights = 8;
    const petalSpots: readonly [number, number, number, boolean][] = [
      [-0.04, 0.03, 0.4, false],
      [0.05, 0.07, 1.3, true],
      [0.11, -0.02, 2.2, false],
      [0.16, 0.09, 0.8, true],
      [0.02, 0.13, 1.9, false],
      [0.19, 0.04, 2.7, true],
      [-0.08, 0.11, 0.2, true],
      [0.09, 0.17, 1.5, false],
      [0.24, 0.14, 0.9, false],
    ];
    for (const [i, [px, pz, ry, isJasmine]] of petalSpots.entries()) {
      const p = CreateDisc(
        `hall_spill_petal_${i}`,
        { radius: isJasmine ? 0.009 : 0.011, tessellation: 10 },
        scene,
      );
      p.parent = spill;
      p.position.set(px, 0.0015, pz);
      p.rotation.set(Math.PI * 0.5 - 0.12, ry, 0.08);
      p.scaling.set(1.35, 0.72, 1);
      p.material = isJasmine ? jasmineMat : petalMat;
      p.isPickable = false;
    }
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 1.4 - 0.4;
      const dist = 0.03 + ((i * 37) % 19) * 0.014;
      const g = CreateCylinder(
        `hall_spill_rice_${i}`,
        { diameter: 0.003, height: 0.0075, tessellation: 6 },
        scene,
      );
      g.parent = spill;
      g.position.set(Math.cos(ang) * dist, 0.0014, Math.sin(ang) * dist);
      g.rotation.set(Math.PI * 0.5, ang * 1.7, 0);
      g.material = jasmineMat;
      g.isPickable = false;
    }
    spill.setEnabled(false);

    return { root, spill };
  }

  private createDustSystem(scene: Scene): ParticleSystem {
    const ps = new ParticleSystem("poltergeist_dust", 64, scene);
    ps.particleTexture = wisp(scene);
    ps.minEmitBox.set(-0.22, -0.02, -0.22);
    ps.maxEmitBox.set(0.22, 0.02, 0.22);
    ps.direction1 = new Vector3(-0.08, -0.32, -0.08);
    ps.direction2 = new Vector3(0.08, -0.68, 0.08);
    ps.gravity = new Vector3(0, -0.45, 0);
    ps.minEmitPower = 0.08;
    ps.maxEmitPower = 0.24;
    ps.minLifeTime = 0.8;
    ps.maxLifeTime = 1.8;
    ps.minSize = 0.04;
    ps.maxSize = 0.14;
    ps.addColorGradient(0, new Color4(0.68, 0.64, 0.56, 0));
    ps.addColorGradient(0.25, new Color4(0.68, 0.64, 0.56, 0.22));
    ps.addColorGradient(1, new Color4(0.55, 0.52, 0.45, 0));
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = 0;
    return ps;
  }

  private emitDust(at: Vector3, count: number): void {
    const ps = this.dustBurst;
    if (!ps) return;
    ps.emitter = at.clone();
    ps.manualEmitCount = count;
    ps.start();
  }
}
