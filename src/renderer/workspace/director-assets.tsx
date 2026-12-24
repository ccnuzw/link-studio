import type { AppLocale, DirectorScene } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { Aperture, Box, PanelLeftClose, Search, UserRound, Video } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { t, useLocale } from "../i18n";
import { assetThumbs, characterThumbKey, propThumbKey } from "./director-asset-thumbs";
import { PROP_PRESETS, type PropCategory } from "./director-prop-presets";
import "./director-assets-panel.css";
export type AssetTab = "character" | "prop" | "camera";
type DirectorAddKind = AssetTab;
type PropShape = DirectorScene["props"][number]["shape"];
type FigureModel = NonNullable<DirectorScene["characters"][number]["model"]>;
type AddOptions = { model?: FigureModel; shape?: PropShape };
const FIGURE_MODELS: FigureModel[] = ["male", "female"];
const PROP_CATEGORIES: PropCategory[] = ["geometry", "object"];
const shapesOf = (category: PropCategory) =>
  (Object.keys(PROP_PRESETS) as PropShape[]).filter(
    (shape) => PROP_PRESETS[shape].category === category,
  );
const PROP_LABEL_KEYS: Record<PropShape, Parameters<typeof t>[0]> = {
  box: "directorAssets.prop.box",
  cylinder: "directorAssets.prop.cylinder",
  sphere: "directorAssets.prop.sphere",
  plane: "directorAssets.prop.plane",
  table: "directorAssets.prop.table",
  chair: "directorAssets.prop.chair",
  sofa: "directorAssets.prop.sofa",
  bed: "directorAssets.prop.bed",
  cabinet: "directorAssets.prop.cabinet",
  door: "directorAssets.prop.door",
  wall: "directorAssets.prop.wall",
  stairs: "directorAssets.prop.stairs",
  car: "directorAssets.prop.car",
  tree: "directorAssets.prop.tree",
};
const cn = (...styles: (string | false)[]) => styles.filter(Boolean).join(" ");
type Card = {
  id: string;
  name: string;

  category: string;

  tag: string;
  kind: DirectorAddKind;
  options?: AddOptions;

  hint?: string;

  run?: () => void;

  thumbKey?: string;
  icon: ReactNode;
};

const TABS: { id: AssetTab; labelKey: Parameters<typeof t>[0]; icon: ReactNode }[] = [
  {
    id: "character",
    labelKey: "directorAssets.assets.characters",
    icon: <UserRound className="asset-icon" />,
  },
  { id: "prop", labelKey: "directorAssets.assets.props", icon: <Box className="asset-icon" /> },
  {
    id: "camera",
    labelKey: "directorAssets.assets.cameras",
    icon: <Video className="asset-icon" />,
  },
];

const ALL = "all";

const characterCards = (locale: AppLocale): Card[] =>
  FIGURE_MODELS.map((model: FigureModel) => ({
    id: model,
    name: t(
      model === "male" ? "directorAssets.figure.male" : "directorAssets.figure.female",
      locale,
    ),
    category: model,
    tag: t("directorAssets.assets.preset", locale),
    kind: "character",
    options: { model },
    thumbKey: characterThumbKey(model),
    icon: <UserRound className="card-icon" />,
  }));

const propCard = (shape: PropShape, category: string, locale: AppLocale): Card => ({
  id: shape,
  name: t(PROP_LABEL_KEYS[shape], locale),
  category,
  tag: t("directorAssets.assets.preset", locale),
  kind: "prop",
  options: { shape },
  thumbKey: propThumbKey(shape),
  icon: <Box className="card-icon" />,
});

