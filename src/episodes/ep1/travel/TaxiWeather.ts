import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { RainStreaks } from "@/render/weather/Rain";
import type { TaxiPerfBudget } from "./taxiPerfBudget";

type WeatherBudget = Pick<
  TaxiPerfBudget,
  "tier" | "weatherNearCount" | "weatherNearRate" | "weatherFarCount" | "weatherFarRate"
>;

/** Heavy tropical monsoon storm streaks driven sideways across the twin headlight fog cones. */
export class TaxiWeather {
  private readonly near: RainStreaks;
  private readonly far: RainStreaks;

  constructor(scene: Scene, budgetOrLow: WeatherBudget | boolean) {
    const budget: WeatherBudget =
      typeof budgetOrLow === "boolean"
        ? {
            tier: budgetOrLow ? "tablet" : "desktop",
            weatherNearCount: budgetOrLow ? 2800 : 5400,
            weatherNearRate: budgetOrLow ? 3800 : 7000,
            weatherFarCount: budgetOrLow ? 1600 : 2900,
            weatherFarRate: budgetOrLow ? 2100 : 3700,
          }
        : budgetOrLow;
    // Slightly bolder streak width on compact mobile screens keeps monsoon density vivid at lower count.
    const mobileScale = budget.tier === "phone" ? 1.24 : budget.tier === "tablet" ? 1.1 : 1.0;

    this.near = new RainStreaks(scene, budget.weatherNearCount, budget.weatherNearRate);
    const near = this.near.system;
    near.emitter = new Vector3(0, 6.2, 0);
    near.minEmitBox.set(-7.5, 0, 5.5);
    near.maxEmitBox.set(7.5, 0, 26);
    near.minEmitPower = near.maxEmitPower = 1;
    near.minLifeTime = 0.54;
    near.maxLifeTime = 0.68;
    // Fast, slashing storm streaks catching the golden headlamp fog and silver lightning.
    near.minSize = 0.0065 * mobileScale;
    near.maxSize = 0.0115 * mobileScale;
    near.minScaleY = 26;
    near.maxScaleY = 44;

    this.far = new RainStreaks(scene, budget.weatherFarCount, budget.weatherFarRate);
    const far = this.far.system;
    far.emitter = new Vector3(0, 9.2, 0);
    far.minEmitBox.set(-18, 0, 10);
    far.maxEmitBox.set(18, 0, 52);
    far.minEmitPower = far.maxEmitPower = 1;
    far.minLifeTime = 0.65;
    far.maxLifeTime = 0.82;
    far.minSize = 0.0055 * mobileScale;
    far.maxSize = 0.009 * mobileScale;
    far.minScaleY = 24;
    far.maxScaleY = 38;
    this.update(0, 6.8, 0);
  }

  update(t: number, speed: number, flash: number): void {
    const squall = 0.5 + 0.5 * Math.sin(t * 0.29 + 0.8);
    const gust =
      1.05 + Math.sin(t * 0.61) * 0.48 + Math.sin(t * 1.43) * 0.26 + squall * 0.5 + flash * 0.9;
    this.near.system.direction1.set(-gust, -12.4, -speed - 0.55);
    this.near.system.direction2.set(-gust * 0.58, -10.5, -speed + 0.35);
    this.far.system.direction1.set(-gust, -12.4, -speed - 0.55);
    this.far.system.direction2.set(-gust * 0.58, -10.5, -speed + 0.35);
    this.near.light(flash, 0.28, 0.72);
    this.far.light(flash, 0.02, 0.2);
  }

  dispose(): void {
    this.near.system.dispose();
    this.far.system.dispose();
  }
}
