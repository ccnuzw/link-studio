import {
  type DramaDocument,
  dramaScriptElementCanDelete,
  dramaScriptElementCanType,
  ensureStructuredDramaScript,
  requirePresent,
  type StructuredDramaEpisodeScript,
  type StructuredDramaScript,
  type StructuredDramaScriptEntity,
  type StructuredDramaScriptScene,
  validateDramaScenes,
} from "@link-studio/core";
import { EditorContent, useEditor } from "@tiptap/react";
import {
  ArrowRight,
  Clapperboard,
  GripVertical,
  LayoutGrid,
  type LucideIcon,
  MessageSquare,
  NotebookPen,
  Quote,
  Rewind,
  SkipForward,
  Type,
  UserRound,
  Waves,
} from "lucide-react";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t, useLocale } from "../i18n";
import { Autosaver, type AutosaveStatus } from "./drama-autosave";
import { useDramaSaveStatus } from "./drama-save-status";
import { DramaScriptSceneRailContext } from "./drama-script-layout";
import { markdownExtensions, TextFormatBar } from "./text-editor-format";

function entityName(script: StructuredDramaScript | undefined, id: string) {
  return script?.entities.find((entity) => entity.id === id)?.name ?? "";
}

function entityChoices(
  script: StructuredDramaScript | undefined,
  type: StructuredDramaScriptEntity["type"],
) {
  return script?.entities.filter((entity) => entity.type === type) ?? [];
}

function entityIdForName(
  entities: readonly StructuredDramaScriptEntity[],
  type: StructuredDramaScriptEntity["type"],
  raw: string,
) {
  const name = raw.trim().toLocaleLowerCase();
  return entities.find(
    (entity) =>
      entity.type === type &&
      [entity.name, ...entity.aliases].some(
        (candidate) => candidate.trim().toLocaleLowerCase() === name,
      ),
  )?.id;
}

function cloneEpisode(value: StructuredDramaEpisodeScript) {
  return structuredClone(value);
}

function parseSaveValue(value: string):
  | {
      kind: "structured";
      episode: StructuredDramaEpisodeScript;
      entities: StructuredDramaScriptEntity[];
    }
  | { kind: "markdown"; markdown: string } {
  if (value.startsWith("structured:")) {
    const parsed = JSON.parse(value.slice("structured:".length)) as {
      episode: StructuredDramaEpisodeScript;
      entities: StructuredDramaScriptEntity[];
    };
    return { kind: "structured", episode: parsed.episode, entities: parsed.entities };
  }
  return { kind: "markdown", markdown: value.slice("markdown:".length) };
}

function findEntityCollision(entities: readonly StructuredDramaScriptEntity[]) {
  for (let index = 0; index < entities.length; index++) {
    const item = entities[index];
    if (!item) continue;
    const names = [item.name, ...item.aliases]
      .map((name) => name.trim().toLocaleLowerCase())
      .filter(Boolean);
    if (new Set(names).size !== names.length) return `${item.name} 的名称和别名重复`;
    const nameSet = new Set(names);
    const other = entities
      .slice(index + 1)
      .find(
        (candidate) =>
          candidate.type === item.type &&
          [candidate.name, ...candidate.aliases].some((name) =>
            nameSet.has(name.trim().toLocaleLowerCase()),
          ),
      );
    if (other) return `「${item.name}」与「${other.name}」的名称或别名冲突`;
  }
  return "";
}

export function structuredDraftStateFromDocument(document: DramaDocument, episodeNo: number) {
  const freshDocument = structuredClone(document);
  ensureStructuredDramaScript(freshDocument);
  const script = freshDocument.structured_script;
  return {
    episode: script?.episodes[String(episodeNo)],
    entities: script?.entities ?? [],
  };
}

