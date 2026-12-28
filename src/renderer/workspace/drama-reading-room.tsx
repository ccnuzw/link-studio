import {
  type AppLocale,
  type DramaDocument,
  dramaAssetMeta,
  dramaScriptEntityCollision,
  dramaStyles,
  mergeDramaScriptEntity,
  requirePresent,
  type StructuredDramaScriptEntity,
} from "@link-studio/core";
import {
  ArrowLeft,
  Check,
  CirclePause,
  CloudAlert,
  FileText,
  LayoutGrid,
  LoaderCircle,
  MapPin,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserRound,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { t, useLocale } from "../i18n";
import { AssistantLauncher } from "./assistant-workspace";
import { CanvasAccountPill } from "./canvas-account-pill";
import { CanvasTextMarkdown } from "./canvas-text-markdown";
import type { AutosaveStatus } from "./drama-autosave";
import { DramaCommandMenu } from "./drama-command-menu";
import { EpisodePaper } from "./drama-episode-paper";
import type { FieldAccess } from "./drama-field-editor";
import {
  biographyPassages,
  cardDisplay,
  parseCharacters,
  placeholderAlias,
} from "./drama-parse-characters";
import { DramaProjectTitle } from "./drama-project-title";
import { localizedPlanningPauseReason } from "./drama-studio-status";
import { DramaTaskPill, PlanningBar } from "./drama-task-pill";
import type { Stage } from "./drama-workspace-nav";

type Planning = NonNullable<DramaDocument["planning"]>;
export type PlanningAction = "resume" | "pause" | "retry-builtin";

function entityLabel(type: StructuredDramaScriptEntity["type"]) {
  return type === "character" ? "人物" : "地点";
}

function entityUsage(doc: DramaDocument, entity: StructuredDramaScriptEntity) {
  const episodes: number[] = [];
  let lines = 0;
  for (const [episodeNo, episode] of Object.entries(doc.structured_script?.episodes ?? {})) {
    let appeared = false;
    for (const scene of episode.scenes) {
      if (entity.type === "location" && scene.location_id === entity.id) appeared = true;
      if (entity.type === "character") {
        if (scene.extra_character_ids.includes(entity.id)) appeared = true;
        let currentSpeaker = "";
        for (const element of scene.elements) {
          if (element.type === "character") currentSpeaker = element.character_id;
          if (currentSpeaker === entity.id && element.type === "dialogue") {
            appeared = true;
            lines++;
          }
        }
      }
    }
    if (appeared) episodes.push(Number(episodeNo));
  }
  if (!episodes.length) return entity.type === "character" ? "暂未出场" : "暂未出现";
  return `第 ${episodes.join("、")} 集${entity.type === "character" ? ` · ${lines} 句台词` : ""}`;
}

function EntityWall({
  type,
  doc,
  access,
}: {
  type: StructuredDramaScriptEntity["type"];
  doc: DramaDocument;
  access: FieldAccess;
}) {
  const [art, setArt] = useState<Record<string, string>>({});
  const [entities, setEntities] = useState(() =>
    (doc.structured_script?.entities ?? []).some((entity) => entity.type === type)
      ? (doc.structured_script?.entities ?? []).filter((entity) => entity.type === type)
      : type === "character"
        ? parseCharacters(doc.characters_md).map((card, index) => ({
            id: `ls_imported_character_${index + 1}`,
            type,
            name: card.name,
            aliases: card.alias && !placeholderAlias(card.alias) ? [card.alias] : [],
            note: [
              ...card.fields.map((field) => `${field.label}：${field.value}`),
              ...card.notes,
            ].join("\n"),
            canvas_node_id: "",
            confirmed: false,
          }))
        : [],
  );
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const label = entityLabel(type);
  const allEntities = useMemo(() => doc.structured_script?.entities ?? [], [doc.structured_script]);
  useEffect(() => {
    setEntities(
      allEntities.some((entity) => entity.type === type)
        ? allEntities.filter((entity) => entity.type === type)
        : type === "character"
          ? parseCharacters(doc.characters_md).map((card, index) => ({
              id: `ls_imported_character_${index + 1}`,
              type,
              name: card.name,
              aliases: card.alias && !placeholderAlias(card.alias) ? [card.alias] : [],
              note: [
                ...card.fields.map((field) => `${field.label}：${field.value}`),
                ...card.notes,
              ].join("\n"),
              canvas_node_id: "",
              confirmed: false,
            }))
          : [],
    );
  }, [allEntities, doc.characters_md, type]);
  useEffect(() => {
    let active = true;
    async function loadArt() {
      const [graph, assets] = await Promise.all([
        window.desktop.projects.getCanvas({ projectHandle: access.projectHandle }),
        window.desktop.projects.listAssets({ projectHandle: access.projectHandle }),
      ]);
      if (!graph.ok || !assets.ok) return;
      const ready = new Set(
        assets.value.assets
          .filter((asset) => asset.availability === "ready" && asset.mediaType === "image")
          .map((asset) => asset.assetId),
      );
      const matches = new Map<string, string>();
      for (const node of graph.value.canvas.nodes) {
        if (node.type !== "creative" || !node.data.assetId || !ready.has(node.data.assetId))
          continue;
        const meta = dramaAssetMeta(node.data);
        if (!meta) continue;
        const expected = type === "character" ? "character" : "scene";
        if (meta.type !== expected) continue;
        const entity = allEntities.find(
          (item) =>
            item.type === type &&
            (item.canvas_node_id === node.id ||
              [item.name, ...item.aliases].some((name) =>
                [meta.name, ...meta.aliases].some(
                  (candidate) =>
                    candidate.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
                ),
              )),
        );
        if (entity && !matches.has(entity.id)) matches.set(entity.id, node.data.assetId);
      }
      const previews = await Promise.all(
        [...matches].map(async ([id, assetId]) => {
          const result = await window.desktop.projects.getAssetPreview({
            projectHandle: access.projectHandle,
            assetId,
          });
          return result.ok ? ([id, result.value.url] as const) : null;
        }),
      );
      if (active) setArt(Object.fromEntries(previews.filter((entry) => entry !== null)));
    }
    void loadArt().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [access.projectHandle, allEntities, doc.revision, type]);
  const pendingSave = useRef<StructuredDramaScriptEntity[] | null>(null);
  const save = async (next: StructuredDramaScriptEntity[], base: DramaDocument = doc) => {
    if (saving.current) {
      pendingSave.current = next;
      return;
    }
    const baseEntities = base.structured_script?.entities ?? allEntities;
    const all = baseEntities.filter((entity) => entity.type !== type).concat(next);
    const collision = all
      .map((entity) =>
        dramaScriptEntityCollision(all, entity.type, entity.id, entity.name, entity.aliases),
      )
      .find(Boolean);
    if (collision) {
      setError(`「${collision.name}」的名称或别名冲突`);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    let settled = base;
    try {
      const result = await window.desktop.projects.drama({
        projectHandle: access.projectHandle,
        saveEntities: { revision: base.revision, entities: all },
      });
      if (!result.ok || !result.value) throw Error(result.ok ? "保存失败" : result.error.message);
      settled = result.value;
      access.saved(result.value);
      setEntities(
        (result.value.structured_script?.entities ?? []).filter((entity) => entity.type === type),
      );
    } catch (cause) {
      const latest = await window.desktop.projects.drama({ projectHandle: access.projectHandle });
      if (latest.ok && latest.value) {
        settled = latest.value;
        access.saved(latest.value);
        setEntities(
          (latest.value.structured_script?.entities ?? []).filter((entity) => entity.type === type),
        );
      }
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      saving.current = false;
      setBusy(false);
      const pending = pendingSave.current;
      pendingSave.current = null;
      if (pending) void save(pending, settled);
    }
  };
  const add = () => {
    const entity: StructuredDramaScriptEntity = {
      id: `ls_entity_${crypto.randomUUID()}`,
      type,
      name: `未命名${label}`,
      aliases: [],
      note: "",
      canvas_node_id: "",
      confirmed: true,
    };
    setEntities((current) => [...current, entity]);
    void save([...entities, entity]);
  };
  const patch = (id: string, value: Partial<StructuredDramaScriptEntity>) => {
    try {
      const next = entities.map((entity) =>
        entity.id === id ? mergeDramaScriptEntity(entities, entity, value) : entity,
      );
      setEntities(next);
      void save(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "实体信息无效");
    }
  };
  const remove = (id: string) => {
    const referenced = Object.values(doc.structured_script?.episodes ?? {}).some((episode) =>
      episode.scenes.some(
        (scene) =>
          (type === "location" && scene.location_id === id) ||
          (type === "character" &&
            (scene.extra_character_ids.includes(id) ||
              scene.elements.some((element) => element.character_id === id))),
      ),
    );
    if (referenced) {
      setError(`${label}仍被剧本场次引用，需先从场次中移除后再删除`);
      return;
    }
    const next = entities.filter((entity) => entity.id !== id);
    setEntities(next);
    void save(next);
  };
  const shown = entities.filter(
    (entity) =>
      !query.trim() ||
      entity.name.includes(query.trim()) ||
      entity.aliases.some((alias) => alias.includes(query.trim())),
  );
  return (
    <section className="drama-entity-wall" aria-label={label}>
      <header className="drama-entity-wall-head">
        <div>
          <h2>{type === "character" ? "人物传记" : label}</h2>
          <p>
            {type === "character"
              ? "管理人物名称、别名和人物小传"
              : "管理剧本中的地点、别名和场景描述"}
          </p>
        </div>
        <label className="drama-entity-search">
          <Search size={15} aria-hidden="true" />
          <input
            aria-label={`搜索${label}或别名`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`搜索${label}或别名`}
          />
        </label>
        <button type="button" disabled={busy} onClick={add}>
          <Plus size={15} />
          新增{label}
        </button>
      </header>
      {error && (
        <p className="drama-entity-error" role="alert">
          {error}
        </p>
      )}
      <div className="drama-entity-grid">
        {shown.map((entity) => (
          <article className="drama-entity-card" key={entity.id}>
            {art[entity.id] && (
              <img className="drama-entity-art" src={art[entity.id]} alt={entity.name} />
            )}
            <div className="drama-entity-card-top">
              <span className="drama-entity-icon">
                {type === "character" ? <UserRound size={19} /> : <MapPin size={19} />}
              </span>
              <input
                aria-label={`${label}名称`}
                maxLength={64}
                value={entity.name}
                disabled={busy}
                onChange={(event) =>
                  setEntities((current) =>
                    current.map((item) =>
                      item.id === entity.id ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
                onBlur={(event) => patch(entity.id, { name: event.target.value.trim() })}
              />
              <button
                type="button"
                aria-label={`删除${label}`}
                disabled={busy}
                onClick={() => remove(entity.id)}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className="drama-entity-aliases">
              {entity.aliases.map((alias) => (
                <span className="drama-entity-alias" key={alias}>
                  {alias}
                  <button
                    type="button"
                    aria-label={`移除别名${alias}`}
                    disabled={busy}
                    onClick={() =>
                      patch(entity.id, { aliases: entity.aliases.filter((item) => item !== alias) })
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                aria-label={`新增${label}别名`}
                maxLength={64}
                placeholder="＋ 别名"
                disabled={busy}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  const input = event.currentTarget;
                  const alias = input.value.trim();
                  if (alias && entity.aliases.length >= 20) {
                    setError(`${label}最多维护 20 个别名`);
                    input.value = "";
                    return;
                  }
                  if (alias && !entity.aliases.includes(alias))
                    patch(entity.id, { aliases: [...entity.aliases, alias] });
                  input.value = "";
                }}
              />
            </div>
            <textarea
              aria-label={type === "character" ? "人物小传" : "地点描述"}
              maxLength={500}
              placeholder={type === "character" ? "年龄、身份、性格、关系" : "空间布局、光线和氛围"}
              rows={3}
              value={entity.note}
              disabled={busy}
              onChange={(event) =>
                setEntities((current) =>
                  current.map((item) =>
                    item.id === entity.id ? { ...item, note: event.target.value } : item,
                  ),
                )
              }
              onBlur={(event) => patch(entity.id, { note: event.target.value })}
            />
            <footer className="drama-entity-card-footer">
              {!entity.confirmed ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => patch(entity.id, { confirmed: true })}
                >
                  确认{label}
                </button>
              ) : (
                <span>已确认</span>
              )}
              <span>{entityUsage(doc, entity)}</span>
            </footer>
          </article>
        ))}
        {!shown.length && (
          <p className="drama-entity-empty">
            {entities.length ? `没有匹配的${label}` : `还没有${label}，可以直接新增。`}
          </p>
        )}
      </div>
    </section>
  );
}

function statusText(plan: Planning, locale: AppLocale) {
  if (plan.phase === "done") return t("dramaInternal.reading.planDone", locale);
  const step = plan.summary
    ? t("dramaInternal.reading.episodePlanning", locale)
    : t("dramaInternal.reading.readWhole", locale);
  return plan.phase === "paused"
    ? t("dramaInternal.reading.planPaused", locale).replace("{step}", step)
    : t("dramaInternal.reading.planRunning", locale).replace("{step}", step);
}

function subscribeTheme(change: () => void) {
  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  scheme.addEventListener("change", change);
  return () => scheme.removeEventListener("change", change);
}

export function DramaWorkspaceHeader({
  doc,
  model,
  returnLabel,
  back,
  settings,
  progress,
  go,
  children,
  controls,
}: {
  doc: DramaDocument;
  model?: string;
  returnLabel: string;
  back: () => void;
  settings: () => void;
  progress: () => void;
  go: (stage: Stage, episode?: number) => void;
  children: ReactNode;
  controls?: {
    access: FieldAccess;
    projectId: string;
    saveStatus: AutosaveStatus;
    breakdown: () => void;
    rewriteScripts?: () => void;
    toggleTheme?: () => void;
    assistant?: { open: boolean; toggle: () => void };
    makeIndependentCanvas?: () => void;
    tasks: import("./drama-task-pill").TaskControls;
  };
}) {
  const locale = useLocale();
  const dark = useSyncExternalStore(
    subscribeTheme,
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const themeLabel = dark
    ? t("dramaInternal.reading.lightTheme", locale)
    : t("dramaInternal.reading.darkTheme", locale);
  const style =
    dramaStyles.styles.find((item) => item.key === doc.style_key)?.name ?? doc.style_custom;
  const details = [style, doc.ratio, model].filter(Boolean).join(" · ");
  const saveStatus = controls?.saveStatus ?? "saved";
  const saveProblem = saveStatus === "conflict" || saveStatus === "error";
  const saveLabel = t(
    {
      conflict: "dramaInternal.studio.saveConflict",
      error: "dramaInternal.studio.saveFailed",
      saving: "dramaInternal.studio.saving",
      dirty: "dramaInternal.studio.unsaved",
      saved: "dramaInternal.studio.saved",
    }[saveStatus] as Parameters<typeof t>[0],
    locale,
  );
  return (
    <header className="drama-workbar">
      <div className="drama-project-name">
        <button type="button" onClick={back} title={returnLabel} aria-label={returnLabel}>
          <ArrowLeft size={16} />
        </button>
        <h1 title={doc.title}>
          {controls ? <DramaProjectTitle title={doc.title} access={controls.access} /> : doc.title}
        </h1>
        {controls && saveStatus !== "saved" && (
          <span
            className="dp-save-indicator"
            role="status"
            aria-label={saveLabel}
            title={saveLabel}
            data-problem={saveProblem}
          >
            {saveProblem ? (
              <CloudAlert size={14} />
            ) : (
              <LoaderCircle className="drama-reading-spinner" size={14} />
            )}
            <span>{saveLabel}</span>
          </span>
        )}
        <DramaTaskPill
          key={controls?.projectId}
          doc={doc}
          go={go}
          openPlanning={progress}
          controls={controls?.tasks}
          projectId={controls?.projectId}
        />
      </div>
      {children}
      <div className="drama-work-tools">
        {controls?.assistant && (
          <AssistantLauncher
            className="drama-assistant-launcher"
            title={
              controls.assistant.open
                ? t("dramaInternal.reading.closeAssistant", locale)
                : t("dramaInternal.reading.openAssistant", locale)
            }
            aria-expanded={controls.assistant.open}
            onClick={controls.assistant.toggle}
          >
            {t("dramaInternal.reading.assistant", locale)}
          </AssistantLauncher>
        )}
        <button
          type="button"
          onClick={settings}
          aria-label={t("dramaInternal.reading.projectSettings", locale)}
          title={`${t("dramaInternal.reading.projectSettings", locale)}${details ? ` · ${details}` : ""}`}
        >
          <SlidersHorizontal size={15} />
          <span className="drama-settings-summary">
            {details || t("dramaInternal.reading.projectSettings", locale)}
          </span>
        </button>
        {controls && (
          <DramaCommandMenu
            doc={doc}
            go={go}
            settings={settings}
            breakdown={controls.breakdown}
            rewriteScripts={controls.rewriteScripts}
            toggleTheme={controls.toggleTheme}
            assistant={controls.assistant}
            makeIndependentCanvas={controls.makeIndependentCanvas}
          />
        )}
        {controls?.toggleTheme && (
          <button
            type="button"
            className="drama-theme-button"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={controls.toggleTheme}
          >
            {dark ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        )}
        {controls && <CanvasAccountPill creditsOnly />}
      </div>
    </header>
  );
}

export function DramaReadingRoom({
  access,
  registerFlush,
  refresh,
  notify,
  doc,
  page,
  busy,
  act,
  settings,
}: {
  access: FieldAccess;
  registerFlush: React.RefObject<(() => Promise<void>) | null>;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  doc: DramaDocument;
  page: "outline" | "characters" | "locations";
  busy: boolean;
  act: (action: PlanningAction) => void;
  settings: () => void;
}) {
  const locale = useLocale();
  const plan = doc.planning;
  const text = page === "outline" ? doc.outline_md : doc.characters_md;
  const title =
    page === "outline"
      ? t("dramaInternal.reading.outline", locale)
      : page === "characters"
        ? t("dramaInternal.reading.biographies", locale)
        : "地点";
  const active = plan?.summary ? 1 : 0;
  const paused = plan?.phase === "paused";
  const pending = plan?.pending;
  const remaining =
    pending?.expected_seconds &&
    Math.ceil(pending.expected_seconds - (Date.now() - Date.parse(pending.created_at)) / 1000);
  const cards = useMemo(() => (page === "characters" ? parseCharacters(text) : []), [page, text]);
  const [raw, setRaw] = useState(false);
  const groups = useMemo(() => {
    const ordered = new Map<string, typeof cards>();
    for (const card of cards) {
      if (!ordered.has(card.group)) ordered.set(card.group, []);
      requirePresent(ordered.get(card.group), "ordered.get(card.group)").push(card);
    }
    return [...ordered];
  }, [cards]);
  return (
    <section className="drama-reading-room" aria-label={title}>
      {page === "locations" ? (
        <EntityWall key="location" type="location" doc={doc} access={access} />
      ) : page === "characters" ? (
        <EntityWall key="character" type="character" doc={doc} access={access} />
      ) : (
        <>
          <header className="dp-paper-head">
            <h2>{title}</h2>
            <div className="dp-tools">
              {!!cards.length && (
                <fieldset
                  data-ui-group
                  className="dp-view-switch"
                  aria-label={t("dramaInternal.reading.characterView", locale)}
                >
                  {[false, true].map((next) => (
                    <button
                      key={String(next)}
                      type="button"
                      aria-pressed={raw === next}
                      title={
                        next
                          ? t("dramaInternal.reading.editRaw", locale)
                          : t("dramaInternal.reading.viewCards", locale)
                      }
                      aria-label={
                        next
                          ? t("dramaInternal.reading.editRaw", locale)
                          : t("dramaInternal.reading.viewCards", locale)
                      }
                      onClick={async () => {
                        if (next === raw) return;
                        try {
                          await registerFlush.current?.();
                          setRaw(next);
                        } catch {
                          notify(t("dramaInternal.reading.handleSaveFirst", locale));
                        }
                      }}
                    >
                      {next ? <FileText size={16} /> : <LayoutGrid size={16} />}
                    </button>
                  ))}
                </fieldset>
              )}
            </div>
          </header>
          {plan && plan.phase !== "done" && (
            <section
              className="drama-reading-progress"
              aria-label={t("dramaInternal.reading.novelPlanning", locale)}
            >
              <h3 role="status">{statusText(plan, locale)}</h3>
              {plan.phase === "running" && <PlanningBar plan={plan} />}
              <ol>
                {[
                  t("dramaInternal.reading.readWhole", locale),
                  t("dramaInternal.reading.episodePlanning", locale),
                ].map((label, index) => (
                  <li key={label} aria-current={active === index ? "step" : undefined}>
                    <span className="drama-step-icon">
                      {index < active ? (
                        <Check size={14} />
                      ) : (
                        index === active &&
                        (paused ? (
                          <CirclePause size={15} />
                        ) : (
                          <LoaderCircle className="drama-reading-spinner" size={15} />
                        ))
                      )}
                    </span>
                    <div>
                      <strong>{label}</strong>
                      {index === active && !paused && remaining !== undefined && (
                        <small>
                          {" "}
                          ·{" "}
                          {remaining > 0
                            ? t("dramaInternal.reading.remainingMinutes", locale).replace(
                                "{minutes}",
                                String(Math.ceil(remaining / 60)),
                              )
                            : t("dramaInternal.reading.overHistoricalTime", locale)}
                        </small>
                      )}
                      <p>
                        {index === 0
                          ? t("dramaInternal.reading.readWholeHint", locale)
                          : t("dramaInternal.reading.episodePlanningHint", locale)
                              .replace("{cursor}", String(plan.cursor))
                              .replace("{end}", String(plan.end))}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              {paused && (
                <p className="drama-pause-reason" role="status">
                  {localizedPlanningPauseReason(plan.pause_reason, locale)}
                </p>
              )}
              <div className="drama-reading-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act(paused ? "resume" : "pause")}
                >
                  {paused
                    ? t("dramaInternal.reading.resumePlanning", locale)
                    : t("dramaInternal.reading.pausePlanning", locale)}
                </button>
                {paused && plan.pause_code === "context" && (
                  <button type="button" onClick={settings}>
                    {t("dramaInternal.reading.changeModel", locale)}
                  </button>
                )}
                {paused && plan.pause_code === "custom_prompt" && (
                  <button type="button" disabled={busy} onClick={() => act("retry-builtin")}>
                    {t("dramaInternal.reading.retryBuiltin", locale)}
                  </button>
                )}
              </div>
              {!text && !paused && (
                <div className="drama-reading-skeleton" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </section>
          )}
          {cards.length && !raw ? (
            <div className="dp-characters">
              {groups.map(([group, members]) => (
                <section key={group}>
                  {group && <h3 className="dp-cast-group">{group}</h3>}
                  <div className="dp-cast-grid">
                    {members.map((card, index) => {
                      const display = cardDisplay(card);
                      const occurrence = members
                        .slice(0, index)
                        .filter((item) => item.name === card.name).length;
                      return (
                        <article key={`${card.name}:${occurrence}`}>
                          <header>
                            <span className="dp-cast-icon">
                              <UserRound size={20} />
                            </span>
                            <div>
                              <h4>{display.name}</h4>
                              {display.subtitle && <small>{display.subtitle}</small>}
                            </div>
                          </header>
                          {!!display.fields.length && (
                            <dl>
                              {display.fields.map((field, position, fields) => (
                                <div
                                  key={`${field.label}:${fields.slice(0, position).filter((item) => item.label === field.label).length}`}
                                >
                                  <dt>{field.label}</dt>
                                  <dd>{field.value}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                          {card.notes
                            .flatMap(biographyPassages)
                            .map((passage, position, passages) => (
                              <p
                                key={`${passage.text}:${passages.slice(0, position).filter((item) => item.text === passage.text).length}`}
                              >
                                {passage.periods.length > 0 && (
                                  <span className="dp-periods">{passage.periods.join(" · ")}</span>
                                )}
                                {passage.text}
                              </p>
                            ))}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : !plan || plan.phase === "done" ? (
            <EpisodePaper
              {...access}
              registerFlush={registerFlush}
              refresh={refresh}
              notify={notify}
              episodeOrder={doc.episode_order ?? 0}
              documentField={{
                field: page === "outline" ? "outline_md" : "characters_md",
                value: text,
                revision: doc.revision,
                label: title,
              }}
            />
          ) : text ? (
            <div className="drama-reading-paper">
              <CanvasTextMarkdown text={text} />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
