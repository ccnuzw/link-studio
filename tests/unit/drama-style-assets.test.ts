import { access } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import dramaStyles from "../../packages/link-studio-core/src/drama-styles.json";

const migratedStyles = [
  "hyperreal_cg_3d",
  "cinematic_cg_anime",
  "ink_wash",
  "retro_film",
  "noir_monochrome",
  "ghibli_watercolor",
  "wuxia_film",
  "cyberpunk_real",
] as const;

describe("drama style asset catalog", () => {
  it("includes every migrated P2 style and its poster asset", async () => {
    const keys = new Set(dramaStyles.styles.map(({ key }) => key));
    for (const key of migratedStyles) {
      expect(keys.has(key)).toBe(true);
      await expect(
        access(join(process.cwd(), "src/renderer/workspace/drama-style-assets", `${key}.webp`)),
      ).resolves.toBeUndefined();
    }
  });
});
