import { dramaAssetMeta } from "../../../packages/link-studio-core/src/canvas.ts";
import type {
  DramaDocument,
  DramaJobRecord,
} from "../../../packages/link-studio-core/src/drama.ts";
import {
  type DramaBio,
  parseDramaBios,
} from "../../../packages/link-studio-core/src/drama-script.ts";
import type { ProjectState } from "../../../packages/link-studio-core/src/project.ts";
import { projectCanvas } from "./canvas.ts";

function entityMarkdown(name: string, aliases: readonly string[], note: string): string {
  const aliasText = aliases.length ? `（别名：${aliases.join("、")}）` : "";
  return `## ${name}${aliasText}\n${note}`.trim();
}

const normalized = (value: string) => value.trim().toLocaleLowerCase();

function bioMatchesEntity(bio: DramaBio, names: readonly string[]): boolean {
  const own = new Set(names.map(normalized));
  return [bio.name, ...bio.aliases].some((candidate) => own.has(normalized(candidate)));
}

export function dramaEntitiesMarkdown(doc: DramaDocument, type: "character" | "location"): string {
  const entities = doc.structured_script?.entities.filter((entity) => entity.type === type) ?? [];
  if (type === "location") {
    // 只列写了描述的地点：没有描述的地点只有名字，不提供信息。
    return entities
      .filter((entity) => entity.note.trim())
      .map((entity) => entityMarkdown(entity.name, entity.aliases, entity.note))
      .join("\n\n");
  }
  const lines: string[] = [];
  const matchedBios = new Set<number>();
  const bios = parseDramaBios(doc.characters_md ?? "");
  for (const entity of entities) {
    if (!entity.confirmed) continue;
    const names = [entity.name, ...entity.aliases];
    const bioIndex = bios.findIndex(
      (bio, index) => !matchedBios.has(index) && bioMatchesEntity(bio, names),
    );
    const bio = bioIndex >= 0 ? bios[bioIndex] : undefined;
    if (bioIndex >= 0) matchedBios.add(bioIndex);
    lines.push(
      entityMarkdown(
        entity.name,
        entity.aliases,
        entity.note.trim() ? entity.note : (bio?.text ?? ""),
      ),
    );
  }
  // 人物表里还没有的传记条目补进上下文，避免实体存在后整份 characters_md 被忽略。
  for (const [index, bio] of bios.entries()) {
    if (matchedBios.has(index) || !bio.name.trim()) continue;
    lines.push(entityMarkdown(bio.name, bio.aliases, bio.text));
  }
  if (!lines.length) return doc.characters_md;
  return lines.join("\n\n");
}

type Entry = NonNullable<DramaJobRecord["known_cast"]>[number];
const normalize = (value: string) => value.trim().toLocaleLowerCase();

export function dramaKnownCast(state: ProjectState, doc: DramaDocument) {
  const firstUnit = doc.planning?.recent_batches?.[0];
  const recent = firstUnit
    ? (doc.episodes.find((episode) => (episode.unit_to ?? 0) >= firstUnit)?.episode_no ?? 1)
    : 1;
  const candidates = projectCanvas(state.canvas)
    .nodes.flatMap((node) => {
      if (node.type !== "creative") return [];
      const asset = dramaAssetMeta(node.data);
      if (!asset?.name.trim()) return [];
      const first = asset.episodes?.length ? Math.min(...asset.episodes) : 0;
      const last = asset.episodes?.length
        ? Math.max(...asset.episodes)
        : asset.episodes
          ? recent
          : 0;
      const rank = asset.type === "character" ? 0 : last >= recent ? 1 : 2;
      const desc = Array.from(
        (asset.type === "character" && node.data.character?.description) ||
          asset.description ||
          node.data.text ||
          "",
      )
        .slice(0, 80)
        .join("");
      const entry: Entry = {
        type: asset.type,
        name: asset.name,
        aliases: asset.aliases,
        ...(rank !== 2 && asset.look && { look: asset.look }),
        ...(rank !== 2 && desc && { desc }),
      };
      return [{ first, rank, entry }];
    })
    .sort((left, right) => left.rank - right.rank || left.first - right.first);
  const entities = (doc.structured_script?.entities ?? []).map((entity) => ({
    first: 0,
    rank: entity.type === "character" ? -1 : 0,
    entry: {
      type: entity.type,
      name: entity.name,
      aliases: entity.aliases,
      ...(entity.note.trim() && { desc: Array.from(entity.note).slice(0, 80).join("") }),
      ...(entity.type === "character" && { look: "" }),
    } satisfies Entry,
  }));
  const known = new Set(candidates.map(({ entry }) => `${entry.type}:${normalize(entry.name)}`));
  const all = [
    ...entities.filter(({ entry }) => !known.has(`${entry.type}:${normalize(entry.name)}`)),
    ...candidates,
  ];
  const kept: typeof candidates = [];
  const size = (entry: Entry) =>
    Array.from(
      JSON.stringify(entry).replace(
        /[<>&\u2028\u2029]/gu,
        (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
      ),
    ).length + 1;
  let remaining = 11998;
  for (const candidate of all) {
    const { entry } = candidate;
    if (size(entry) > remaining) {
      delete entry.look;
      delete entry.desc;
    }
    const chars = size(entry);
    if (chars <= remaining) {
      remaining -= chars;
      kept.push(candidate);
    }
  }
  return kept.sort((left, right) => left.first - right.first).map((item) => item.entry);
}
