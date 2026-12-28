import { LETTERS } from "@/episodes/ep1/data/letters";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import { boardCreak, seededRandom } from "@/audio/synth";
import { newGameSave } from "@/systems/saves/SaveData";
import type { SaveData } from "@/systems/saves/SaveData";
import {
  ACT_TWO_OPENING,
  ARRIVAL,
  ARRIVAL_CLOSING,
  ARRIVAL_CLOSING_REPLY,
  TENT_FLAME_MESH,
  seesVillageRoadOrShop,
} from "../data/arrival";
import { language } from "@/data/strings";
import { storyClock } from "@/ui/html/StoryUi";
import { villageSpeakerName, type VillageLine, type VillageLineId } from "../data/villageDialogue";
import type { VillageVoice } from "../audio/VillageVoice";
import { coldGust } from "../audio/actTwoSounds";
import type { BetelOffering } from "./BetelOffering";
import type { NightLife } from "./NightLife";
import type { Vigil } from "./Vigil";
import type { VillageLights } from "./VillageLights";
import { INCENSE_SECONDS } from "./Vigil";
import { VigilProgress } from "./VigilProgress";
import { VillageDoor } from "./VillageDoor";
import type { ArrivalModels } from "./ArrivalModels";
import { ArrivalProgress } from "./ArrivalProgress";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { BLESSED_MATCHES } from "../data/betel";
import { phoneRing, lineStatic, pickUp } from "../audio/prologueSounds";
import { PhoneBell } from "../audio/PhoneBell";
import type { DawnPhone } from "../resolution/DawnResolution";
import { ep1AudioUrls, type VillageAudio } from "../audio/VillageAudio";
import { checkpointLocation } from "@/systems/saves/Checkpoints";
import { inFuneralRoom, inHall } from "../data/funeral";

/** CP2: just inside the hall's front door, facing the altar and the coffin beyond it. */
export const CP2_FEET = inHall(0, 0, -2);

/**
 * True when Sora has arrived upstairs on the main stilt house's upper floor or front/back veranda
 * (excluding the ground floor below and the separate elevated kitchen house to the west).
 */
export function isUpstairsForPhone(feet: { x: number; y: number; z: number }): boolean {
  return feet.y >= 1.85 && Math.abs(feet.x) <= 9.5 && feet.z >= -36.5 && feet.z <= -8.5;
}

/** Arrival, optional Act I exploration, and the A1-12 → A2-02 handover. */
export class ActOneBeats {
  readonly progress: VigilProgress;
  readonly arrival: ArrivalProgress;
  private readonly note = new DocumentReader(LETTERS.arrival.pages, LETTERS.arrival.label);
  private bell = new PhoneBell(null);
  /**
   * After the footsteps cross the floor above the funeral (A2-01), the telephone up in the
   * hall rings, right where they went: Mak Yey calling from the relatives' house as her
   * note said she would. Four rings, nobody answers, it stops.
   */
  private lateCall = new PhoneBell(null);
  private lateCallIn = -1;
  private line: StaticSound | null = null;
  private phoneClick: StaticSound | null = null;
  private ring: StaticSound | null = null;
  private readonly sok: VillageDoor;
  private readonly shed: VillageDoor;
  private readonly flames;
  private upstairsApproach: StaticSound | null = null;
  private gust: StaticSound | null = null;
  private creak: StaticSound | null = null;
  private started = false;
  private busy = false;
  private wantBell = false;
  private opening = -1;
  private gustPlayed = false;
  private nextStep = 0;
  private playTime = 0;
  private courtyardBeatRemaining = 0;
  private pendingRoadVoice = false;
  private roadVoiceStartYaw = 0;
  private shedDoorHauntArmed = false;
  private shedDoorHauntWait = 0;
  private shedDoorCreakGrace = 0;
  private readonly shedForward = new Vector3();
  /** Subtle dread-score sting hook wired by ActOne once DreadScore loads. */
  onHauntImpact: (kind: "drop" | "shock" | "rise", volume: number) => void = () => {};
  private readonly entries: string[] = [];

