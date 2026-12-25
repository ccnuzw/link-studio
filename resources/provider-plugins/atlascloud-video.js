/**
 * Atlas Cloud 视频插件（内置，契约 v1）。
 *
 * 对接 Atlas Cloud 的媒体生成接口（渠道 base_url 填 https://api.atlascloud.ai，不带路径）：
 *   - 提交：POST /api/v1/model/generateVideo
 *   - 轮询：GET /api/v1/model/prediction/{id}
 * 鉴权：bearer，渠道 Key 由宿主按 Authorization: Bearer 注入。
 */
module.exports = {
  meta: {
    apiVersion: 1,
    key: "atlascloud-video",
    name: "Atlas Cloud · 视频",
    version: "1.0.0",
    vendor: "atlascloud",
    description: "Atlas Cloud 视频生成：文生视频、图生视频、首尾帧（异步提交 + 轮询）",
    auth: { type: "bearer" },
    endpoints: { video: { mode: "async", method: "POST", path: "/api/v1/model/generateVideo" } },
    poll: { firstDelay: 10, interval: 5, maxInterval: 15, jitter: 0.2 },
  },
  buildSubmitRequest: function (ctx) {
    var input = ctx.input || {};
    var model = ctx.model.upstreamModel;
    validateVideoInput(model, input);
    var body = { model: model };
    if (typeof input.prompt === "string" && input.prompt !== "") body.prompt = input.prompt;
    copyString(body, "negative_prompt", input.negative_prompt);
    copyString(body, "aspect_ratio", input.aspect_ratio);
    copyString(body, "resolution", input.resolution);
    if (typeof input.duration === "number" && input.duration > 0) body.duration = input.duration;
    if (typeof input.generate_audio === "boolean") body.generate_audio = input.generate_audio;
    if (typeof input.seed === "number") body.seed = input.seed;
  var images = isArray(input.images) ? input.images : [];
  var imageModel = /\/image-to-video$/.test(model);
  if (images.length > (imageModel ? 1 : 0))
    throw new Error(imageModel ? model + " 仅支持一张输入图片" : model + " 不支持输入图片");
  if (imageModel && images.length !== 1) throw new Error(model + " 需要一张输入图片");
  if (imageModel) body.image = { __fileRef: images[0], as: "url" };
    return { method: "POST", path: "/api/v1/model/generateVideo", json: body, timeout: 60 };
  },
  parseSubmitResponse: function (ctx, resp) {
    var body = resp.body && typeof resp.body === "object" ? resp.body : {};
    var data = body.data && typeof body.data === "object" ? body.data : null;
    if (!data || !data.id) {
      var msg = upstreamMessage(body);
      if (msg) return { immediate: failed(msg, "") };
      throw new Error("Atlas Cloud 提交响应没有 data.id");
    }
    var res = toResult(data);
    if (res.status === "succeeded" || res.status === "failed") return { providerTaskId: String(data.id), immediate: res };
    return { providerTaskId: String(data.id) };
  },
  buildQueryRequest: function (ctx) { return { method: "GET", path: "/api/v1/model/prediction/" + encodeURIComponent(ctx.task.providerTaskId), timeout: 30 }; },
  parseQueryResponse: function (ctx, resp) {
    var body = resp.body && typeof resp.body === "object" ? resp.body : {};
    var data = body.data && typeof body.data === "object" ? body.data : null;
    if (!data) return failed(upstreamMessage(body) || "Atlas Cloud 查询响应没有 data", "");
    return toResult(data);
  },
  classifyError: function (ctx, resp) {
    var body = resp.body && typeof resp.body === "object" ? resp.body : {};
    var msg = upstreamMessage(body) || (resp.text || "").slice(0, 300) || "上游返回 HTTP " + resp.status;
    return { class: classifyOf(msg, resp.status), message: msg };
  },

};
var VEO_31 = {
  "google/veo3.1-fast/text-to-video": true,
  "google/veo3.1-fast/image-to-video": true,
  "google/veo3.1/text-to-video": true,
  "google/veo3.1/image-to-video": true,
};
function validateVideoInput(model, input) {
  if (!VEO_31[model]) throw new Error("Atlas Cloud 当前仅支持已验证的 Veo 3.1 文生/图生视频型号");
  var ratio = input.aspect_ratio;
  if (ratio !== undefined && ratio !== "16:9" && ratio !== "9:16")
    throw new Error(model + " 仅支持 16:9 或 9:16 画面比例");
  var duration = input.duration;
  if (duration !== undefined && duration !== 4 && duration !== 6 && duration !== 8)
    throw new Error(model + " 时长仅支持 4、6 或 8 秒");
  var resolution = input.resolution;
  if (resolution !== undefined && resolution !== "720p" && resolution !== "1080p" && resolution !== "4k")
    throw new Error(model + " 分辨率仅支持 720p、1080p 或 4k");
  if ((resolution === "1080p" || resolution === "4k") && duration !== undefined && duration !== 8)
    throw new Error(model + " 使用 1080p 或 4k 时，时长必须为 8 秒");
}

function toResult(data) {
  var status = String(data.status || "").toLowerCase();
  if (status === "completed" || status === "succeeded") {
    var outputs = [];
    var list = isArray(data.outputs) ? data.outputs : isArray(data.output) ? data.output : [];
    for (var i = 0; i < list.length; i++) if (typeof list[i] === "string" && /^https?:\/\//i.test(list[i])) outputs.push({ type: "url", url: list[i], media_type: "video" });
    if (outputs.length === 0) return failed("Atlas Cloud 返回成功，但没有视频地址", "");
    return { status: "succeeded", progress: 100, outputs: outputs };
  }
  if (status === "failed" || status === "canceled" || status === "cancelled") return failed(typeof data.error === "string" && data.error ? data.error : "Atlas Cloud 任务失败（" + status + "）", status);
  if (status === "queued" || status === "created" || status === "pending") return { status: "queued" };
  if (status === "processing" || status === "running" || status === "starting" || status === "") return { status: "running" };
  return failed("Atlas Cloud 返回未知任务状态：" + status, "");
}
function classifyOf(msg, status) {
  var s = String(msg || "").toLowerCase();
  if (/nsfw|moderation|content[ _-]?policy|violat|safety|sensitive|违规|审核|敏感/.test(s)) return "moderation";
  if (status === 402 || /insufficient|billing|balance|quota|credit|arrears|余额|额度|欠费/.test(s)) return "provider_balance";
  if (status === 429 || /rate.?limit|too many/.test(s) || status >= 500) return "retryable";
  return "terminal";
}
function failed(message, code) {
  var err = { class: classifyOf(message, 400), message: message };
  if (code) err.code = code;
  return { status: "failed", error: err };
}
function upstreamMessage(body) {
  if (!body || typeof body !== "object") return "";
  if (typeof body.msg === "string" && body.msg) return body.msg;
  if (typeof body.message === "string" && body.message) return body.message;
  var e = body.error;
  if (e && typeof e === "object" && typeof e.message === "string" && e.message) return e.message;
  if (typeof e === "string" && e) return e;
  return "";
}
function copyString(body, key, v) { if (typeof v === "string" && v !== "") body[key] = v; }
function isArray(v) { return Object.prototype.toString.call(v) === "[object Array]"; }
