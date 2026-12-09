// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { preparePhoto, PhotoProblem, sniffPhotoType } from "./photo";

const bytes = (...b: number[]) => new Blob([new Uint8Array([...b, ...Array.from({ length: 16 }, () => 0)])]);

describe("sniffPhotoType", () => {
  it("reads PNG, JPEG and WebP from the first bytes", async () => {
    expect(await sniffPhotoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(await sniffPhotoType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(await sniffPhotoType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
  });

  it("doesn't trust the name or type: an SVG called photo.png is not an image it accepts", async () => {
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], "photo.png", { type: "image/png" });
    expect(await sniffPhotoType(svg)).toBeUndefined();
    await expect(preparePhoto(svg)).rejects.toThrow(PhotoProblem);
    await expect(preparePhoto(svg)).rejects.toThrow("That file isn’t a PNG or JPG. Choose a photo saved as PNG or JPG.");
  });

  it("refuses a file over 1 MB before reading it", async () => {
    const big = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), new Uint8Array(1024 * 1024)], "big.png");
    await expect(preparePhoto(big)).rejects.toThrow("That photo is over 1 MB. Choose a smaller one.");
  });
});
