import { describe, expect, it } from "vitest";
import { classifyDevice, type DeviceSignals } from "@/render/DeviceProfile";

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/141.0 Safari/537.36";
const WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36";

const desktop = (gpu: Partial<DeviceSignals>, ua = WIN): DeviceSignals => ({
  webgpu: true,
  vendor: "",
  architecture: "",
  description: "",
  isFallbackAdapter: false,
  userAgent: ua,
  uaMobile: false,
  maxTouchPoints: 0,
  touchOnly: false,
  screenShort: 900,
  ...gpu,
});

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 16; Pixel Tablet) AppleWebKit/537.36 Chrome/141.0 Safari/537.36";

describe("classifyDevice: who can play", () => {
  it("lets phones with WebGPU play, on Low", () => {
    const iphone = classifyDevice(desktop({ vendor: "apple", screenShort: 393 }, IPHONE));
    expect(iphone).toMatchObject({ blocked: null, formFactor: "phone", quality: "low" });
    const android = classifyDevice(
      desktop({ vendor: "qualcomm", uaMobile: true, screenShort: 412 }, ANDROID_PHONE),
    );
    expect(android).toMatchObject({ blocked: null, formFactor: "phone", quality: "low" });
  });

  it("lets tablets play, iPads included (they report a Mac user agent with a touch screen)", () => {
    const ipad = classifyDevice(desktop({ vendor: "apple", maxTouchPoints: 5 }, MAC));
    expect(ipad).toMatchObject({ blocked: null, formFactor: "tablet", quality: "low" });
    const android = classifyDevice(desktop({ vendor: "arm", screenShort: 800 }, ANDROID_TABLET));
    expect(android).toMatchObject({ blocked: null, formFactor: "tablet" });
  });

  it("treats devices with no mouse or trackpad as touch devices", () => {
    expect(classifyDevice(desktop({ vendor: "intel", touchOnly: true })).formFactor).toBe("tablet");
    expect(
      classifyDevice(desktop({ vendor: "intel", touchOnly: true, screenShort: 360 })).formFactor,
    ).toBe("phone");
  });

  it("names WebGPU browsers to phones and tablets without one", () => {
    expect(classifyDevice(desktop({ webgpu: false }, IPHONE)).blocked).toBe("mobile");
    expect(classifyDevice(desktop({ webgpu: false }, ANDROID_TABLET)).blocked).toBe("mobile");
  });

  it("blocks browsers without WebGPU and software renderers", () => {
    expect(classifyDevice(desktop({ webgpu: false })).blocked).toBe("no-webgpu");
    expect(classifyDevice(desktop({ isFallbackAdapter: true })).blocked).toBe("software-renderer");
    expect(classifyDevice(desktop({ vendor: "google", architecture: "swiftshader" })).blocked).toBe(
      "software-renderer",
    );
    expect(
      classifyDevice(desktop({ vendor: "google", architecture: "swiftshader" }, IPHONE)).blocked,
    ).toBe("software-renderer");
  });

  it("keeps touch-screen laptops with a trackpad on the desktop path", () => {
    const laptop = classifyDevice(
      desktop({ vendor: "intel", architecture: "gen-12lp", maxTouchPoints: 10 }),
    );
    expect(laptop).toMatchObject({ blocked: null, formFactor: "desktop" });
  });
});

describe("classifyDevice: starting preset", () => {
  const quality = (gpu: Partial<DeviceSignals>, ua?: string) =>
    classifyDevice(desktop(gpu, ua)).quality;

  it("puts integrated graphics on Low", () => {
    expect(quality({ vendor: "intel", architecture: "gen-12lp" })).toBe("low");
    expect(quality({ vendor: "intel", architecture: "xe-lpg" })).toBe("low");
    expect(
      quality({ vendor: "amd", architecture: "rdna-3", description: "amd radeon(tm) graphics" }),
    ).toBe("low");
    expect(quality({ vendor: "qualcomm", architecture: "adreno-x1" })).toBe("low");
  });

  it("starts Apple silicon on Medium (the M1 Pro reference machine)", () => {
    const apple = classifyDevice(desktop({ vendor: "apple", architecture: "metal-3" }, MAC));
    expect(apple).toMatchObject({ blocked: null, quality: "medium", integrated: true });
  });

  it("maps discrete GPU families to presets", () => {
    expect(quality({ vendor: "nvidia", architecture: "pascal" })).toBe("low");
    expect(quality({ vendor: "nvidia", architecture: "turing" })).toBe("medium");
    expect(quality({ vendor: "nvidia", architecture: "ampere" })).toBe("high");
    expect(quality({ vendor: "nvidia", architecture: "ada" })).toBe("ultra");
    expect(quality({ vendor: "amd", architecture: "rdna-2" })).toBe("medium");
    expect(quality({ vendor: "amd", architecture: "rdna-3" })).toBe("high");
    expect(quality({ vendor: "intel", architecture: "xe-hpg" })).toBe("medium");
  });

  it("starts unknown GPUs on Low, where dynamic resolution can only help", () => {
    expect(quality({ vendor: "", architecture: "" })).toBe("low");
  });

  it("classifies Android and iOS mobile/tablet hardware tiers from device specs", () => {
    const lowPhone = classifyDevice(
      desktop(
        {
          vendor: "arm",
          uaMobile: true,
          screenShort: 384,
          deviceMemory: 4,
          hardwareConcurrency: 4,
        },
        ANDROID_PHONE,
      ),
    );
    expect(lowPhone).toMatchObject({ formFactor: "phone", os: "android", hardwareTier: "low" });

    const proIphone = classifyDevice(
      desktop(
        { vendor: "apple", screenShort: 430, hardwareConcurrency: 6, devicePixelRatio: 3 },
        IPHONE,
      ),
    );
    expect(proIphone).toMatchObject({ formFactor: "phone", os: "ios", hardwareTier: "high" });

    const ipadPro = classifyDevice(
      desktop(
        {
          vendor: "apple",
          maxTouchPoints: 5,
          hardwareConcurrency: 8,
          maxTextureDimension2D: 16384,
        },
        MAC,
      ),
    );
    expect(ipadPro).toMatchObject({ formFactor: "tablet", os: "ios", hardwareTier: "high" });

    const entryTablet = classifyDevice(
      desktop({ vendor: "arm", screenShort: 800, deviceMemory: 4 }, ANDROID_TABLET),
    );
    expect(entryTablet).toMatchObject({ formFactor: "tablet", os: "android", hardwareTier: "low" });
  });
});
