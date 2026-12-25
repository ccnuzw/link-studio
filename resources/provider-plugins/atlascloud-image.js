/**
 * Atlas Cloud 图片插件（内置，契约 v1）。
 *
 * 对接 Atlas Cloud 的媒体生成接口（渠道 base_url 填 https://api.atlascloud.ai，不带路径）：
 *   - 提交：POST /api/v1/model/generateImage，body 为 { model, prompt, ...模型参数 }
 *   - 轮询：GET  /api/v1/model/prediction/{id}
 * 响应外层是 { code, message, data }，data 里是 { id, status, outputs[], error }。
 * 鉴权：bearer，渠道 Key 由宿主按 Authorization: Bearer 注入。
 */
module.exports = {
  meta: {
    apiVersion: 1,
    key: "atlascloud-image",
    name: "Atlas Cloud · 图片",
    version: "1.0.0",
    vendor: "atlascloud",
    description: "Atlas Cloud 图片生成：文生图、图片编辑（异步提交 + 轮询）",
    auth: { type: "bearer" },
    endpoints: { image: { mode: "async", method: "POST", path: "/api/v1/model/generateImage" } },
    poll: { firstDelay: 3, interval: 3, maxInterval: 10, jitter: 0.2 },
  },
  buildSubmitRequest: function (ctx) {
    var input = ctx.input || {};
    var body = { model: ctx.model.upstreamModel };
    if (typeof input.prompt === "string" && input.prompt !== "") body.prompt = input.prompt;
    copyString(body, "size", input.size);
    copyString(body, "aspect_ratio", input.aspect_ratio);
    copyString(body, "resolution", input.resolution);
    copyString(body, "output_format", input.output_format);
    if (typeof input.seed === "number") body.seed = input.seed;
    var n = input.n !== undefined ? input.n : input.count;
    if (typeof n === "number" && n > 0) body.num_images = Math.floor(n);
    var images = isArray(input.images) ? input.images : [];
    if (images.length > 0) {
      if (ctx.model.upstreamModel !== "openai/gpt-image-2/edit")
        throw new Error("Atlas Cloud 当前仅为 openai/gpt-image-2/edit 验证了 images 编辑参数映射");
      if (images.length > 10) throw new Error("openai/gpt-image-2/edit 最多支持 10 张输入图片");
      var refs = [];
      for (var i = 0; i < images.length; i++) refs.push({ __fileRef: images[i], as: "url" });
      body.images = refs;
    }
    return { method: "POST", path: "/api/v1/model/generateImage", json: body, timeout: 60 };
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
  buildQueryRequest: function (ctx) {
    return { method: "GET", path: "/api/v1/model/prediction/" + encodeURIComponent(ctx.task.providerTaskId), timeout: 30 };
  },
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
function toResult(data) {
  var status = String(data.status || "").toLowerCase();
  if (status === "completed" || status === "succeeded") {
    var outputs = [];
    var list = isArray(data.outputs) ? data.outputs : isArray(data.output) ? data.output : [];
    for (var i = 0; i < list.length; i++) if (typeof list[i] === "string" && /^https?:\/\//i.test(list[i])) outputs.push({ type: "url", url: list[i], media_type: "image" });
    if (outputs.length === 0) return failed("Atlas Cloud 返回成功，但没有图片地址", "");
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