  constructor(
    private readonly game: Game,
    private readonly area: Area,
    private readonly lights: VillageLights,
    private readonly vigil: Vigil,
    private readonly betel: BetelOffering,
    private readonly night: NightLife,
    private readonly arrivalModels: ArrivalModels,
    private readonly voice: VillageVoice | null = null,
    private readonly villageAudio: VillageAudio | null = null,
  ) {
    this.progress = new VigilProgress(game.flags, INCENSE_SECONDS);
    this.arrival = new ArrivalProgress(game.flags);
    game.interaction.add("interact_arrival_note", arrivalModels.note);
    game.interaction.add("interact_arrival_phone", arrivalModels.phone);
    if (this.arrival.taken) arrivalModels.matches.setEnabled(false);
    else game.interaction.add("interact_blessed_matches", arrivalModels.matches);
    const door = (id: string, collider: string, lock: string) => {
      const marker = area.level.interactables.find((m) => m.name === id);
      if (!marker) throw new Error(`[Act I] missing ${id}`);
      // Sok's study lies west of its door; the tool shed north of its own.
      // Both hang off the far jamb: the other way round the study's door would cover the loose
      // plank beside the desk, and the shed's would stand in front of Kanha's photograph.
      return new VillageDoor(game.scene, marker, collider, lock, 1, true);
    };
    this.sok = door("interact_door_sok", "col_door_sok", "door_sok_padlock");
    this.shed = door("interact_shed_door", "col_shed_door", "shed_padlock");
    this.flames = area.container.meshes.filter((m) => TENT_FLAME_MESH.test(m.name));
    if (game.flags.get("ep1.shed.opened", false)) this.shed.open(true);
    if (game.flags.get("ep1.act2.started", false)) {
      this.lights.hangingLevel = 0;
      for (const flame of this.flames) flame.setEnabled(false);
      this.sok.open(true);
      this.night.threatSilence = 1;
    }
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.scene.onDisposeObservable.addOnce(() => this.note.dispose());
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio || this.game.scene.isDisposed) return;
    const rate = audio.context.sampleRate;
    const at = this.sok.marker.position;
    const [recRing, recCreak, recApproach] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_studio_phone_ring")),
      audio.load(ep1AudioUrls("sfx_ep1_house_wood_haunt_4")),
      audio.load(ep1AudioUrls("sfx_ep1_ghost_steps_house")),
    ]);
    if (this.game.scene.isDisposed) return;
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));
    const lineBuf = audio.buffer(lineStatic(rate, seededRandom(97)), rate);
    const clickBuf = audio.buffer(pickUp(rate, seededRandom(98)), rate);
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    const gustBuf = audio.buffer(coldGust(rate, seededRandom(91)), rate);
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    const [ring, line, phoneClick, gust, creak, approach] = await Promise.all([
      audio.spatialSound(
        "arrival_phone_ring",
        recRing ?? audio.buffer(phoneRing(rate, seededRandom(96)), rate),
        "sfx",
        this.arrivalModels.phone.position,
        { distanceModel: "linear", minDistance: 4, maxDistance: 28, volume: 0.62, loop: true },
      ),
      audio.spatialSound("arrival_phone_line", lineBuf, "sfx", this.arrivalModels.phone.position, {
        distanceModel: "linear",
        minDistance: 1.5,
        maxDistance: 8,
        volume: 0.14,
        loop: true,
      }),
      audio.spatialSound(
        "arrival_phone_pickup",
        clickBuf,
        "sfx",
        this.arrivalModels.phone.position,
        {
          distanceModel: "linear",
          minDistance: 1.5,
          maxDistance: 8,
          volume: 0.72,
        },
      ),
      audio.spatialSound("cold_gust", gustBuf, "threat", CP2_FEET.add(new Vector3(0, 1.5, -2)), {
        minDistance: 5,
        volume: 0.8,
      }),
      audio.spatialSound(
        "upstairs_creak",
        recCreak ?? audio.buffer(boardCreak(rate, seededRandom(92)), rate),
        "threat",
        at,
        { minDistance: 6, volume: 0.72 },
      ),
      recApproach
        ? audio.spatialSound("upstairs_approach", recApproach, "threat", at, {
            panning: "HRTF",
            minDistance: 7.5,
            maxDistance: 32,
            rolloffFactor: 0.85,
            volume: 0.9,
          })
        : Promise.resolve(null),
    ]);
    if (this.game.scene.isDisposed) return;
    this.bell.stop();
    this.ring = ring;
    this.bell = new PhoneBell(ring);
    this.lateCall = new PhoneBell(ring, 4, Number.POSITIVE_INFINITY);
    this.line = line;
    this.phoneClick = phoneClick;
    this.gust = gust;
    this.creak = creak;
    this.upstairsApproach = approach;
    if (this.wantBell && !this.arrival.called && !this.busy && this.shouldRingNow()) {
      this.bell.start();
    }
  }

  async begin(): Promise<void> {
    this.started = true;
    // The driver has already left at the end of TaxiRide. Sora spawns facing the locked gate;
    // defer her roadside observation (`E1-A1-01-ROAD`) until she rotates the camera to actually
    // see the village road or one of the lit roadside shops.
    const onRoad = !this.game.flags.get("ep1.puzzle.gate.open", false);
    if (!this.game.flags.get("ep1.arrival.roadSpoken", false) && onRoad) {
      if (ARRIVAL.road.length) await this.dialogue(ARRIVAL.road);
      this.game.flags.set("ep1.arrival.road", true);
      this.pendingRoadVoice = true;
      this.roadVoiceStartYaw = this.game.player.yaw;
    } else if (!this.game.flags.get("ep1.arrival.road", false)) {
      this.game.flags.set("ep1.arrival.road", true);
    }
    if (!this.arrival.called) {
      this.wantBell = true;
      if (this.shouldRingNow()) this.bell.start();
    }
  }

  /** Tool shed door controller (used by dev gallery verification). */
  get shedDoor(): VillageDoor {
    return this.shed;
  }

  /**
   * Ring the hall telephone only once Sora actually arrives upstairs in the main house
   * (top of the front/back stairs, veranda, or hall; never while outside or downstairs).
   */
  private shouldRingNow(): boolean {
    return isUpstairsForPhone(this.game.player.feet);
  }

  update(dt: number): void {
    if (!this.started) return;
    this.playTime += dt;
    this.sok.update(dt);
    this.shed.update(dt);
    this.stepShedDoorHaunt(dt);
    this.progress.update(dt);
    // If Sora has already finished every Act I task and returned beneath the funeral pavilion,
    // let the remaining vigil hour pass briskly so she is never stuck waiting in empty silence.
    if (
      this.game.flags.get("ep1.vigil.started", false) &&
      !this.game.flags.get("ep1.act2.started", false) &&
      !this.game.flags.get("ep1.incense.cyclePassed", false) &&
      this.game.flags.get("ep1.betel.done", false) &&
      (!this.game.flags.get("ep1.village.puzzlesActive", false) ||
        this.game.flags.get("ep1.puzzle.clock.solved", false)) &&
      (!this.game.flags.get("ep1.arrival.phoneFlow", false) ||
        this.game.flags.get("ep1.arrival.matchesTaken", false)) &&
      this.underTent()
    ) {
      this.progress.update(dt * 12);
    }
    const ringNow = this.shouldRingNow();
    if (this.wantBell && !this.bell.active && !this.arrival.called && !this.busy && ringNow) {
      this.bell.start();
    } else if (this.bell.active && !ringNow) {
      this.bell.stop();
    }
    this.bell.update(dt);
    this.lateCall.update(dt);
    if (this.lateCallIn > 0) {
      this.lateCallIn -= dt;
      if (this.lateCallIn <= 0) {
        this.game.flags.set("ep1.haunt.lateCall", true);
        this.lateCall.start();
      }
    }
    if (this.lateCall.active && this.lateCall.done) this.lateCall.stop();
    const game = this.game;
    const feet = game.player.feet;
    if (this.pendingRoadVoice) {
      if (
        game.flags.get("ep1.arrival.roadSpoken", false) ||
        game.flags.get("ep1.puzzle.gate.open", false) ||
        feet.z < 36
      ) {
        this.pendingRoadVoice = false;
      } else if (
        !game.cutscene &&
        !this.busy &&
        seesVillageRoadOrShop(feet, game.player.yaw, game.player.pitch, this.roadVoiceStartYaw)
      ) {
        this.pendingRoadVoice = false;
        game.flags.set("ep1.arrival.roadSpoken", true);
        void this.voice?.say("E1-A1-01-ROAD");
      }
    }
    this.arrivalModels.updateTelephoneCord(game.hands.phoneCordPoint);
    // A1-02: first view of the family house and funeral tent.
    if (
      !game.cutscene &&
      !game.flags.get("ep1.arrival.courtyard", false) &&
      feet.z < 9 &&
      feet.z > -1
    ) {
      game.flags.set("ep1.arrival.courtyard", true);
      game.bus.emit("sequence:start", { id: "A1-02" });
      this.courtyardBeatRemaining = 3;
    }
    if (this.courtyardBeatRemaining > 0) {
      this.courtyardBeatRemaining -= dt;
      if (this.courtyardBeatRemaining <= 0) {
        game.bus.emit("sequence:end", { id: "A1-02" });
      }
    }
    if (
      !this.busy &&
      this.courtyardBeatRemaining <= 0 &&
      !game.cutscene &&
      !game.flags.get("ep1.vigil.started", false) &&
      this.underTent()
    )
      if (!game.flags.get("ep1.arrival.emptyNoticed", false)) {
        game.flags.set("ep1.arrival.emptyNoticed", true);
        game.hints.show("note.arrivalEmpty", 9);
      }
    if (this.entries.length && game.sketchbook && !game.sketchbook.isBusy && !game.cutscene) {
      const entry = this.entries.shift() as string;
      if (!game.sketchbook.written.has(entry)) game.sketchbook.record(entry);
    }
    if (this.opening >= 0) this.updateOpening(dt);
    else if (
      this.progress.ready(
        this.underTent(),
        !this.busy &&
          !game.inspecting &&
          !game.cutscene &&
          !game.satchel.isOpen &&
          !(game.sketchbook?.isBusy || game.sketchbook?.isOpen),
      )
    )
      this.startOpening();
  }

  /** With the coffin, in the hall (data/funeral.ts). */
  private underTent(): boolean {
    return inFuneralRoom(this.game.player.feet);
  }

  /** The family's call has been taken: the telephone has nothing more to say. */
  get phoneAnswered(): boolean {
    return this.arrival.called;
  }

  /** Both relatives speak through the hall telephone; paced naturally like the Studio call. */
  private async call(): Promise<void> {
    if (this.busy || this.arrival.called) return;
    this.busy = true;
    this.wantBell = false;
    this.game.hints.hide();
    this.bell.stop();
    this.voice?.stop(true);
    this.arrivalModels.receiver.setEnabled(false);
    this.game.hands.holdPhone(true);
    this.phoneClick?.play();
    try {
      await this.dialogue(
        [],
        async () => {
          // Match Studio's natural handset lift & line-connect pause before Vuthy starts speaking.
          await this.pauseBeat(0.42);
          this.line?.play();
          await this.pauseBeat(0.82);
          await this.speakLines(ARRIVAL.greeting, true);
          await this.pauseBeat(0.18);
          await this.speakLines(ARRIVAL.vuthy, true);
          await this.pauseBeat(0.18);
          await this.speakLines(ARRIVAL.duties, true);
          await this.pauseBeat(0.16);
          await this.betel.ask(true, true);
          await this.pauseBeat(0.16);
          await this.sayLine(ARRIVAL_CLOSING_REPLY, true);
          await this.pauseBeat(0.16);
          await this.sayLine(ARRIVAL_CLOSING, true);
          await this.pauseBeat(0.32);
        },
        true,
      );
      this.arrival.finishCall();
      this.game.hints.show("note.arrivalMatches", 8);
      await this.saveProgress();
    } finally {
      this.line?.stop();
      this.phoneClick?.play();
      this.arrivalModels.receiver.setEnabled(true);
      this.game.hands.holdPhone(false);
      this.busy = false;
    }
  }

  /**
   * The hall telephone at dawn, worked by the ending (DawnResolution): it rings through the
   * empty house, Sora lifts it, and the line dies in her hand.
   */
  readonly dawnPhone: DawnPhone = {
    ring: () => this.ring?.play(),
    lift: () => {
      this.ring?.stop();
      this.arrivalModels.receiver.setEnabled(false);
      this.game.hands.holdPhone(true);
      this.phoneClick?.play();
      this.line?.play();
    },
    goDead: () => {
      this.line?.stop();
      this.phoneClick?.play();
    },
    hangUp: () => {
      this.ring?.stop();
      this.line?.stop();
      this.arrivalModels.receiver.setEnabled(true);
      this.game.hands.holdPhone(false);
    },
  };

  /** Keeps the cord on the receiver in her hand while only the ending is running. */
  updateDawnPhone(): void {
    this.arrivalModels.updateTelephoneCord(this.game.hands.phoneCordPoint);
  }

  private readNote(): void {
    const game = this.game;
    this.busy = true;
    game.cutscene = true;
    game.gated.holdStill = true;
    game.satchel.close();
    game.sketchbook?.close();
    document.exitPointerLock();
    this.note.show(0, () => {
      game.flags.set("ep1.arrival.noteRead", true);
      game.cutscene = false;
      game.gated.holdStill = false;
      this.busy = false;
      if (!this.arrival.called) game.hints.show("note.arrivalPhone", 8);
      void this.saveProgress();
    });
  }

  private async dialogue(
    lines: VillageLine[],
    extra?: () => Promise<void>,
    tight = false,
  ): Promise<void> {
    const game = this.game;
    game.cutscene = true;
    game.gated.holdStill = true;
    game.satchel.close();
    if (game.sketchbook?.isOpen) game.sketchbook.toggle();
    try {
      await this.speakLines(lines, tight);
      await extra?.();
    } finally {
      game.gated.holdStill = false;
      game.cutscene = false;
    }
  }

  private async speakLines(lines: readonly VillageLine[], tight = false): Promise<void> {
    for (let i = 0; i < lines.length; i++) {
      await this.sayLine(lines[i], tight);
      if (i < lines.length - 1) await this.pauseBeat(tight ? 0.14 : 0.28);
    }
  }

  private sayLine(line: VillageLine, tight = false): Promise<void> {
    if (this.voice) return this.voice.say(line.id as VillageLineId, tight ? { tight: true } : {});
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    return this.game.subtitles.say(speaker, text, line.seconds);
  }

  /** Brief unpaused conversational beat between turns (skips cleanly if audio is absent in fast tests). */
  private pauseBeat(seconds: number): Promise<void> {
    if (!this.voice || !this.game.audio) return Promise.resolve();
    return new Promise((done) => {
      let left = seconds * 1000;
      let last = performance.now();
      const tick = () => {
        const now = performance.now();
        if (!storyClock.paused) left -= now - last;
        last = now;
        if (left <= 0) done();
        else setTimeout(tick, Math.min(left, 50));
      };
      setTimeout(tick, Math.min(left, 50));
    });
  }

  /** A1-07, A1-11: inspect the thread, find the key, open the shed and collect its lore. */
  private use(id: string): void {
    const game = this.game;
    if (game.cutscene || this.busy) return;
    if (id === "interact_arrival_note") return this.readNote();
    if (id === "interact_arrival_phone") {
      if (this.arrival.called) game.hints.show("note.arrivalCallEnded", 5);
      else void this.call();
      return;
    }
    if (id === "interact_blessed_matches") {
      if (this.arrival.takeMatches()) {
        game.inventory.add("blessed_matches", BLESSED_MATCHES);
        this.arrivalModels.matches.setEnabled(false);
        game.interaction.remove(id);
        game.hints.show("note.blessed", 4);
        void this.saveProgress();
      }
      return;
    }
    if (id === "interact_door_sok") {
      if (!game.flags.get("ep1.sok.unlocked", false)) {
        game.hints.show(
          game.inventory.has("sok_study_key") ? "note.sokKeyWait" : "note.sokLocked",
          4,
        );
      }
      return;
    }
    if (id === "interact_thread") {
      game.flags.set("ep1.thread.inspected", true);
      game.hints.show(
        game.flags.get("ep1.thread.broken", false) ? "note.threadBroken" : "note.threadWhole",
        4,
      );
    } else if (id === "interact_sewing_box") {
      if (game.inventory.has("shed_key")) return;
      game.inventory.add("shed_key");
      game.flags.set("ep1.sewingBox.opened", true);
      game.hints.show("note.shedKey", 4);
    } else if (id === "interact_shed_door") {
      if (!game.inventory.has("shed_key")) return game.hints.show("note.shedLocked", 4);
      this.shed.open();
      game.flags.set("ep1.shed.opened", true);
      game.interaction.remove(id);
    } else if (id === "interact_land_deed" || id === "interact_kanha_photo") {
      const marker = this.area.level.interactables.find((m) => m.name === id);
      if (!marker || game.flags.get(`ep1.pickup.${id}`, false)) return;
      game.flags.set(`ep1.pickup.${id}`, true);
      game.flags.set(`lore.ep1.${String(marker.extras.lore)}`, true);
      game.flags.increment("ep1.lore");
      game.interaction.remove(id);
      marker.node.setEnabled(false);
      this.entries.push(id === "interact_land_deed" ? "L4" : "L5");
      game.hints.show(id === "interact_land_deed" ? "note.landDeed" : "note.kanhaPhoto", 5);
      if (
        !game.flags.get("ep1.haunt.shedDoor", false) &&
        !game.flags.get("ep1.seal1.broken", false) &&
        game.flags.get("ep1.shed.opened", false)
      ) {
        this.shedDoorHauntArmed = true;
        this.shedDoorHauntWait = 0;
      }
    }
  }

  /**
   * Subtle zero-ghost micro-haunt in the tool shed: after Sora picks up Kanha's photo or the
   * land deed inside, the opened shed door slowly groans half-shut behind her back (never
   * locking or colliding, and easing back open the moment she walks back to the doorway).
   */
  private stepShedDoorHaunt(dt: number): void {
    const doorAt = this.shed?.marker?.position;
    if (!doorAt) return;
    const g = this.game;
    const feet = g.player.feet;
    const dist = Math.hypot(feet.x - doorAt.x, feet.z - doorAt.z);
    if (this.shedDoorCreakGrace > 0)
      this.shedDoorCreakGrace = Math.max(0, this.shedDoorCreakGrace - dt);

    g.camera.getDirectionToRef(Vector3.Forward(), this.shedForward);
    const flatFwd = Math.hypot(this.shedForward.x, this.shedForward.z) || 1;
    const toDoorX = doorAt.x - feet.x;
    const toDoorZ = doorAt.z - feet.z;
    const facingDoor =
      dist > 0.2
        ? (toDoorX * this.shedForward.x + toDoorZ * this.shedForward.z) / (dist * flatFwd)
        : 1;

    // Only ease the half-shut leaf back open once Sora actually walks toward the doorway after the creak settles.
    if (
      this.shed.isAjar &&
      this.shedDoorCreakGrace <= 0 &&
      feet.y < 1.3 &&
      (dist < 0.85 || (dist < 1.25 && facingDoor > 0.2))
    ) {
      this.shed.nudgeOpen();
      this.villageAudio?.play("doorCreak", doorAt, 0.42, 0.98);
    }

    if (!this.shedDoorHauntArmed) return;
    if (
      g.flags.get("ep1.haunt.shedDoor", false) ||
      g.flags.get("ep1.seal1.broken", false) ||
      !g.flags.get("ep1.shed.opened", false)
    ) {
      this.shedDoorHauntArmed = false;
      return;
    }
    if (g.cutscene || g.threatActive || g.hiding || g.satchel.isOpen || g.sketchbook?.isOpen)
      return;
    if (dist > 4.4 || feet.y > 1.3) {
      this.shedDoorHauntArmed = false;
      return;
    }
    // Wait until Sora is clear of the doorway arc before swinging the leaf half-shut behind her.
    if (dist < 1.35) return;

    this.shedDoorHauntWait += dt;
    if (this.shedDoorHauntWait < 1.1) return;
    if (facingDoor < 0.35 || this.shedDoorHauntWait >= 3.0) {
      this.shedDoorHauntArmed = false;
      g.flags.set("ep1.haunt.shedDoor", true);
      this.shed.creakAjar(0.54, 0.34);
      this.shedDoorCreakGrace = 1.2;
      this.villageAudio?.play("doorCreak", doorAt, 0.86, 0.82);
      this.lights.flickerBurst(0.32);
      this.onHauntImpact("drop", 0.28);
    }
  }

  private startOpening(): void {
    const game = this.game;
    game.flags.set("ep1.act1.complete", true);
    game.flags.set("ep1.act2.started", true);
    game.flags.set("ep1.clock", "01:00");
    game.bus.emit("sequence:start", { id: "A2-01" });
    // The dogs fall quiet as the lamps go out, and start up again a while into the dark.
    this.night.hushDogs(75);
    game.cutscene = true;
    game.gated.holdStill = true;
    this.opening = 0;
  }

  /** Game-time timeline: hidden tabs cannot race timers past the sound cues. */
  private updateOpening(dt: number): void {
    this.opening += dt;
    const t = this.opening;
    const timing = ACT_TWO_OPENING;
    this.night.threatSilence = Math.min(1, t / timing.quietSeconds);
    if (t >= timing.quietSeconds) {
      if (!this.gustPlayed) {
        this.gustPlayed = true;
        this.gust?.play();
      }
      const snuff = Math.min(1, (t - timing.quietSeconds) / timing.snuffSeconds);
      this.lights.hangingLevel = 1 - snuff;
      for (const flame of this.flames) flame.visibility = 1 - snuff;
    }
    while (this.nextStep < timing.stepTimes.length && t >= timing.stepTimes[this.nextStep]) {
      // Her slow steps cross the upstairs floor overhead.
      const k = this.nextStep++;
      const at = new Vector3(-2.4 + k * 0.8, 2.55, -17.2 + k * 0.76);
      if (this.upstairsApproach) {
        this.upstairsApproach.spatial.position = at;
        this.upstairsApproach.spatial.update?.();
        if (k === 0) this.upstairsApproach.play();
      }
      if (k === 0) this.creak?.play();
      // Let the overhead approach pass before Sora reacts.
      if (k === timing.stepTimes.length - 1) {
        void this.voice?.say("E1-A2-01-1", { delaySeconds: 0.7 });
      }
    }
    if (t < timing.endSeconds) return;
    this.opening = -1;
    for (const flame of this.flames) flame.setEnabled(false);
    this.game.flags.set("ep1.checkpoint", "CP2");
    this.game.flags.set("ep1.sok.unlocked", true);
    // Keep sok_study_key in Sora's bag: the study door opened from the inside on its own.
    this.sok.open();
    this.game.interaction.remove("interact_door_sok");
    this.game.gated.holdStill = false;
    this.game.cutscene = false;
    this.game.bus.emit("sequence:end", { id: "A2-01" });
    this.entries.push("SB-A2-01");
    this.game.hints.show("note.upstairs", 6);
    void this.saveProgress();
  }

  /** Capture synchronously so a catch cannot race an in-flight disk write. */
  captureProgress(): SaveData {
    const game = this.game;
    this.progress.save();
    this.vigil.saveState();
    this.betel?.saveState();
    const written = new Set([
      ...game.flags.get("sketchbook.written", "").split(",").filter(Boolean),
      ...(game.sketchbook?.written ?? []),
      ...this.entries,
      ...(this.betel?.pendingEntries ?? []),
    ]);
    game.flags.set("sketchbook.written", [...written].join(","));
    const data: SaveData = {
      ...newGameSave(),
      checkpoint: game.flags.get(
        "ep1.checkpoint",
        game.flags.get("ep1.act2.started", false) ? "CP2" : "CP1",
      ),
      clock: game.flags.get(
        "ep1.clock",
        game.flags.get("ep1.act2.started", false) ? "01:00" : "23:30",
      ),
      flags: game.flags.toJSON(),
      inventory: game.inventory.toJSON(),
      lamp: this.vigil.toJSON(),
      playTimeSec: (game.resumedSave?.playTimeSec ?? 0) + Math.round(this.playTime),
    };
    const last = game.checkpoints?.last;
    if (last?.checkpoint === data.checkpoint) {
      for (const [key, value] of Object.entries(last.flags))
        if (key.startsWith("checkpoint.")) data.flags[key] = value;
    }
    return data;
  }

  async saveProgress(): Promise<SaveData> {
    const game = this.game;
    const save = this.captureProgress();
    try {
      // Entering a new story chapter establishes its safe restart. Puzzle
      // autosaves within the chapter do not replace the death checkpoint.
      if (!game.threatActive && game.checkpoints.last?.checkpoint !== save.checkpoint) {
        delete save.flags["checkpoint.location"];
        await game.checkpoints.mark(save, checkpointLocation(save));
      } else await game.saves.save("autosave", save);
      game.bus.emit("checkpoint:reached", { id: save.checkpoint });
    } catch (error) {
      // Storage can be unavailable or full: the story must still be playable.
      console.warn(`[${save.checkpoint}] could not save`, error);
      game.hints.show("note.saveFailed", 6);
    }
    return save;
  }

  /** Stops transient phone/cutscene audio and re-syncs Act I/II world state on checkpoint retry. */
  resetForRetry(): void {
    const game = this.game;
    this.note.close(true);
    this.bell.stop();
    this.lateCall.stop();
    this.line?.stop();
    this.phoneClick?.stop();
    this.gust?.stop();
    this.creak?.stop();
    this.upstairsApproach?.stop();

    this.opening = -1;
    this.busy = false;
    this.gustPlayed = false;
    this.nextStep = 0;
    this.lateCallIn = -1;
    this.wantBell = this.started && !this.arrival.called;
    this.shedDoorHauntArmed = false;
    this.shedDoorHauntWait = 0;
    this.shedDoorCreakGrace = 0;
    this.entries.length = 0;
    this.progress.restore();

    // Re-sync blessed matches pickup at the altar
    const matchesTaken = this.arrival.taken;
    this.arrivalModels.matches.setEnabled(!matchesTaken);
    game.interaction.remove("interact_blessed_matches");
    if (!matchesTaken) game.interaction.add("interact_blessed_matches", this.arrivalModels.matches);

    // Re-sync Act II hanging lamps, tent flames, and ambient dog hush
    const actTwo = game.flags.get("ep1.act2.started", false);
    this.lights.hangingLevel = actTwo ? 0 : 1;
    for (const flame of this.flames) {
      flame.setEnabled(!actTwo);
      flame.visibility = actTwo ? 0 : 1;
    }
    this.night.threatSilence = actTwo ? 1 : 0;
    game.interaction.remove("interact_door_sok");
    if (actTwo) {
      this.sok.open(true);
    } else {
      this.sok.close();
      game.interaction.add("interact_door_sok", this.sok.marker.node);
    }
    game.interaction.remove("interact_shed_door");
    if (game.flags.get("ep1.shed.opened", false)) {
      this.shed.open(true);
    } else {
      this.shed.close();
      game.interaction.add("interact_shed_door", this.shed.marker.node);
    }
    for (const id of ["interact_land_deed", "interact_kanha_photo"]) {
      const marker = this.area.level.interactables.find((m) => m.name === id);
      if (!marker) continue;
      const taken = game.flags.get(`ep1.pickup.${id}`, false);
      marker.node.setEnabled(!taken);
      game.interaction.remove(id);
      if (!taken) game.interaction.add(id, marker.node);
    }
  }
}
