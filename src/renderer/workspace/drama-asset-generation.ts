import type { AppLocale, CreativeData, GenerationInput, ProviderView } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { getLocale, t } from "../i18n";
import { characterVoiceModel } from "./character-voice-model";
import { mediaGenerationDraft, type ProviderSettings } from "./media-generation-draft";
import { promptPresets } from "./prompt-tokens";

export function assetUnit(provider?: ProviderView) {
  const price = provider?.config?.pricing;
  return !price || price.unit === "token" || price.pending
    ? 0
    : Math.min(
        price.input,
        ...(price.tiers ?? []).filter((tier) => tier.on).map((tier) => tier.unit),
      );
}

const imageIssues = {
  正在加载模型清单: "dramaInternal.assetGeneration.loadingModels",
  "模型清单加载失败，请稍后重试": "dramaInternal.assetGeneration.modelsFailed",
  "该模型已下线，请换一个模型": "dramaInternal.assetGeneration.modelOffline",
  暂无可用模型: "dramaInternal.assetGeneration.noModel",
  "请先填写提示词。": "dramaInternal.assetGeneration.promptRequired",
  "提示词超过模型长度限制。": "dramaInternal.assetGeneration.promptTooLong",
  "请检查参考素材地址。": "dramaInternal.assetGeneration.referenceUrl",
  "此模板需要一张参考图。": "dramaInternal.assetGeneration.templateNeedsImage",
  "请检查模型要求的参考素材。": "dramaInternal.assetGeneration.referenceMismatch",
  "图生方式需要至少 1 张参考图片": "dramaInternal.assetGeneration.imageRequired",
  "全能参考需要至少 1 个参考素材": "dramaInternal.assetGeneration.referenceRequired",
  使用角色音色时请开启声音生成: "dramaInternal.assetGeneration.voiceNeedsSound",
  "视频编辑不能同时引用图片或音频。": "dramaInternal.assetGeneration.videoMixedReferences",
} as const;

const referenceKinds = {
  图片: "dramaInternal.assetGeneration.referenceImage",
  视频: "dramaInternal.assetGeneration.referenceVideo",
  音频: "dramaInternal.assetGeneration.referenceAudio",
  素材: undefined,
} as const;

function imageIssue(message: string, locale: AppLocale) {
  if (locale === "zh-CN") return message;
  const key = imageIssues[message as keyof typeof imageIssues];
  if (key) return t(key, locale);
  const limit = /^参考(图片|视频|音频|素材)最多 (\d+) 个，请移除多余的$/u.exec(message);
  if (limit) {
    const kind = referenceKinds[limit[1] as keyof typeof referenceKinds];
    return (
      kind
        ? t("dramaInternal.assetGeneration.referenceLimit", locale).replace(
            "{kind}",
            t(kind, locale),
          )
        : t("dramaInternal.assetGeneration.referenceTotal", locale)
    ).replace("{count}", limit[2] ?? "");
  }
  const voicePending = /^角色「([\s\S]+)」的声音尚未就绪，请等待声音生成完成$/u.exec(message)?.[1];
  if (voicePending)
    return t("dramaInternal.assetGeneration.roleVoicePending", locale).replace(
      "{role}",
      () => voicePending,
    );
  const imageMissing = /^角色「([\s\S]+)」的主图未就绪或当前方式不支持参考图片$/u.exec(
    message,
  )?.[1];
  if (imageMissing)
    return t("dramaInternal.assetGeneration.roleImageMissing", locale).replace(
      "{role}",
      () => imageMissing,
    );
  const voiceOmitted = /^角色「([\s\S]+)」的声音未带入，请选择支持参考音频的生成方式$/u.exec(
    message,
  )?.[1];
  return voiceOmitted
    ? t("dramaInternal.assetGeneration.roleVoiceOmitted", locale).replace(
        "{role}",
        () => voiceOmitted,
      )
    : message;
}

export function assetImageInput(
  options: Omit<Parameters<typeof mediaGenerationDraft>[0], "draft" | "template">,
): { error: string } | { input: Omit<GenerationInput, "expectedCanvasRevision"> } {
  const { id, data } = options;
  const draft = mediaGenerationDraft({
    ...options,
    draft: data.text,
    template: promptPresets(data.text).some((item) => item.kind === "tpl"),
  });
  if (draft.blockedReason || !draft.target) {
    const locale = getLocale();
    return {
      error: draft.blockedReason
        ? imageIssue(draft.blockedReason, locale)
        : t("dramaInternal.assetGeneration.noModel", locale),
    };
  }
  const size = data.generation?.sizeInput;
  if (size && !/^[1-9][0-9]{1,3}x[1-9][0-9]{1,3}$/.test(size))
    return { error: t("dramaInternal.assetGeneration.badSize", getLocale()) };
  const params = { ...data.generation?.params };
  if (size) {
    delete params.aspectRatio;
    delete params.resolution;
  }
  if (params.resolution && !draft.options.resolutions.includes(params.resolution))
    delete params.resolution;
  delete params.videoAction;
  return {
    input: {
      nodeId: id,
      providerId: draft.target.id,
      expectedProviderRevision: draft.target.revision,
      prompt: draft.requestPrompt,
      referenceAssetIds: draft.chosenReferences.map((asset) => asset.assetId),
      ...params,
      ...(size && { size }),
    },
  };
}

export function assetVoiceInput(data: CreativeData, settings: ProviderSettings) {
  const prompt = data.character?.voicePrompt?.trim();
  if (!prompt)
    return { error: t("dramaInternal.assetGeneration.noVoicePrompt", getLocale()) } as const;
  const { voiceModel: provider, requiresImageURL } = characterVoiceModel(
    requirePresent(data.character, "data.character"),
    settings,
  );
  if (!provider)
    return { error: t("dramaInternal.assetGeneration.noVoiceModel", getLocale()) } as const;
  if (requiresImageURL)
    return {
      error: t("dramaInternal.assetGeneration.voiceNeedsPublicImage", getLocale()),
    } as const;
  return { provider, prompt } as const;
}
