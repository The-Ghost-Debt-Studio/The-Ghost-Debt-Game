import { readFileSync, statSync } from "node:fs";

/**
 * True when a Git LFS file is only its pointer (as in CI checkouts without LFS), so
 * tests that read the real binary can skip instead of failing.
 */
export function isLfsPointer(path: string): boolean {
  return readFileSync(path).subarray(0, 40).toString().startsWith("version https://git-lfs");
}

/**
 * Real asset byte size, reading the recorded `size` field when GitHub Actions checks out
 * an LFS pointer instead of the binary blob.
 */
export function assetByteSize(path: string): number {
  return isLfsPointer(path)
    ? Number(readFileSync(path, "utf8").match(/^size\s+(\d+)$/m)?.[1] ?? 0)
    : statSync(path).size;
}