function StructuredScriptEditor({
  script,
  episode,
  episodeNo,
  sceneId,
  locked,
  onChange,
  onEntityChange,
  onMarkdownMode,
}: {
  script: StructuredDramaScript;
  episode: StructuredDramaEpisodeScript;
  episodeNo: number;
  sceneId?: string;
  locked: boolean;
  onChange: (next: StructuredDramaEpisodeScript) => void;
  onEntityChange: (next: StructuredDramaScriptEntity[]) => void;
  onMarkdownMode: () => void;
}) {
  const sceneRailTarget = useContext(DramaScriptSceneRailContext);
  const characters = useMemo(() => entityChoices(script, "character"), [script]);
  const locations = useMemo(() => entityChoices(script, "location"), [script]);
  const [activeScene, setActiveScene] = useState(episode.scenes[0]?.id ?? "");
  const [activeElement, setActiveElement] = useState<{ scene: number; element: number }>();
  const [validationError, setValidationError] = useState("");
  const [dragScene, setDragScene] = useState<number>();
  useEffect(() => {
    if (!sceneId || !episode.scenes.some((scene) => scene.id === sceneId)) return;
    setActiveScene(sceneId);
    document.querySelectorAll<HTMLElement>("[data-scene-id]").forEach((element) => {
      if (element.dataset.sceneId === sceneId) element.scrollIntoView?.({ block: "center" });
    });
  }, [episode.scenes, sceneId]);

  useEffect(() => {
    if (!episode.scenes.some((scene) => scene.id === activeScene)) {
      setActiveScene(episode.scenes[0]?.id ?? "");
    }
  }, [activeScene, episode.scenes]);

  const updateScene = (index: number, patch: Partial<StructuredDramaScriptScene>) => {
    const next = cloneEpisode(episode);
    const scene = next.scenes[index];
    if (!scene) return;
    Object.assign(scene, patch);
    onChange(next);
  };
  const entityIdForInput = (type: StructuredDramaScriptEntity["type"], raw: string) => {
    const name = raw.trim();
    if (!name) return "";
    const existing = script.entities.find(
      (entity) =>
        entity.type === type &&
        [entity.name, ...entity.aliases].some(
          (candidate) => candidate.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
        ),
    );
    if (existing) return existing.id;
    const created: StructuredDramaScriptEntity = {
      id: `ls_entity_${crypto.randomUUID()}`,
      type,
      name,
      aliases: [],
      note: "",
      canvas_node_id: "",
      confirmed: false,
    };
    onEntityChange([...script.entities, created]);
    return created.id;
  };

  const addScene = (after = episode.scenes.length - 1) => {
    const next = cloneEpisode(episode);
    const scene: StructuredDramaScriptScene = {
      id: `ls_scene_${crypto.randomUUID()}`,
      int_ext: "",
      time_label: "",
      location_id: "",
      title: "",
      summary: "",
      emotions: [],
      extra_character_ids: [],
      props: [],
      elements: [],
    };
    next.scenes.splice(Math.max(0, after + 1), 0, scene);
    onChange(next);
    setActiveScene(scene.id);
  };

  const reportProblem = (problem: { scene: number; element: number; message: string } | null) => {
    setValidationError(
      problem ? `第 ${problem.scene + 1} 场第 ${problem.element + 1} 行：${problem.message}` : "",
    );
    return problem;
  };
  const insertElement = (
    sceneIndex: number,
    insertAt: number,
    type: StructuredDramaEpisodeScript["scenes"][number]["elements"][number]["type"],
  ) => {
    const next = cloneEpisode(episode);
    const scene = next.scenes[sceneIndex];
    if (!scene) return;
    const element = {
      id: `ls_element_${crypto.randomUUID()}`,
      type,
      text: "",
      character_id: type === "character" ? (characters[0]?.id ?? "") : "",
      extension: "" as const,
    };
    const inserted = [element];
    if (type === "character")
      inserted.push({
        id: `ls_element_${crypto.randomUUID()}`,
        type: "dialogue",
        text: "",
        character_id: "",
        extension: "" as const,
      });
    scene.elements.splice(insertAt, 0, ...inserted);
    const problem = reportProblem(validateDramaScenes(next.scenes));
    if (problem) return;
    onChange(next);
    setActiveElement({ scene: sceneIndex, element: insertAt });
  };

  const setActiveType = (
    type: StructuredDramaEpisodeScript["scenes"][number]["elements"][number]["type"],
  ) => {
    if (type === "flashback_start" || type === "flashback_end") {
      if (activeElement) {
        insertElement(activeElement.scene, activeElement.element + 1, type);
      } else {
        const sceneIndex = Math.max(
          0,
          episode.scenes.findIndex((scene) => scene.id === activeScene),
        );
        const scene = episode.scenes[sceneIndex];
        if (scene) insertElement(sceneIndex, scene.elements.length, type);
      }
      return;
    }
    if (!activeElement) {
      const sceneIndex = Math.max(
        0,
        episode.scenes.findIndex((scene) => scene.id === activeScene),
      );
      const scene = episode.scenes[sceneIndex];
      if (scene) insertElement(sceneIndex, scene.elements.length, type);
      return;
    }
    const next = cloneEpisode(episode);
    const scene = next.scenes[activeElement.scene];
    const target = scene?.elements[activeElement.element];
    if (!scene || !target) return;
    if (target.type === type) return;
    const reason = dramaScriptElementCanType(scene.elements, activeElement.element, type);
    if (reason) {
      reportProblem({
        scene: activeElement.scene,
        element: activeElement.element,
        message: reason,
      });
      return;
    }
    const previousText = target.text;
    target.type = type;
    target.character_id =
      type === "character" ? target.character_id || characters[0]?.id || "" : "";
    if (type === "character") {
      target.text = "";
      const following = scene.elements[activeElement.element + 1];
      if (!following || (following.type !== "parenthetical" && following.type !== "dialogue")) {
        const dialogueElement = {
          id: `ls_element_${crypto.randomUUID()}`,
          type: "dialogue" as const,
          text: previousText,
          character_id: "",
          extension: "" as const,
        };
        scene.elements.splice(activeElement.element + 1, 0, dialogueElement);
      }
    }
    const problem = reportProblem(validateDramaScenes(next.scenes));
    if (problem) return;
    onChange(next);
  };

  const cycleTypes = [
    "action",
    "character",
    "parenthetical",
    "dialogue",
    "transition",
    "subtitle",
    "shot",
    "note",
  ] as const;

  const elementTypes = [
    ["action", "动作"],
    ["character", "角色"],
    ["parenthetical", "括号"],
    ["dialogue", "对白"],
    ["transition", "转场"],
    ["subtitle", "字幕"],
    ["shot", "空镜"],
    ["note", "备注"],
    ["flashback_start", "闪回"],
    ["flashback_end", "闪回结束"],
  ] as const;
  const elementIcons: Record<(typeof elementTypes)[number][0], LucideIcon> = {
    action: Waves,
    character: UserRound,
    parenthetical: Quote,
    dialogue: MessageSquare,
    transition: ArrowRight,
    subtitle: Type,
    shot: Clapperboard,
    note: NotebookPen,
    flashback_start: Rewind,
    flashback_end: SkipForward,
  };

  return (
    <section className="drama-structured-script" aria-label={`第 ${episodeNo} 集结构化剧本`}>
      {!locked && (
        <fieldset className="drama-script-mode-group">
          <legend>剧本编辑模式</legend>
          <div className="drama-script-elementbar" role="toolbar" aria-label="剧本元素">
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                const sceneIndex =
                  activeElement?.scene ??
                  episode.scenes.findIndex((scene) => scene.id === activeScene);
                addScene(sceneIndex);
              }}
            >
              <LayoutGrid size={16} aria-hidden="true" />
              场次
            </button>
            {elementTypes.map(([type, label]) => {
              const activeSceneElements = activeElement
                ? episode.scenes[activeElement.scene]?.elements
                : undefined;
              const reason =
                activeElement &&
                activeSceneElements &&
                type !== "flashback_start" &&
                type !== "flashback_end"
                  ? dramaScriptElementCanType(activeSceneElements, activeElement.element, type)
                  : "";
              return (
                <button
                  key={type}
                  type="button"
                  title={reason || undefined}
                  disabled={Boolean(reason)}
                  onMouseDown={(event) => event.preventDefault()}
                  aria-pressed={
                    activeElement
                      ? episode.scenes[activeElement.scene]?.elements[activeElement.element]
                          ?.type === type
                      : false
                  }
                  onClick={() => setActiveType(type)}
                >
                  {(() => {
                    const Icon = elementIcons[type];
                    return <Icon size={16} aria-hidden="true" />;
                  })()}
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              className="drama-script-mode-action"
              onClick={onMarkdownMode}
              aria-label="Markdown"
            >
              Markdown
            </button>
          </div>
        </fieldset>
      )}

      <div className="drama-script-workspace">
        <div className="drama-script-paper">
          {episode.heading && <h3 className="drama-script-heading">{episode.heading}</h3>}
          {episode.preface && <p className="drama-script-preface-text">{episode.preface}</p>}
          {validationError && (
            <p className="drama-script-entity-error" role="alert">
              {validationError}
            </p>
          )}
          {episode.warnings.length > 0 && (
            <div className="drama-script-warnings" role="status">
              {episode.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          )}

          {episode.scenes.map((scene, sceneIndex) => {
            const cast = [
              ...new Set([
                ...scene.elements
                  .filter((item) => item.type === "character")
                  .map((item) => item.character_id),
                ...scene.extra_character_ids,
              ]),
            ]
              .map((id) => entityName(script, id))
              .filter(Boolean);
            return (
              <section
                className="drama-script-scene"
                key={scene.id}
                data-scene-id={scene.id}
                onFocusCapture={() => setActiveScene(scene.id)}
              >
                <header className="drama-scene-heading">
                  <span className="drama-scene-number">
                    {episodeNo}-{sceneIndex + 1}
                  </span>
                  <select
                    aria-label={`第 ${sceneIndex + 1} 场时间`}
                    disabled={locked}
                    value={scene.time_label}
                    onChange={(event) =>
                      updateScene(sceneIndex, { time_label: event.target.value })
                    }
                  >
                    <option value="">时间</option>
                    {["日", "夜", "清晨", "黄昏", "傍晚", "深夜"].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`第 ${sceneIndex + 1} 场内外景`}
                    disabled={locked}
                    value={scene.int_ext}
                    onChange={(event) =>
                      updateScene(sceneIndex, {
                        int_ext: event.target.value as StructuredDramaScriptScene["int_ext"],
                      })
                    }
                  >
                    <option value="">内外景</option>
                    <option value="interior">内</option>
                    <option value="exterior">外</option>
                    <option value="interior_exterior">内外</option>
                  </select>
                  <input
                    aria-label={`第 ${sceneIndex + 1} 场地点`}
                    disabled={locked}
                    list={`drama-locations-${episodeNo}`}
                    value={entityName(script, scene.location_id)}
                    placeholder="地点"
                    onChange={(event) => {
                      const itemId = entityIdForName(
                        script.entities,
                        "location",
                        event.target.value,
                      );
                      if (itemId) updateScene(sceneIndex, { location_id: itemId });
                    }}
                    onBlur={(event) => {
                      const value = event.target.value.trim();
                      const itemId = entityIdForName(script.entities, "location", value);
                      updateScene(sceneIndex, {
                        location_id: itemId ?? entityIdForInput("location", value),
                      });
                    }}
                  />
                  <datalist id={`drama-locations-${episodeNo}`}>
                    {locations.flatMap((item) =>
                      [item.name, ...item.aliases].map((name) => (
                        <option key={`${item.id}:${name}`} value={name} />
                      )),
                    )}
                  </datalist>
                  <input
                    aria-label={`第 ${sceneIndex + 1} 场短标题`}
                    className="drama-scene-title"
                    disabled={locked}
                    placeholder="场次标题"
                    value={scene.title}
                    onChange={(event) => updateScene(sceneIndex, { title: event.target.value })}
                  />
                  {!locked && episode.scenes.length > 1 && (
                    <button
                      type="button"
                      className="drama-scene-delete"
                      onClick={() =>
                        onChange({
                          ...episode,
                          scenes: episode.scenes.filter((_, index) => index !== sceneIndex),
                        })
                      }
                    >
                      删除
                    </button>
                  )}
                </header>
                {cast.length > 0 && <p className="drama-scene-cast">出场人物：{cast.join("、")}</p>}

                <div className="drama-script-elements">
                  {scene.elements.map((item, elementIndex) => {
                    const selected =
                      activeElement?.scene === sceneIndex && activeElement.element === elementIndex;
                    const common = {
                      onFocus: () => setActiveElement({ scene: sceneIndex, element: elementIndex }),
                    };
                    return (
                      <div
                        className="drama-script-element"
                        data-active={selected || undefined}
                        data-type={item.type}
                        key={item.id}
                      >
                        {!locked && <span className="drama-script-caret" aria-hidden="true" />}
                        {item.type === "character" ? (
                          <div className="drama-script-character-row">
                            <input
                              {...common}
                              disabled={locked}
                              list={`drama-characters-${episodeNo}`}
                              value={entityName(script, item.character_id)}
                              placeholder="选择角色"
                              onKeyDown={(event) => {
                                if (locked) return;
                                if (event.key === "Tab") {
                                  event.preventDefault();
                                  const nextType = event.shiftKey ? "action" : "parenthetical";
                                  const reason = dramaScriptElementCanType(
                                    scene.elements,
                                    elementIndex,
                                    nextType,
                                  );
                                  if (reason) {
                                    reportProblem({
                                      scene: sceneIndex,
                                      element: elementIndex,
                                      message: reason,
                                    });
                                    return;
                                  }
                                  const next = cloneEpisode(episode);
                                  const target = next.scenes[sceneIndex]?.elements[elementIndex];
                                  if (!target) return;
                                  target.type = nextType;
                                  target.character_id = "";
                                  const problem = reportProblem(validateDramaScenes(next.scenes));
                                  if (problem) return;
                                  onChange(next);
                                } else if (event.key === "Enter") {
                                  event.preventDefault();
                                  insertElement(sceneIndex, elementIndex + 1, "dialogue");
                                }
                              }}
                              onChange={(event) => {
                                const characterId = entityIdForName(
                                  script.entities,
                                  "character",
                                  event.target.value,
                                );
                                if (characterId) {
                                  const next = cloneEpisode(episode);
                                  const target = next.scenes[sceneIndex]?.elements[elementIndex];
                                  if (!target) return;
                                  target.character_id = characterId;
                                  onChange(next);
                                }
                              }}
                              onBlur={(event) => {
                                const next = cloneEpisode(episode);
                                const target = next.scenes[sceneIndex]?.elements[elementIndex];
                                if (!target) return;
                                const value = event.target.value.trim();
                                target.character_id =
                                  entityIdForName(script.entities, "character", value) ??
                                  entityIdForInput("character", value);
                                onChange(next);
                              }}
                            />
                            <datalist id={`drama-characters-${episodeNo}`}>
                              {characters.flatMap((character) =>
                                [character.name, ...character.aliases].map((name) => (
                                  <option key={`${character.id}:${name}`} value={name} />
                                )),
                              )}
                            </datalist>
                            <span className="drama-script-character-colon" aria-hidden="true">
                              ：
                            </span>
                            <button
                              type="button"
                              disabled={locked}
                              className="drama-extension"
                              onClick={() => {
                                const next = cloneEpisode(episode);
                                const target = next.scenes[sceneIndex]?.elements[elementIndex];
                                if (!target) return;
                                target.extension =
                                  target.extension === ""
                                    ? "OS"
                                    : target.extension === "OS"
                                      ? "VO"
                                      : "";
                                onChange(next);
                              }}
                            >
                              {item.extension || "OS/VO"}
                            </button>
                          </div>
                        ) : item.type === "flashback_start" || item.type === "flashback_end" ? (
                          <div
                            {...common}
                            tabIndex={locked ? undefined : 0}
                            className="drama-script-marker"
                          >
                            {item.type === "flashback_start" ? "闪回" : "闪回结束"}
                          </div>
                        ) : (
                          <textarea
                            {...common}
                            disabled={locked}
                            rows={1}
                            onKeyDown={(event) => {
                              if (locked) return;
                              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                                event.preventDefault();
                                addScene(sceneIndex);
                              } else if (event.key === "Tab") {
                                event.preventDefault();
                                const current = cycleTypes.indexOf(
                                  item.type as (typeof cycleTypes)[number],
                                );
                                let nextType: (typeof cycleTypes)[number] | undefined;
                                for (let step = 1; step <= cycleTypes.length; step++) {
                                  const candidate =
                                    cycleTypes[
                                      (current +
                                        (event.shiftKey ? -step : step) +
                                        cycleTypes.length * 2) %
                                        cycleTypes.length
                                    ];
                                  if (
                                    candidate &&
                                    !dramaScriptElementCanType(
                                      scene.elements,
                                      elementIndex,
                                      candidate,
                                    )
                                  ) {
                                    nextType = candidate;
                                    break;
                                  }
                                }
                                if (!nextType) return;
                                const next = cloneEpisode(episode);
                                const target = next.scenes[sceneIndex]?.elements[elementIndex];
                                if (!target) return;
                                target.type = nextType;
                                target.character_id =
                                  nextType === "character"
                                    ? target.character_id || characters[0]?.id || ""
                                    : "";
                                const problem = reportProblem(validateDramaScenes(next.scenes));
                                if (problem) return;
                                onChange(next);
                              } else if (event.key === "Enter" && !event.shiftKey) {
                                event.preventDefault();
                                const nextType =
                                  item.type === "dialogue"
                                    ? "action"
                                    : item.type === "character"
                                      ? "dialogue"
                                      : item.type;
                                insertElement(sceneIndex, elementIndex + 1, nextType);
                              }
                            }}
                            placeholder={
                              {
                                action: "动作描述",
                                dialogue: "对白",
                                parenthetical: "表演提示",
                                transition: "转场",
                                subtitle: "字幕",
                                shot: "空镜描述",
                                note: "备注",
                              }[item.type] ?? ""
                            }
                            value={item.text}
                            onChange={(event) => {
                              const next = cloneEpisode(episode);
                              const target = next.scenes[sceneIndex]?.elements[elementIndex];
                              if (!target) return;
                              target.text = event.target.value;
                              onChange(next);
                            }}
                          />
                        )}
                        {!locked && (
                          <button
                            type="button"
                            className="drama-script-line-delete"
                            aria-label={`删除第 ${sceneIndex + 1} 场第 ${elementIndex + 1} 行`}
                            disabled={Boolean(
                              dramaScriptElementCanDelete(scene.elements, elementIndex),
                            )}
                            onClick={() => {
                              const reason = dramaScriptElementCanDelete(
                                scene.elements,
                                elementIndex,
                              );
                              if (reason) {
                                reportProblem({
                                  scene: sceneIndex,
                                  element: elementIndex,
                                  message: reason,
                                });
                                return;
                              }
                              const next = cloneEpisode(episode);
                              next.scenes[sceneIndex]?.elements.splice(elementIndex, 1);
                              const problem = reportProblem(validateDramaScenes(next.scenes));
                              if (problem) return;
                              onChange(next);
                            }}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {sceneRailTarget &&
          createPortal(
            <aside className="drama-script-scene-rail" aria-label="场次">
              <h3>场次</h3>
              <ol>
                {episode.scenes.map((scene, index) => {
                  const location = entityName(script, scene.location_id);
                  return (
                    <li
                      key={scene.id}
                      draggable={!locked}
                      data-active={scene.id === activeScene || undefined}
                      onDragStart={() => setDragScene(index)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => {
                        if (dragScene === undefined || dragScene === index) return;
                        const next = cloneEpisode(episode);
                        const [moved] = next.scenes.splice(dragScene, 1);
                        if (!moved) return;
                        next.scenes.splice(index, 0, moved);
                        onChange(next);
                        setDragScene(undefined);
                      }}
                    >
                      {!locked && <GripVertical className="drama-script-scene-grip" size={14} />}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveScene(scene.id);
                          document.querySelector(`[data-scene-id="${scene.id}"]`)?.scrollIntoView({
                            block: "start",
                            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                              ? "auto"
                              : "smooth",
                          });
                        }}
                      >
                        <span>
                          {episodeNo}-{index + 1}
                        </span>
                        <strong>{scene.title || location || "未选地点"}</strong>
                      </button>
                      <span className="drama-script-scene-cast" aria-hidden="true">
                        {[
                          ...new Set(
                            scene.elements
                              .filter((item) => item.type === "character")
                              .map((item) => item.character_id),
                          ),
                        ]
                          .filter(Boolean)
                          .slice(0, 3)
                          .map((id) => (
                            <i key={id} title={entityName(script, id)}>
                              {entityName(script, id).slice(0, 1) || "?"}
                            </i>
                          ))}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </aside>,
            sceneRailTarget,
          )}
      </div>

      {!locked && (
        <details className="drama-script-entities">
          <summary>人物与地点</summary>
          {script.entities.map((entity) => (
            <div className="drama-script-entity" key={entity.id}>
              <label>
                {entity.type === "character" ? "人物名称" : "地点名称"}
                <input
                  value={entity.name}
                  onChange={(event) =>
                    onEntityChange(
                      script.entities.map((item) =>
                        item.id === entity.id
                          ? { ...item, name: event.target.value, confirmed: true }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                别名
                <input
                  value={entity.aliases.join("、")}
                  onChange={(event) =>
                    onEntityChange(
                      script.entities.map((item) =>
                        item.id === entity.id
                          ? {
                              ...item,
                              aliases: event.target.value
                                .split(/[、,，]/u)
                                .map((value) => value.trim())
                                .filter(Boolean),
                              confirmed: true,
                            }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <small>{entity.confirmed ? "已确认" : "待确认"}</small>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

export function EpisodePaper({
  projectHandle,
  episode,
  sceneId,
  documentField,
  document,
  episodeOrder,
  registerFlush,
  saved,
  refresh,
  notify,
}: {
  projectHandle: string;
  episode?: DramaDocument["episodes"][number];
  sceneId?: string;
  documentField?: {
    field: "outline_md" | "characters_md";
    value: string;
    revision: number;
    label: string;
  };
  document?: DramaDocument;
  episodeOrder: number;
  registerFlush: React.RefObject<(() => Promise<void>) | null>;
  saved: (doc: DramaDocument) => void;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
}) {
  const locale = useLocale();
  const no = episode?.episode_no;
  const value = documentField?.value ?? episode?.script_md ?? "";
  const revision = documentField?.revision ?? episode?.revision ?? 1;
  const locked = episode?.locked ?? false;
  const displayDocument = useMemo(() => {
    if (!document || documentField) return document;
    const copy = structuredClone(document);
    ensureStructuredDramaScript(copy);
    return copy;
  }, [document, documentField]);
  const structuredScript = displayDocument?.structured_script;
  const initialStructured = no === undefined ? undefined : structuredScript?.episodes[String(no)];
  const [rawMode, setRawMode] = useState(false);
  const [structuredDraft, setStructuredDraft] = useState(initialStructured);
  const [entityDraft, setEntityDraft] = useState(structuredScript?.entities ?? []);
  const [entityError, setEntityError] = useState("");
  const [status, setStatus] = useState<AutosaveStatus>("saved");
  useDramaSaveStatus(status);
  const lastSaved = useRef(value),
    entityBase = useRef(structuredScript?.entities ?? []),
    callbacks = useRef({ saved, refresh, notify });
  callbacks.current = { saved, refresh, notify };
  const [saver] = useState(() => {
    const instance = new Autosaver({
      revision,
      onStatus: setStatus,
      isConflict: (error) => error === "AGENT_APPROVAL_STALE",
      save: async (payload, expected) => {
        const parsed = parseSaveValue(payload);
        const result = await window.desktop.projects.drama({
          projectHandle,
          ...(documentField
            ? {
                editField: {
                  field: documentField.field,
                  previous: lastSaved.current,
                  value: parsed.kind === "markdown" ? parsed.markdown : lastSaved.current,
                },
              }
            : {
                saveScript: {
                  episode_no: requirePresent(no, "no"),
                  revision: expected,
                  episodeOrder,
                  ...(parsed.kind === "structured"
                    ? {
                        structured: parsed.episode,
                        entity_values: parsed.entities,
                        entities: parsed.entities.flatMap((value) => {
                          const previous = entityBase.current.find((item) => item.id === value.id);
                          return previous && JSON.stringify(previous) !== JSON.stringify(value)
                            ? [{ id: value.id, previous, value }]
                            : [];
                        }),
                      }
                    : { script_md: parsed.markdown }),
                },
              }),
        });
        if (!result.ok || !result.value) {
          const code = result.ok
            ? t("dramaInternal.episodePaper.dramaMissing", locale)
            : result.error.code;
          if (code === "AGENT_APPROVAL_STALE") {
            callbacks.current.notify(
              t("dramaInternal.episodePaper.conflictNotice", locale).replace(
                "{label}",
                documentField?.label ??
                  t("dramaInternal.episodePaper.episodeLabel", locale).replace(
                    "{episode}",
                    String(no),
                  ),
              ),
            );
            void callbacks.current.refresh();
          }
          throw code;
        }
        const nextEpisode = result.value.episodes.find((item) => item.episode_no === no);
        if (parsed.kind === "markdown") lastSaved.current = parsed.markdown;
        else if (nextEpisode) lastSaved.current = nextEpisode.script_md;
        callbacks.current.saved(result.value);
        if (parsed.kind === "structured") entityBase.current = parsed.entities;
        return documentField
          ? result.value.revision
          : requirePresent(
              requirePresent(nextEpisode, "saved episode").revision,
              "saved episode revision",
            );
      },
    });
    instance.reset(documentField ? `markdown:${value}` : `markdown:${value}`, revision);
    return instance;
  });
  const editor = useEditor({
    extensions: markdownExtensions,
    content: value,
    contentType: "markdown",
    editable: !locked,
    autofocus: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": documentField?.label ?? t("dramaInternal.episodePaper.scriptLabel", locale),
        "aria-multiline": "true",
        class: "drama-paper-prose",
      },
    },
    onUpdate: ({ editor: current }) => saver.update(`markdown:${current.getMarkdown()}`),
  });
  useEffect(() => {
    editor?.setEditable(!locked, false);
  }, [editor, locked]);
  useEffect(() => {
    if (!editor || saver.getRevision() > revision) return;
    saver.advanceIfUnchanged(`markdown:${value}`, revision);
    if (saver.getStatus() !== "saved") return;
    if (value !== lastSaved.current)
      editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    lastSaved.current = value;
    saver.reset(`markdown:${value}`, revision);
  }, [editor, value, revision, saver, status]);
  useEffect(() => {
    if (initialStructured && status === "saved") setStructuredDraft(initialStructured);
    if (structuredScript && status === "saved") {
      setEntityDraft(structuredScript.entities);
      entityBase.current = structuredScript.entities;
    }
  }, [initialStructured, structuredScript, status]);
  useEffect(() => {
    registerFlush.current = async () => {
      await saver.flush();
      if (saver.getStatus() !== "saved")
        throw Error(t("dramaInternal.episodePaper.unsavedError", locale));
    };
    return () => {
      registerFlush.current = null;
    };
  }, [registerFlush, saver, locale]);
  useEffect(() => {
    const flush = () => {
        void saver.flush();
      },
      hide = () => {
        if (globalThis.document.hidden) flush();
      };
    window.addEventListener("beforeunload", flush);
    globalThis.document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("beforeunload", flush);
      globalThis.document.removeEventListener("visibilitychange", hide);
      void saver.flush().finally(() => saver.dispose());
    };
  }, [saver]);
  const updateStructured = (next: StructuredDramaEpisodeScript) => {
    setStructuredDraft(next);
    saver.update(`structured:${JSON.stringify({ episode: next, entities: entityDraft })}`);
  };
  const updateEntities = (next: StructuredDramaScriptEntity[]) => {
    const normalized = next.map((entity) => ({
      ...entity,
      aliases: [...new Set(entity.aliases.map((alias) => alias.trim()).filter(Boolean))],
    }));
    const error = findEntityCollision(normalized);
    setEntityError(error);
    if (error) return;
    setEntityDraft(normalized);
    if (structuredDraft)
      saver.update(
        `structured:${JSON.stringify({ episode: structuredDraft, entities: normalized })}`,
      );
  };
  return (
    <div className="drama-episode-paper">
      {rawMode && !documentField && episode && (
        <fieldset className="drama-script-modebar">
          <legend>剧本编辑模式</legend>
          <button
            type="button"
            onClick={async () => {
              try {
                await registerFlush.current?.();
                setRawMode(false);
              } catch {
                notify(t("dramaInternal.reading.handleSaveFirst", locale));
              }
            }}
          >
            返回结构编辑
          </button>
        </fieldset>
      )}
      {editor && !locked && (documentField || rawMode) && <TextFormatBar editor={editor} />}
      {documentField || rawMode ? (
        <EditorContent editor={editor} />
      ) : structuredDraft && structuredScript && no !== undefined ? (
        <>
          {entityError && (
            <p className="drama-script-entity-error" role="alert">
              {entityError}
            </p>
          )}
          <StructuredScriptEditor
            script={{ ...structuredScript, entities: entityDraft }}
            episode={structuredDraft}
            episodeNo={no}
            sceneId={sceneId}
            locked={locked}
            onChange={updateStructured}
            onEntityChange={updateEntities}
            onMarkdownMode={async () => {
              try {
                await registerFlush.current?.();
                setRawMode(true);
              } catch {
                notify(t("dramaInternal.reading.handleSaveFirst", locale));
              }
            }}
          />
        </>
      ) : (
        <div className="drama-script-empty">
          结构化剧本尚未就绪。切换到 Markdown 模式编辑并保存后会建立场次结构。
        </div>
      )}
      {!locked && (
        <small aria-live="polite">
          {
            {
              saved: t("dramaInternal.episodePaper.saved", locale),
              dirty: t("dramaInternal.episodePaper.dirty", locale),
              saving: t("dramaInternal.episodePaper.saving", locale),
              error: t("dramaInternal.episodePaper.saveFailed", locale),
              conflict: t("dramaInternal.episodePaper.conflict", locale),
            }[status]
          }
          {status === "error" && (
            <button type="button" onClick={() => void saver.flush()}>
              {t("dramaInternal.episodePaper.retrySave", locale)}
            </button>
          )}
          {status === "conflict" && (
            <button
              type="button"
              onClick={async () => {
                const result = await window.desktop.projects.drama({ projectHandle });
                if (!result.ok || !result.value) return;
                const latest = result.value.episodes.find((item) => item.episode_no === no);
                const markdown = documentField
                  ? result.value[documentField.field]
                  : latest?.script_md;
                if (markdown === undefined) return;
                editor?.commands.setContent(markdown, {
                  contentType: "markdown",
                  emitUpdate: false,
                });
                lastSaved.current = markdown;
                if (!documentField && no !== undefined) {
                  const fresh = structuredDraftStateFromDocument(result.value, no);
                  setStructuredDraft(fresh.episode);
                  setEntityDraft(fresh.entities);
                  entityBase.current = fresh.entities;
                  setEntityError("");
                }
                saver.reset(
                  `markdown:${markdown}`,
                  documentField
                    ? result.value.revision
                    : (requirePresent(latest, "latest").revision ?? 1),
                );
                saved(result.value);
              }}
            >
              {t("dramaInternal.episodePaper.discardAndLoad", locale)}
            </button>
          )}
        </small>
      )}
    </div>
  );
}