export function DirectorAssets({
  scene,
  tab,
  setTab,
  toggle,
  addCharacter,
  addProp,
  addCamera,
  onCameraFromView,
}: {
  scene: DirectorScene;
  tab: AssetTab;
  setTab: (tab: AssetTab) => void;
  toggle: () => void;
  addCharacter: (model: FigureModel) => void;
  addProp: (shape: PropShape) => void;
  addCamera: () => void;
  onCameraFromView: () => void;
}) {
  const locale = useLocale();
  const [query, setQuery] = useState("");

  const [filters, setFilters] = useState<Record<AssetTab, string>>({
    character: ALL,
    prop: ALL,
    camera: ALL,
  });
  const filter = filters[tab];
  const text = query.trim().toLowerCase();

  const sections = useMemo(() => {
    const matches = (card: Card) =>
      !text || card.name.toLowerCase().includes(text) || card.category.toLowerCase().includes(text);
    if (tab === "character") {
      const cards = characterCards(locale).filter(
        (card) => (filter === ALL || card.id === filter) && matches(card),
      );
      return cards.length ? [{ title: null as string | null, cards }] : [];
    }
    if (tab === "prop") {
      return PROP_CATEGORIES.filter((c) => filter === ALL || c === filter)
        .map((c) => {
          const label = t(
            c === "geometry" ? "directorAssets.assets.geometry" : "directorAssets.assets.objects",
            locale,
          );
          return {
            title: filter === ALL ? label : null,
            cards: shapesOf(c)
              .map((shape) => propCard(shape, label, locale))
              .filter(matches),
          };
        })
        .filter((section) => section.cards.length > 0);
    }
    const cameraCards: Card[] = [
      {
        id: "new",
        name: t("directorAssets.assets.newCamera", locale),
        category: t("directorAssets.assets.cameras", locale),
        tag: t("directorAssets.assets.preset", locale),
        kind: "camera",
        icon: <Video className="card-icon" />,
      },
      {
        id: "view",
        name: t("directorAssets.assets.cameraFromView", locale),
        category: t("directorAssets.assets.cameras", locale),
        tag: t("directorAssets.assets.preset", locale),
        kind: "camera",
        hint: t("directorAssets.assets.cameraFromViewHint", locale),
        run: onCameraFromView,
        icon: <Aperture className="card-icon" />,
      },
    ];
    const cards = cameraCards.filter(matches);
    return cards.length ? [{ title: null as string | null, cards }] : [];
  }, [filter, locale, onCameraFromView, tab, text]);

  const chips: { id: string; label: string }[] =
    tab === "character"
      ? [
          { id: ALL, label: t("directorAssets.assets.all", locale) },
          ...FIGURE_MODELS.map((m) => ({
            id: m,
            label: t(
              m === "male" ? "directorAssets.figure.male" : "directorAssets.figure.female",
              locale,
            ),
          })),
        ]
      : tab === "prop"
        ? [
            { id: ALL, label: t("directorAssets.assets.all", locale) },
            ...PROP_CATEGORIES.map((c) => ({
              id: c,
              label: t(
                c === "geometry"
                  ? "directorAssets.assets.geometry"
                  : "directorAssets.assets.objects",
                locale,
              ),
            })),
          ]
        : [];

  const add = (card: Card) => {
    if (card.run) return card.run();
    if (card.kind === "character")
      addCharacter(
        requirePresent(requirePresent(card.options, "card.options").model, "card.options.model"),
      );
    else if (card.kind === "prop")
      addProp(
        requirePresent(requirePresent(card.options, "card.options").shape, "card.options.shape"),
      );
    else addCamera();
  };

  return (
    <motion.aside
      aria-label={t("directorAssets.assets.title", locale)}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
      className="asset-library"
    >
      <div className="asset-heading">
        <Box className="asset-icon muted" />
        <span className="asset-heading-text">{t("directorAssets.assets.title", locale)}</span>
        <button
          type="button"
          title={t("directorAssets.assets.collapse", locale)}
          aria-label={t("directorAssets.assets.collapse", locale)}
          onClick={() => toggle()}
          className="asset-close"
        >
          <PanelLeftClose className="asset-icon" />
        </button>
      </div>

      <div
        role="tablist"
        aria-label={t("directorAssets.assets.types", locale)}
        className="asset-tabs"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            title={t(item.labelKey, locale)}
            onClick={() => setTab(item.id)}
            className={cn("asset-tab", tab === item.id && "selected")}
          >
            {item.icon}
            {t(item.labelKey, locale)}
            {tab === item.id && (
              <motion.span layoutId="director-asset-tab" className="asset-tab-marker" />
            )}
          </button>
        ))}
      </div>

      <div className="asset-filters">
        <label className="asset-search">
          <Search className="asset-icon muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("directorAssets.assets.search", locale)}
            className="asset-input"
          />
        </label>
        {chips.length > 0 && (
          <div className="asset-chips">
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={filter === chip.id}
                onClick={() => setFilters((prev) => ({ ...prev, [tab]: chip.id }))}
                className={cn("asset-chip", filter === chip.id && "selected")}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="director-asset-scroll">
        {sections.length === 0 ? (
          <p className="asset-empty">{t("directorAssets.assets.noMatches", locale)}</p>
        ) : (
          sections.map((section) => (
            <section key={section.title ?? "list"} className="asset-section">
              {section.title && <h3 className="asset-section-title">{section.title}</h3>}
              <div className="asset-grid">
                {section.cards.map((card) => {
                  const limit =
                    card.kind === "character"
                      ? scene.characters.length >= 8 &&
                        t("directorAssets.limits.characters", locale)
                      : card.kind === "camera"
                        ? scene.cameras.length >= 6 && t("directorAssets.limits.cameras", locale)
                        : scene.props.length >= 30 && t("directorAssets.limits.props", locale);
                  return (
                    <AssetCard
                      key={card.id}
                      card={card}
                      disabled={!!limit}
                      title={
                        limit ||
                        (card.hint ??
                          t("directorAssets.assets.addNamed", locale).replace("{name}", card.name))
                      }
                      onClick={() => add(card)}
                    />
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>
    </motion.aside>
  );
}

function AssetCard({
  card,
  disabled,
  title,
  onClick,
}: {
  card: Card;
  disabled: boolean;
  title: string;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      title={title}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.985 }}
      onClick={onClick}
      className="asset-card"
    >
      <div className="asset-photo">
        {card.thumbKey ? <Thumb thumbKey={card.thumbKey} fallback={card.icon} /> : card.icon}
      </div>
      <div className="asset-caption">
        <div className="asset-name">{card.name}</div>
        <div className="asset-tag">{card.tag}</div>
      </div>
    </motion.button>
  );
}

function Thumb({ thumbKey, fallback }: { thumbKey: string; fallback: ReactNode }) {
  const state = useSyncExternalStore(
    assetThumbs.subscribe,
    () => assetThumbs.get(thumbKey),
    () => assetThumbs.get(thumbKey),
  );
  useEffect(() => {
    void assetThumbs.request(thumbKey);
  }, [thumbKey]);
  if (state.status === "ready") {
    return <img src={state.url} alt="" draggable={false} className="asset-img" />;
  }
  if (state.status === "failed") return fallback;
  return <span className="asset-skeleton" />;
}
