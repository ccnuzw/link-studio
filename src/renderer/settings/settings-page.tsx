import type { CanvasViewPreferences, SettingsValues } from "@link-studio/core";
import { ArrowLeft, Moon, Sparkles, Sun } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CardJump } from "../assistant/info-card";
import { ChoiceButton } from "../choice-button";
import { errorMessage, getLocale, t, useLocale } from "../i18n";
import { SkillsPage } from "../skills/skills-page";
import { AdapterManager } from "./adapter-manager";
import { ChannelWorkspace } from "./channel-workspace";
import type { RenderFilingPicker } from "./filing-library";
import { reportPluginAction } from "./plugin-notice";
import { SettingsAssistant } from "./settings-assistant";
import { SettingsDrawer } from "./settings-drawer";
import { settingsRequests } from "./settings-request-log";

const darkScheme = () => window.matchMedia("(prefers-color-scheme: dark)");
function subscribeScheme(change: () => void) {
  const query = darkScheme();
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

const errors = {
  DRAMA_EPISODE_LOCKED: "本集已拆解，剧本和梗概已锁定。",
  FILING_STORAGE_REQUIRED: "请先在虚拟人像库配置图片对象存储，方舟无法读取本机文件地址。",
  FILING_STORAGE_INVALID: "请检查公网 HTTPS 存储端点、区域、桶名称和公开地址。",
  FILING_STORAGE_KEYS_REQUIRED: "请填写对象存储的 Access Key 和 Secret Key。",
  FILING_STORAGE_UPLOAD_FAILED: "图片上传到对象存储失败，请检查桶和写入权限。",
  DRAMA_APPROVAL_INTERRUPTED: "写入中断，未找到这次审批的写入记录。请重新读取短剧后再申请修改。",
  CHANNEL_HEADERS_INVALID: "请求头名称或值无效，或与系统请求头冲突。",
  CHANNEL_REFERENCED: "请先删除渠道中的模型。",
  CHANNEL_FILING_INVALID: "请填写素材组 ID，并使用方舟或 BytePlus 官方渠道地址。",
  CHANNEL_FILING_IN_USE: "其他渠道已启用虚拟人像库，同一时间只能启用一个。",
  CHANNEL_FILING_KEYS_INVALID: "备案用 Access Key 和 Secret Key 必须一起填写。",
  CHANNEL_FILING_INVALID_MEDIA: "请填写素材名称和可公开访问的图片地址。",
  CHANNEL_FILING_FAILED: "方舟备案请求失败，请检查备案凭证、项目及素材组。",
  CHANNEL_FILING_DUPLICATE: "这张图片已在真人库中。",
  CHANNEL_FILING_RETRY_INVALID: "只有备案失败且保留原图地址的图片可以重新提交。",
  CHANNEL_FILING_HUMAN_MISSING: "这个真人已删除，请重新选择。",
  CHANNEL_FILING_LAST_IMAGE: "这是该真人唯一的图片，请改用「移除真人」。",
  CHANNEL_FILING_IMAGE_IN_USE: "图片正在被角色卡使用，先在角色卡里换掉或删掉。",
  CHANNEL_FILING_HUMAN_FULL: "每个真人最多可添加 5 张图片。",
  CHANNEL_FILING_HUMAN_LIMIT: "真人名称限 1 至 30 个字，最多可保存 200 个真人。",
  CHANNEL_NOT_FOUND: "渠道已删除或不存在，请重新打开模型设置。",
  CHANNEL_TARGET_UNAVAILABLE: "渠道已停用，请启用后再拉取模型。",
  MODEL_CAPABILITIES_INVALID: "能力或参数超出当前协议与模型支持范围。",
  MODEL_PRICING_INVALID: "计价方式或规格条件与模型能力不符，请调整定价。",
  MODEL_PRICING_PENDING: "售价待确认的草稿不能启用，请先完成定价",
  MODEL_ENDPOINT_APPROVAL_REQUIRED: "Vertex AI 凭证地址发生变更，确认地址后才能保存。",
  MODEL_AUTH_APPROVAL_REQUIRED: "凭证授权已变化，请打开模型编辑器核对目标协议并重新授权。",
  MODEL_PENDING: "请先设置模型能力和调用协议。",
  MODEL_DOCUMENT_INVALID: "配置正文有问题，请先修复并保存。",
  MODEL_DOCUMENT_REQUIRED: "模型含有已保存的草稿，请打开编辑器修改，以免覆盖原文。",
  MODEL_DRAFT_UNAVAILABLE: "未能读取模型配置原文。",
  MODEL_TRIAL_INPUT_INVALID: "请检查提示词、生成方式、参考素材或参数是否符合模型能力。",
  MODEL_TRIAL_BUSY: "当前渠道已达到生成并发上限。",
  MODEL_TRIAL_TIMEOUT: "模型试跑等待超时。",
  MODEL_TRIAL_DOWNLOAD_FAILED: "上游已完成生成，下载试跑产物失败。",
  JOB_OUTPUT_INVALID: "试跑产物为空、格式无效或当前预览不支持。",
  PROVIDER_TEST_FAILED: "模型试跑未成功。",
  PROVIDER_SECRET_STORE_UNAVAILABLE: "系统安全存储不可用，凭证未保存。",
  PROVIDER_SECRET_MISSING: "请先填写此服务的凭证。",
  PROVIDER_CHECK_UNSUPPORTED: "此协议未提供可用的只读连接检查。",
  PROVIDER_CHECK_FAILED: "连接检查失败，请检查渠道地址、凭证和服务权限。",
  PROVIDER_CATALOG_AUTH_FAILED: "服务拒绝读取模型列表，请检查凭证与目录读取权限。",
  PROVIDER_CATALOG_UNSUPPORTED: "此端点没有提供兼容的模型目录，可以手动添加。",
  PROVIDER_CATALOG_INVALID: "服务返回的目录格式不受支持，可以手动添加。",
  PROVIDER_CATALOG_TOO_LARGE: "上游模型清单超过大小或数量上限（4 MiB、2000 个模型）。",
  PROVIDER_CATALOG_HTTP_FAILED: "获取模型列表失败，请稍后重试或手动添加。",
  PROVIDER_CATALOG_NETWORK_FAILED: "连接模型目录超时或失败，请检查网络与服务端点。",
  PROVIDER_RESPONSE_LIMIT: "服务响应过大，请手动添加需要的模型。",
  PROVIDER_SHARED_CONNECTION: "请在该 Provider 的主配置中修改连接和凭证。",
  PROVIDER_SHARED_ADAPTER: "含多个模型的 Provider 只能切换到同类型的适配器。",
  PROVIDER_DUPLICATE_MODEL: "此模型已添加到当前 Provider。",
  PROVIDER_DISABLED: "目标渠道已停用，请先启用渠道。",
  CHANNEL_ACTIVE_JOBS: "进行中的任务在用这个渠道，任务结束后可删除。",
  PLUGIN_DISABLED: "此适配器已停用，请在适配器管理中启用。",
  PLUGIN_ACTIVE_REFERENCES: "请先停用引用此适配器的模型。",
  PLUGIN_REFERENCED: "仍有模型引用此版本，无法移除。",
  PLUGIN_JOB_REFERENCED: "仍有生成任务使用此版本。任务结束后可以移除。",
  PLUGIN_BUILTIN_LOCKED: "内置适配器不可移除。",
  PLUGIN_BUILTIN_KEY_RESERVED: "插件标识已被内置插件使用，请修改 meta.key 后再上传。",
  PLUGIN_HOOKS_INVALID: "插件缺少必要钩子或成对钩子不完整。",
  PLUGIN_MANIFEST_INVALID: "适配器声明不符合接口规范，请检查能力、鉴权和必要钩子。",
  PLUGIN_SOURCE_LIMIT: "适配器源码超过 512 KiB。",
  PLUGIN_VERSION_DUPLICATE: "已有相同源码的版本。",
  PLUGIN_VERSION_LIMIT: "补丁版本号已到上限，请提高主版本号或次版本号。",
  PLUGIN_UPGRADE_INCOMPATIBLE: "目标版本的能力、鉴权或服务地址不兼容。",
  PROVIDER_ENDPOINT_BLOCKED: "目标地址不符合网络授权。请检查协议、地址和本地网络许可。",
  SETTINGS_REVISION_CONFLICT: "配置已更新，请重新载入后再保存。",
  PLUGIN_APPROVAL_REQUIRED: "请核对目标地址和插件版本，确认启用。",
  AGENT_MODEL_INCOMPATIBLE:
    "此模型或响应格式不适用于当前操作。请检查 Agent 的网关设置；旧式本地连接仅支持内置 OpenAI 插件。",
  AGENT_TEST_AUTH_FAILED: "供应商拒绝了请求，请核对服务凭证和模型权限。",
  AGENT_TEST_RATE_LIMITED: "供应商限制了调用频率或额度，请检查账户状态。",
  AGENT_TEST_HTTP_FAILED: "供应商返回错误，请核对服务端点、接口类型和模型名称。",
  AGENT_TEST_NETWORK_FAILED: "无法连接供应商，请检查网络和服务端点。",
  AGENT_TEST_INVALID_STREAM: "未收到完整的流式文本，请检查模型的流式接口支持。",
  AGENT_TEST_TIMEOUT: "等待流式回复超时，请检查网络或供应商状态。",
  AGENT_TEST_FIRST_EVENT_TIMEOUT: "连接已建立，但在预算时间内没有收到模型事件。",
  AGENT_TEST_STALLED: "模型事件仍在到达，但正文或工具调用已停止增长。",
  AGENT_TEST_BUSY: "此模型的连接检测正在进行。",
  PROVIDER_OUTCOME_UNKNOWN: "请求结果未知，可到供应商控制台核对。",
  AGENT_APPROVAL_STALE: "审批已处理或失效，请查看最新会话状态。",
  DRAMA_ASSISTANT_CONTEXT_STALE: "本集、片段或资产引用已变更，请重新选择后发送。",
  AGENT_RUN_BUSY: "当前已有会话正在运行。请返回该会话，或等本轮完成后再发送。",
  AGENT_RUN_STATE_INVALID: "本轮状态已变更。请查看最新会话状态后再操作。",
  AGENT_OVER_BUDGET: "超出本轮积分预算，请减少勾选项或拒绝本次生成。",
  AGENT_GENERATION_PRICE_UNKNOWN: "选中的模型尚未定价，不能在有限预算内批准。",
  AGENT_STATE_UNAVAILABLE: "暂时无法读取会话，请刷新会话状态。",
  AGENT_REQUEST_UNCERTAIN: "暂时无法确认操作结果。请先查看消息或审批状态，再决定是否重试。",
  AGENT_REQUEST_TIMEOUT: "等待操作结果超时。请先查看最新会话状态，再决定是否重试。",
  AGENT_CANVAS_SAVE_REQUIRED: "画布尚未保存。请完成编辑并解决保存冲突，再继续。",
  AGENT_MODEL_BINDING_STALE: "本轮绑定的模型配置已变化，请发送新消息开始下一轮。",
  AGENT_REFERENCE_UNAVAILABLE: "无法读取资料，请使用公开的 HTTPS 纯文本或 Markdown 地址。",
  AGENT_REFERENCE_CHANGED: "链接内容在预览后有更新，请重新预览或移除链接。",
  AGENT_ARGUMENT_INVALID: "消息过长或为空，请调整后重试。",
};

const englishErrors: Record<keyof typeof errors, string> = {
  DRAMA_EPISODE_LOCKED: "Assets have been broken down. The script and synopsis are locked.",
  FILING_STORAGE_REQUIRED:
    "Set up image storage in the Virtual Portrait Library. Ark cannot read local files.",
  FILING_STORAGE_INVALID:
    "Check the public HTTPS storage endpoint, region, bucket name, and public URL.",
  FILING_STORAGE_KEYS_REQUIRED: "Enter the object storage access key and secret key.",
  FILING_STORAGE_UPLOAD_FAILED: "Image upload failed. Check the bucket and write permissions.",
  DRAMA_APPROVAL_INTERRUPTED:
    "The save was interrupted. Reload the drama before requesting the change again.",
  CHANNEL_HEADERS_INVALID: "A header name or value is invalid or conflicts with a system header.",
  CHANNEL_REFERENCED: "Remove the models from this channel first.",
  CHANNEL_FILING_INVALID: "Enter an asset group ID and use an official Ark or BytePlus endpoint.",
  CHANNEL_FILING_IN_USE:
    "Another channel uses the Virtual Portrait Library. Only one can use it at a time.",
  CHANNEL_FILING_KEYS_INVALID: "Enter both the access key and the secret key for registration.",
  CHANNEL_FILING_INVALID_MEDIA: "Enter a name and a publicly accessible image URL.",
  CHANNEL_FILING_FAILED:
    "Ark registration failed. Check the credentials, project, and asset group.",
  CHANNEL_FILING_DUPLICATE: "This image is already in the portrait library.",
  CHANNEL_FILING_RETRY_INVALID:
    "Only failed registrations with the original image URL can be retried.",
  CHANNEL_FILING_HUMAN_MISSING: "This person was removed. Select another person.",
  CHANNEL_FILING_LAST_IMAGE: "This is the person's only image. Use Remove Person instead.",
  CHANNEL_FILING_IMAGE_IN_USE:
    "A character card uses this image. Replace or remove it there first.",
  CHANNEL_FILING_HUMAN_FULL: "Each person can have up to 5 images.",
  CHANNEL_FILING_HUMAN_LIMIT:
    "Names must be 1–30 characters. The library can hold up to 200 people.",
  CHANNEL_NOT_FOUND: "The channel was deleted or does not exist. Reopen Model Settings.",
  CHANNEL_TARGET_UNAVAILABLE: "The channel is disabled. Enable it before loading models.",
  MODEL_CAPABILITIES_INVALID:
    "The protocol or model does not support the selected capabilities or parameters.",
  MODEL_PRICING_INVALID:
    "The pricing method or conditions do not match the model. Adjust the pricing.",
  MODEL_PRICING_PENDING: "Confirm pricing before enabling this draft.",
  MODEL_ENDPOINT_APPROVAL_REQUIRED:
    "The Vertex AI credential endpoint changed. Confirm it before saving.",
  MODEL_AUTH_APPROVAL_REQUIRED:
    "Credential authorization changed. Open the model editor and authorize the target protocol again.",
  MODEL_PENDING: "Set the model capabilities and protocol first.",
  MODEL_DOCUMENT_INVALID: "The model configuration is invalid. Fix and save it first.",
  MODEL_DOCUMENT_REQUIRED:
    "This model has a saved draft. Open the editor to update it without overwriting the original.",
  MODEL_DRAFT_UNAVAILABLE: "Could not read the model configuration draft.",
  MODEL_TRIAL_INPUT_INVALID:
    "Check that the prompt, generation mode, references, and parameters match the model's capabilities.",
  MODEL_TRIAL_BUSY: "This channel has reached its concurrent generation limit.",
  MODEL_TRIAL_TIMEOUT: "The model trial timed out.",
  MODEL_TRIAL_DOWNLOAD_FAILED:
    "Generation completed, but the trial result could not be downloaded.",
  JOB_OUTPUT_INVALID: "The trial result is empty, invalid, or unsupported by the preview.",
  PROVIDER_TEST_FAILED: "The model trial failed.",
  PROVIDER_SECRET_STORE_UNAVAILABLE:
    "System secure storage is unavailable. Credentials were not saved.",
  PROVIDER_SECRET_MISSING: "Enter credentials for this service first.",
  PROVIDER_CHECK_UNSUPPORTED: "This protocol does not support a read-only connection check.",
  PROVIDER_CHECK_FAILED:
    "The connection check failed. Check the endpoint, credentials, and permissions.",
  PROVIDER_CATALOG_AUTH_FAILED:
    "The service denied access to the model list. Check your credentials and permissions.",
  PROVIDER_CATALOG_UNSUPPORTED:
    "This endpoint does not offer a compatible model catalog. Add models manually.",
  PROVIDER_CATALOG_INVALID: "The model catalog format is not supported. Add models manually.",
  PROVIDER_CATALOG_TOO_LARGE: "The model catalog exceeds 4 MiB or 2,000 models.",
  PROVIDER_CATALOG_HTTP_FAILED:
    "Could not load the model list. Try again later or add models manually.",
  PROVIDER_CATALOG_NETWORK_FAILED:
    "Could not reach the model catalog. Check your network and the service endpoint.",
  PROVIDER_RESPONSE_LIMIT: "The response is too large. Add the models you need manually.",
  PROVIDER_SHARED_CONNECTION:
    "Edit the connection and credentials in the provider's main settings.",
  PROVIDER_SHARED_ADAPTER:
    "A provider with multiple models can only switch to an adapter of the same type.",
  PROVIDER_DUPLICATE_MODEL: "This model is already in the provider.",
  PROVIDER_DISABLED: "The target channel is disabled. Enable it first.",
  CHANNEL_ACTIVE_JOBS: "Active jobs use this channel. Wait for them to finish before deleting it.",
  PLUGIN_DISABLED: "This adapter is disabled. Enable it in Adapters.",
  PLUGIN_ACTIVE_REFERENCES: "Disable the models that use this adapter first.",
  PLUGIN_REFERENCED: "Models still use this version. It cannot be removed.",
  PLUGIN_JOB_REFERENCED:
    "Generation jobs still use this version. Wait for them to finish before removing it.",
  PLUGIN_BUILTIN_LOCKED: "Built-in adapters cannot be removed.",
  PLUGIN_BUILTIN_KEY_RESERVED:
    "A built-in adapter uses this key. Change meta.key before uploading.",
  PLUGIN_HOOKS_INVALID: "The adapter is missing required hooks or a hook pair is incomplete.",
  PLUGIN_MANIFEST_INVALID:
    "The adapter declaration is invalid. Check its capabilities, authentication, and required hooks.",
  PLUGIN_SOURCE_LIMIT: "The adapter source exceeds 512 KiB.",
  PLUGIN_VERSION_DUPLICATE: "A version with this source already exists.",
  PLUGIN_VERSION_LIMIT: "The patch version reached its limit. Increase the major or minor version.",
  PLUGIN_UPGRADE_INCOMPATIBLE:
    "The target version has incompatible capabilities, authentication, or a service endpoint.",
  PROVIDER_ENDPOINT_BLOCKED:
    "The endpoint is not authorized. Check the protocol, address, and local network permissions.",
  SETTINGS_REVISION_CONFLICT: "The configuration changed. Reload it before saving.",
  PLUGIN_APPROVAL_REQUIRED: "Check the endpoint and adapter version before enabling it.",
  AGENT_MODEL_INCOMPATIBLE:
    "This operation does not support the model or response format. Check the Agent gateway settings. Legacy local connections support only the built-in OpenAI adapter.",
  AGENT_TEST_AUTH_FAILED:
    "The provider rejected the request. Check the credentials and model permissions.",
  AGENT_TEST_RATE_LIMITED: "The provider limited request rate or usage. Check your account status.",
  AGENT_TEST_HTTP_FAILED:
    "The provider returned an error. Check the endpoint, API type, and model name.",
  AGENT_TEST_NETWORK_FAILED:
    "Could not reach the provider. Check your network and the service endpoint.",
  AGENT_TEST_INVALID_STREAM:
    "The text stream was incomplete. Check that the model supports streaming.",
  AGENT_TEST_TIMEOUT:
    "The streaming response timed out. Check your network or the provider status.",
  AGENT_TEST_FIRST_EVENT_TIMEOUT:
    "The connection opened, but no model event arrived within the allowed time.",
  AGENT_TEST_STALLED:
    "Model events are arriving, but text or tool-call output has stopped growing.",
  AGENT_TEST_BUSY: "A connection check for this model is already running.",
  PROVIDER_OUTCOME_UNKNOWN: "The request outcome is unknown. Check the provider dashboard.",
  AGENT_APPROVAL_STALE: "The approval was handled or expired. Check the latest conversation state.",
  DRAMA_ASSISTANT_CONTEXT_STALE:
    "The episode, segment, or asset references changed. Select them again before sending.",
  AGENT_RUN_BUSY:
    "A conversation is already running. Return to it or wait for it to finish before sending.",
  AGENT_RUN_STATE_INVALID:
    "The run state changed. Check the latest conversation state before continuing.",
  AGENT_OVER_BUDGET:
    "This exceeds the credit budget for this run. Select fewer items or decline generation.",
  AGENT_GENERATION_PRICE_UNKNOWN:
    "The selected model has no price. It cannot be approved within a fixed budget.",
  AGENT_STATE_UNAVAILABLE: "Could not read the conversation. Refresh it and try again.",
  AGENT_REQUEST_UNCERTAIN:
    "Could not confirm the outcome. Check the message or approval status before retrying.",
  AGENT_REQUEST_TIMEOUT:
    "The request timed out. Check the latest conversation state before retrying.",
  AGENT_CANVAS_SAVE_REQUIRED:
    "The canvas is not saved. Finish editing and resolve save conflicts before continuing.",
  AGENT_MODEL_BINDING_STALE:
    "The model configuration changed during this run. Send a new message to start another run.",
  AGENT_REFERENCE_UNAVAILABLE:
    "Could not read the reference. Use a public HTTPS URL for plain text or Markdown.",
  AGENT_REFERENCE_CHANGED:
    "The link content changed after preview. Preview it again or remove the link.",
  AGENT_ARGUMENT_INVALID: "The message is empty or too long. Adjust it and try again.",
};

export function settingsError(code: string, locale = getLocale()) {
  const localized: Partial<Record<string, string>> = locale === "en-US" ? englishErrors : errors;
  return errorMessage(code, Object.hasOwn(localized, code) ? localized[code] : undefined, locale);
}

export function SettingsPage({
  close,
  returnLabel,
  preferences,
  changePreferences,
  preferenceError,
  diagnostic,
  renderFilingPicker,
}: {
  close: () => void;
  returnLabel: string;
  preferences: CanvasViewPreferences;
  changePreferences: (patch: Partial<CanvasViewPreferences>) => void;
  preferenceError: boolean;
  diagnostic: ReactNode;
  renderFilingPicker?: RenderFilingPicker;
}) {
  const locale = useLocale();
  const [data, setData] = useState<SettingsValues["list"]>({ providers: [], plugins: [] });
  const [error, setError] = useState("");
  const [catalogState, setCatalogState] = useState<"loading" | "error" | "ready">("loading");
  const [hasCatalog, setHasCatalog] = useState(false);
  const revision = useRef(0);
  const modelNavigation = useRef(0);
  const [section, setSection] = useState<
    "channels" | "appearance" | "adapters" | "skills" | "diagnostic"
  >("channels");
  const managing = section === "adapters";
  const systemDark = useSyncExternalStore(subscribeScheme, () => darkScheme().matches);
  const dark = preferences.theme === "dark" || (preferences.theme === "system" && systemDark);
  const [skillsVisit, setSkillsVisit] = useState(0);
  const setManaging = (value: boolean) => setSection(value ? "adapters" : "channels");
  const trigger = useRef<HTMLButtonElement>(null);
  const [targetModel, setTargetModel] = useState("");
  const [targetChannel, setTargetChannel] = useState("");
  const [navigation, setNavigation] = useState(0);
  const [selection, setSelection] = useState<{
    channel?: { id: string; label: string };
    modelId?: string;
  }>({});
  const [pluginHash, setPluginHash] = useState<string>();
  const plugin = managing ? data.plugins.find((item) => item.hash === pluginHash) : undefined;
  const [assistant, setAssistant] = useState(false);
  const resolveJump: CardJump = ({ type, key }) => {
    if (type === "plugin") return () => setManaging(true);
    if (!key || (type !== "channel" && type !== "model")) return;
    return async () => {
      const channels = await settingsRequests.channelList({});
      if (!channels.ok) {
        setError(settingsError(channels.code));
        return;
      }
      const model =
        type === "model"
          ? data.providers.find((entry) => entry.id === key || entry.modelKey === key)
          : undefined;
      const channel = channels.value.find(
        (entry) => entry.id === (type === "model" ? model?.channelId : key),
      );
      setManaging(false);
      if (!channel) {
        setError(`${type === "model" ? "模型" : "渠道"} ${key} 不存在`);
        return;
      }
      setError("");
      setTargetChannel(channel.id);
      setTargetModel(model?.id ?? "");
      setNavigation((previous) => previous + 1);
    };
  };
  const toggle = useCallback(() => {
    setAssistant((value) => !value);
  }, []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        trigger.current?.closest("[hidden]") ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector("dialog[open]")
      )
        return;
      if (event.key === "Escape" && assistant) {
        if (document.querySelector(".settings-drawer :popover-open,select:open")) return;
        setAssistant(false);
        trigger.current?.focus();
        return;
      }
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey ||
        event.repeat ||
        event.key.toLowerCase() !== "j" ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [toggle, assistant]);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    setCatalogState("loading");
    const result = await settingsRequests
      .list({})
      .catch(() => ({ ok: false as const, code: "SETTINGS_ACTION_FAILED" }));
    if (current !== revision.current) return undefined;
    if (!result.ok) {
      setCatalogState("error");
      setError(settingsError(result.code));
      return undefined;
    }
    setError("");
    setCatalogState("ready");
    setHasCatalog(true);
    setData(result.value);
    return result.value;
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const assistantButton = (
    <button
      ref={trigger}
      type="button"
      className="desk-assistant-trigger"
      aria-label={t("settings.assistant", locale)}
      aria-keyshortcuts="Control+J Meta+J"
      aria-expanded={assistant}
      onClick={toggle}
    >
      <Sparkles size={16} /> 设置小灵{" "}
      <kbd>{navigator.platform.includes("Mac") ? "⌘J" : "Ctrl J"}</kbd>
    </button>
  );

  return (
    <main
      className="model-settings desk-settings"
      lang={locale}
      aria-label={t("settings.apply", locale)}
      data-assistant-open={assistant}
    >
      <div className="settings-page-content">
        <nav className="desk-settings-nav" aria-label={t("settings.categories", locale)}>
          <button
            type="button"
            className="desk-return"
            onClick={close}
            title={returnLabel}
            aria-label={returnLabel}
          >
            <ArrowLeft size={17} /> <span>{returnLabel}</span>
          </button>
          {(
            [
              ["channels", t("settings.channels", locale)],
              ["appearance", t("settings.general", locale)],
              ["adapters", t("settings.adapters", locale)],
              ["skills", t("settings.skills", locale)],
              ["diagnostic", t("settings.diagnostics", locale)],
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-current={section === id ? "page" : undefined}
              aria-label={label}
              title={label}
              onClick={() => {
                if (id === "skills" && section === "skills") setSkillsVisit((visit) => visit + 1);
                setSection(id);
              }}
            >
              {label}
            </button>
          ))}
          {assistantButton}
          <button
            type="button"
            title={t(dark ? "settings.themeToggleLight" : "settings.themeToggleDark", locale)}
            aria-label={t(dark ? "settings.themeToggleLight" : "settings.themeToggleDark", locale)}
            onClick={() => changePreferences({ theme: dark ? "light" : "dark" })}
          >
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </nav>
        {error && !managing && (
          <p className="model-notice" role="alert">
            {error}
          </p>
        )}
        <div className="channel-settings-body" data-assistant-open={assistant}>
          {section === "appearance" ? (
            <section className="desk-settings-pane">
              <h2>{t("settings.general", locale)}</h2>
              <div className="home-heading">
                <span>{t("settings.theme", locale)}</span>
                <div
                  className="desk-segments"
                  role="radiogroup"
                  aria-label={t("settings.theme", locale)}
                >
                  {(
                    [
                      ["system", t("settings.themeSystem", locale)],
                      ["light", t("settings.themeLight", locale)],
                      ["dark", t("settings.themeDark", locale)],
                    ] as const
                  ).map(([value, label]) => (
                    <ChoiceButton
                      key={value}
                      aria-checked={preferences.theme === value}
                      tabIndex={preferences.theme === value ? 0 : -1}
                      onClick={() => changePreferences({ theme: value })}
                    >
                      {label}
                    </ChoiceButton>
                  ))}
                </div>
              </div>
              <div className="settings-language">
                <span>{t("settings.language", locale)}</span>
                <div
                  className="desk-segments"
                  role="radiogroup"
                  aria-label={t("settings.language", locale)}
                >
                  {(
                    [
                      ["zh-CN", t("settings.languageChinese", locale)],
                      ["en-US", t("settings.languageEnglish", locale)],
                    ] as const
                  ).map(([value, label]) => (
                    <ChoiceButton
                      key={value}
                      aria-checked={locale === value}
                      tabIndex={locale === value ? 0 : -1}
                      onClick={() => changePreferences({ locale: value })}
                    >
                      {label}
                    </ChoiceButton>
                  ))}
                </div>
              </div>
              <p className="muted">{t("settings.languageHelp", locale)}</p>
              {preferenceError && <p role="alert">{t("settings.preferenceSaveFailed", locale)}</p>}
            </section>
          ) : section === "skills" ? (
            <SkillsPage visit={skillsVisit} />
          ) : section === "diagnostic" ? (
            <div className="desk-settings-pane">{diagnostic}</div>
          ) : managing ? (
            <AdapterManager
              catalogState={catalogState}
              data={data}
              initialHash=""
              onSelection={setPluginHash}
              refresh={refresh}
              openModel={async (id, link) => {
                const request = ++modelNavigation.current;
                if (id) {
                  const result = await settingsRequests
                    .list({})
                    .catch(() => ({ ok: false as const, code: "SETTINGS_ACTION_FAILED" }));
                  if (
                    request !== modelNavigation.current ||
                    (link && (!link.isConnected || !link.closest("dialog[open]")))
                  )
                    return;
                  if (!result.ok) {
                    reportPluginAction(settingsError(result.code), "error");
                    return;
                  }
                  const model = result.value.providers.find((entry) => entry.id === id);
                  if (!model?.channelId) {
                    reportPluginAction("未找到可打开的渠道模型，模型可能已被移除。", "error");
                    return;
                  }
                  setData(result.value);
                  setTargetChannel(model.channelId);
                }
                setTargetModel(id);
                setManaging(false);
              }}
            />
          ) : (
            <ChannelWorkspace
              key={navigation}
              data={data}
              listState={hasCatalog ? "ready" : catalogState}
              refresh={refresh}
              initialChannel={targetChannel}
              initialModel={targetModel}
              onSelection={setSelection}
              renderFilingPicker={renderFilingPicker}
            />
          )}
        </div>
      </div>
      <SettingsDrawer open={assistant}>
        <button
          className="drawer-return"
          type="button"
          onClick={() => {
            setAssistant(false);
            trigger.current?.focus();
          }}
        >
          <ArrowLeft size={16} />
          {t("settings.assistantClose", locale)}
        </button>
        <SettingsAssistant
          loadingModels={!hasCatalog && catalogState === "loading"}
          replyLocale={locale}
          close={toggle}
          resolveJump={resolveJump}
          route={
            section === "channels"
              ? "providers"
              : managing
                ? "adapters"
                : section === "skills"
                  ? "skills"
                  : undefined
          }
          context={
            section === "channels"
              ? data.providers.find((item) => item.id === selection.modelId)
              : undefined
          }
          resource={
            managing
              ? plugin
                ? { id: plugin.hash, key: plugin.key }
                : undefined
              : section === "channels"
                ? selection.channel
                : undefined
          }
          providers={data.providers}
          plugins={data.plugins}
          refresh={refresh}
        />
      </SettingsDrawer>
    </main>
  );
}
