import { Menu } from "@base-ui/react/menu";
import { Tooltip } from "@base-ui/react/tooltip";
import { FolderOpen, Hand, History, MousePointer2, Plus, Redo2, Undo2 } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import type { ComponentProps } from "react";
import { t, useLocale } from "../i18n";
import { AddNodeMenu } from "./add-node-menu";
import { CanvasControlTip } from "./canvas-control-tip";
import { canvasModifier } from "./canvas-keys";
import "./canvas-view-controls.css";

const tap = { scale: 0.96 };

export function CanvasEditToolbar({
  orientation = "vertical",
  addMenu,
  locked,
  hand,
  chooseHand,
  canUndo,
  canRedo,
  undo,
  redo,
  openAssets,
  openProjectAssets,
  assetsDisabled,
  openTasks,
  tasksOpen,
}: {
  orientation?: "horizontal" | "vertical";
  addMenu: ComponentProps<typeof AddNodeMenu>;
  locked: boolean;
  hand: boolean;
  chooseHand: (pan: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  openAssets: () => void;
  openProjectAssets?: () => void;
  assetsDisabled: boolean;
  openTasks: () => void;
  tasksOpen: boolean;
}) {
  const locale = useLocale();
  const side = orientation === "horizontal" ? "top" : "right";
  const divider = orientation === "horizontal" ? "vertical" : "horizontal";
  const tools = [
    [false, t("toolbar.select", locale), "V", MousePointer2],
    [true, t("toolbar.hand", locale), "H", Hand],
  ] as const;
  return (
    <Tooltip.Provider delay={0}>
      <div
        className="canvas-controls canvas-edit-controls"
        role="toolbar"
        aria-orientation={orientation}
        aria-label={t("toolbar.label", locale)}
      >
        <div className="canvas-control-pill">
          <AddNodeMenu
            {...addMenu}
            triggerSide={side}
            trigger={
              <motion.button
                type="button"
                whileTap={tap}
                aria-label={t("toolbar.add", locale)}
                disabled={locked}
                className="canvas-edit-add"
              >
                <Plus size={20} strokeWidth={2.25} />
              </motion.button>
            }
            wrapTrigger={(trigger) => (
              <CanvasControlTip side={side} label={t("toolbar.add", locale)}>
                {trigger}
              </CanvasControlTip>
            )}
          />
          <hr data-ui-divider aria-orientation={divider} />
          <LayoutGroup id="canvas-tool">
            <div role="radiogroup">
              {tools.map(([pan, label, key, Icon]) => (
                <CanvasControlTip key={label} side={side} label={label} shortcut={key}>
                  <motion.button
                    role="radio"
                    type="button"
                    whileTap={tap}
                    aria-checked={pan === hand}
                    aria-label={label}
                    onClick={() => chooseHand(pan)}
                  >
                    {pan === hand && (
                      <motion.span
                        className="canvas-control-indicator"
                        layoutId="segment-indicator"
                        transition={{ type: "spring", stiffness: 500, damping: 38, mass: 0.8 }}
                      />
                    )}
                    <span>
                      <Icon size={16} />
                    </span>
                  </motion.button>
                </CanvasControlTip>
              ))}
            </div>
          </LayoutGroup>
          <hr data-ui-divider aria-orientation={divider} />
          <CanvasControlTip
            label={t("toolbar.undo", locale)}
            shortcut={`${canvasModifier}Z`}
            side={side}
          >
            <motion.button
              type="button"
              whileTap={tap}
              aria-label={t("toolbar.undo", locale)}
              disabled={!canUndo}
              onClick={undo}
            >
              <Undo2 size={16} />
            </motion.button>
          </CanvasControlTip>
          <CanvasControlTip
            label={t("toolbar.redo", locale)}
            shortcut={`⇧${canvasModifier}Z`}
            side={side}
          >
            <motion.button
              type="button"
              whileTap={tap}
              aria-label={t("toolbar.redo", locale)}
              disabled={!canRedo}
              onClick={redo}
            >
              <Redo2 size={16} />
            </motion.button>
          </CanvasControlTip>
          <hr data-ui-divider aria-orientation={divider} className="canvas-edit-wide" />
          {openProjectAssets ? (
            <Menu.Root modal={false}>
              <CanvasControlTip label={t("toolbar.assets", locale)} side={side}>
                <Menu.Trigger aria-label={t("toolbar.assets", locale)} disabled={assetsDisabled}>
                  <FolderOpen size={16} />
                </Menu.Trigger>
              </CanvasControlTip>
              <Menu.Portal>
                <Menu.Positioner side={side} sideOffset={8} className="canvas-frame-positioner">
                  <Menu.Popup
                    className="canvas-frame-menu canvas-view-menu"
                    aria-label={t("toolbar.assets", locale)}
                  >
                    <Menu.Item onClick={openProjectAssets}>
                      {t("toolbar.projectAssets", locale)}
                    </Menu.Item>
                    <Menu.Item onClick={openAssets}>{t("toolbar.library", locale)}</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          ) : (
            <CanvasControlTip label={t("toolbar.assetLibrary", locale)} side={side}>
              <motion.button
                type="button"
                className="canvas-edit-wide"
                whileTap={tap}
                aria-label={t("toolbar.assetLibrary", locale)}
                disabled={assetsDisabled}
                onClick={openAssets}
              >
                <FolderOpen size={16} />
              </motion.button>
            </CanvasControlTip>
          )}
          <CanvasControlTip
            label={t(openProjectAssets ? "toolbar.tasks" : "toolbar.taskHistory", locale)}
            side={side}
          >
            <motion.button
              type="button"
              className={openProjectAssets ? undefined : "canvas-edit-wide"}
              whileTap={tap}
              aria-label={t(openProjectAssets ? "toolbar.tasks" : "toolbar.taskHistory", locale)}
              aria-pressed={tasksOpen}
              onClick={openTasks}
            >
              <History size={16} />
            </motion.button>
          </CanvasControlTip>
        </div>
      </div>
    </Tooltip.Provider>
  );
}
