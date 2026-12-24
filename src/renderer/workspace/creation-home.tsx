import type { RecentProject } from "@link-studio/core";
import {
  ArrowRight,
  Clapperboard,
  FileUp,
  Film,
  FolderOpen,
  PanelsTopLeft,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import brandIcon from "../../../resources/brand/icon.svg";
import { ChoiceButton } from "../choice-button";
import { t, useLocale } from "../i18n";
import { BackdropDialog } from "./backdrop-dialog";
import { GlobalAssets } from "./global-assets";
import { homeAssetRoute, navigateHomeAssets } from "./home-asset-route";

export type CreationMode = "canvas" | "drama";

export function CreationHome({
  recent,
  busy,
  error,
  create,
  importCanvas,
  open,
  resume,
  remove,
  settings,
}: {
  recent: RecentProject[];
  busy: boolean;
  error: string;
  importCanvas: (file: File) => Promise<void>;
  create: (mode: CreationMode, name: string) => Promise<void>;
  open: () => Promise<void>;
  resume: (id: string, asDrama?: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  settings: () => void;
}) {
  const locale = useLocale();
  const [section, setSection] = useState<"recent" | "assets" | CreationMode>(() =>
    homeAssetRoute() ? "assets" : "recent",
  );
  useEffect(() => {
    const sync = () =>
      setSection((current) =>
        homeAssetRoute() ? "assets" : current === "assets" ? "recent" : current,
      );
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [overviewMode, setOverviewMode] = useState<CreationMode>("canvas");
  const overview = section === "recent";
  const mode = overview || section === "assets" ? overviewMode : section;
  const category = mode === "canvas" ? t("home.canvas", locale) : t("home.drama", locale);
  const visibleProjects = overview
    ? recent
    : recent.filter((project) => (project.projectKind ?? "canvas") === section);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [recentErrorId, setRecentErrorId] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (creating) dialog.current?.showModal();
  }, [creating]);
  const exchangeFile = useRef<HTMLInputElement>(null);
  const ModeIcon = mode === "canvas" ? PanelsTopLeft : Clapperboard;
  const start = (
    <section className="home-create" aria-label={t("home.start", locale)}>
      <div className="home-heading">
        <h2>{t("home.start", locale)}</h2>
        {overview && (
          <div className="desk-segments" role="radiogroup" aria-label={t("home.mode", locale)}>
            {(
              [
                ["canvas", t("home.canvas", locale)],
                ["drama", t("home.drama", locale)],
              ] as const
            ).map(([value, label]) => (
              <ChoiceButton
                key={value}
                aria-checked={mode === value}
                tabIndex={mode === value ? 0 : -1}
                onClick={() => setOverviewMode(value)}
              >
                {label}
              </ChoiceButton>
            ))}
          </div>
        )}
      </div>
      <button
        className="home-new"
        type="button"
        onClick={() => {
          setName("");
          setCreating(true);
        }}
      >
        <span className="home-new-icon">
          <ModeIcon size={25} />
        </span>
        <span>
          <strong>{t(mode === "canvas" ? "home.newCanvas" : "home.newDrama", locale)}</strong>
          <small>{t(mode === "canvas" ? "home.canvasSummary" : "home.dramaSummary", locale)}</small>
        </span>
        <Plus size={20} />
      </button>
      {mode === "canvas" && (
        <>
          <button
            className="home-import"
            type="button"
            disabled={busy}
            onClick={() => exchangeFile.current?.click()}
          >
            <FileUp size={17} aria-hidden="true" />
            <span>{t("home.importCanvas", locale)}</span>
          </button>
          <input
            ref={exchangeFile}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={({ currentTarget }) => {
              const file = currentTarget.files?.[0];
              currentTarget.value = "";
              if (file) void importCanvas(file);
            }}
          />
        </>
      )}
    </section>
  );
  const recentList = (
    <section className="home-recent" aria-label={t("home.recent", locale)}>
      <h2>
        {overview && visibleProjects.length
          ? t("home.continueWork", locale)
          : t("home.recent", locale)}
      </h2>
      {visibleProjects.length === 0 && (
        <p className="home-muted">
          {overview
            ? t("home.emptyOverview", locale)
            : t("home.emptyKind", locale).replace("{category}", category)}
        </p>
      )}
      {visibleProjects.map((project) => (
        <div className="home-record" key={project.recentEntryId}>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setRecentErrorId(project.recentEntryId);
              void resume(project.recentEntryId);
            }}
          >
            {project.projectKind === "drama" ? (
              <Clapperboard size={19} />
            ) : (
              <FolderOpen size={19} />
            )}
            <span>
              <strong>{project.displayName}</strong>
              {project.activity && (
                <small className="home-project-activity">
                  {project.activity.label}
                  {project.activity.progress !== undefined && (
                    <>
                      {" "}
                      · {project.activity.progress}%{" "}
                      <progress
                        aria-label={`${project.displayName}任务进度`}
                        max={100}
                        value={project.activity.progress}
                      />
                    </>
                  )}
                  {project.activity.count > 1 && ` · ${project.activity.count} 项任务`}
                </small>
              )}
              <small title={project.displayPath}>{project.displayPath}</small>
            </span>
            <ArrowRight size={16} />
          </button>
          <div className="home-record-actions">
            {(!project.projectKind || (project.projectKind === "canvas" && project.hasDrama)) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRecentErrorId(project.recentEntryId);
                  void resume(project.recentEntryId, true);
                }}
              >
                {t("home.openAsDrama", locale)}
              </button>
            )}
            <button
              type="button"
              title={t(project.activity ? "home.removeBlocked" : "home.removeRecent", locale)}
              aria-label={t("home.removeLabel", locale).replace("{project}", project.displayName)}
              disabled={busy || !!project.activity}
              onClick={() => void remove(project.recentEntryId)}
            >
              <Trash2 size={15} />
            </button>
          </div>
          {error && recentErrorId === project.recentEntryId && <p role="alert">{error}</p>}
        </div>
      ))}
    </section>
  );
  return (
    <main className="creation-home">
      <aside className="home-rail">
        <div className="home-brand">
          <img src={brandIcon} width="32" height="32" alt="" />
          <strong>灵可</strong>
        </div>
        <nav className="home-nav" aria-label={t("home.nav", locale)}>
          {(
            [
              ["recent", t("home.continue", locale), Film],
              ["assets", t("home.assets", locale), FolderOpen],
              ["canvas", t("home.canvas", locale), PanelsTopLeft],
              ["drama", t("home.drama", locale), Clapperboard],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-current={section === value ? "page" : undefined}
              onClick={() => {
                if (value === "assets") {
                  if (!homeAssetRoute()) navigateHomeAssets("history");
                } else if (homeAssetRoute())
                  history.pushState(history.state, "", location.href.split("#")[0]);
                setSection(value);
              }}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => {
            setRecentErrorId("");
            void open();
          }}
          disabled={busy}
        >
          <FolderOpen size={17} />
          {t("home.openProject", locale)}
        </button>
        <button className="home-settings" type="button" onClick={settings}>
          <Settings2 size={17} />
          {t("home.appSettings", locale)}
        </button>
      </aside>
      <div className="home-sheet">
        <header>Link Studio</header>
        {section === "assets" ? (
          <GlobalAssets settings={settings} resume={resume} />
        ) : (
          <div className="home-content">
            <h1>
              {overview
                ? t("home.workspace", locale)
                : t("home.projectTitle", locale).replace("{category}", category)}
            </h1>
            {overview && recent.length ? (
              <>
                {recentList}
                {start}
              </>
            ) : (
              <>
                {start}
                {recentList}
              </>
            )}
            {error &&
              !creating &&
              !visibleProjects.some((item) => item.recentEntryId === recentErrorId) && (
                <p role="alert">{error}</p>
              )}
          </div>
        )}
      </div>
      {creating && (
        <BackdropDialog
          ref={dialog}
          className="home-create-dialog"
          aria-labelledby="create-title"
          onClose={() => setCreating(false)}
          dismiss={() => {
            if (!busy) dialog.current?.close();
          }}
          onCancel={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create(mode, name);
            }}
          >
            <h2 id="create-title">
              {t(mode === "canvas" ? "home.newCanvas" : "home.newDrama", locale)}
            </h2>
            <label htmlFor="project-name">{t("home.newName", locale)}</label>
            <input
              id="project-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              placeholder={t("home.unnamed", locale)}
            />
            {error && <p role="alert">{error}</p>}
            <footer>
              <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
                {t("home.cancel", locale)}
              </button>
              <button className="desk-primary" type="submit" disabled={busy}>
                {t("home.chooseLocation", locale)}
              </button>
            </footer>
          </form>
        </BackdropDialog>
      )}
    </main>
  );
}
