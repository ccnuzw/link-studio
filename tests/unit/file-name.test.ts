import { describe, expect, it } from "vitest";
import {
  fileNameCollisionKey,
  sanitizeFileName,
} from "../../packages/link-studio-core/src/file-name";

describe("sanitizeFileName", () => {
  it("replaces Windows-invalid characters and strips trailing dots/spaces", () => {
    expect(sanitizeFileName('a<b>:c"d/e\\f|g?h*.mp4. ')).toBe("a_b__c_d_e_f_g_h_.mp4");
  });

  it("avoids Windows reserved device names while preserving extensions", () => {
    expect(sanitizeFileName("CON.mp4")).toBe("_CON.mp4");
    expect(sanitizeFileName("nul")).toBe("_nul");
    expect(sanitizeFileName("COM1.txt")).toBe("_COM1.txt");
    expect(sanitizeFileName("LPT9.png")).toBe("_LPT9.png");
  });
});

describe("fileNameCollisionKey", () => {
  it("normalizes Windows case-insensitive and Unicode-equivalent collisions", () => {
    expect(fileNameCollisionKey("Shot.PNG")).toBe(fileNameCollisionKey("shot.png"));
    expect(fileNameCollisionKey("Cafe\u0301.png")).toBe(fileNameCollisionKey("Café.png"));
  });
});
