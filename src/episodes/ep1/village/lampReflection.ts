import { Constants } from "@babylonjs/core/Engines/constants";
import { HDRFiltering } from "@babylonjs/core/Materials/Textures/Filtering/hdrFiltering";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CubeMapToSphericalPolynomialTools } from "@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial";
import { ToHalfFloat } from "@babylonjs/core/Misc/textureTools";
import type { Scene } from "@babylonjs/core/scene";

/** What the old metal mirrors: a dark yard, a lamp low on the left, a strip of night sky. */
export function createLampReflection(scene: Scene): RawCubeTexture {
  const size = 64;
  const dir = new Vector3();
  const lobe = (x: number, y: number, z: number, sharpness: number) =>
    Math.exp(
      sharpness * ((dir.x * x + dir.y * y + dir.z * z) / Math.sqrt(x * x + y * y + z * z) - 1),
    );
  // Right, left, up, down, front, back.
  const aim: ((u: number, v: number) => Vector3)[] = [
    (u, v) => dir.set(1, -v, -u),
    (u, v) => dir.set(-1, -v, u),
    (u, v) => dir.set(u, 1, v),
    (u, v) => dir.set(u, -1, -v),
    (u, v) => dir.set(u, -v, 1),
    (u, v) => dir.set(-u, -v, -1),
  ];
  const faces = aim.map((point) => {
    const face = new Float32Array(size * size * 4);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        point(((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1).normalize();
        const lamp = 26 * lobe(-0.9, -0.1, -0.8, 60) + 2.2 * lobe(-0.8, 0.1, -0.8, 5);
        const sky = 0.5 * lobe(0.5, 1, -0.5, 8) + 0.06 * Math.max(0, dir.y);
        const front = 0.5 * lobe(0.1, 0.35, -1, 9);
        face.set(
          [
            0.012 + lamp + sky * 0.45 + front * 0.9,
            0.011 + lamp * 0.62 + sky * 0.62 + front * 0.72,
            0.012 + lamp * 0.28 + sky + front * 0.55,
            1,
          ],
          (j * size + i) * 4,
        );
      }
    return face;
  });
  const cube = new RawCubeTexture(
    scene,
    faces.map((face) => Uint16Array.from(face, ToHalfFloat)),
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_HALF_FLOAT,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  cube.name = "T_lamp_reflection";
  cube.gammaSpace = false;
  cube.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
    size,
    right: faces[0],
    left: faces[1],
    up: faces[2],
    down: faces[3],
    front: faces[4],
    back: faces[5],
    format: Constants.TEXTUREFORMAT_RGBA,
    type: Constants.TEXTURETYPE_FLOAT,
    gammaSpace: false,
  });
  return cube;
}

/** Blurs the reflection for rougher metal. Without it the metal is only a little too crisp. */
export function softenReflection(scene: Scene, cube: RawCubeTexture): Promise<void> {
  return new HDRFiltering(scene.getEngine(), { hdrScale: 1 })
    .prefilter(cube)
    .catch((error: unknown) => console.warn("[close-up] The reflection stays unfiltered.", error));
}
