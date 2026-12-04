export const MISSING_KEY = "未配置 API Key，请先在设置中填写";

export function userFacingMessage(error) {
  const code = typeof error === "string" ? error : error?.code;
  if (code === "invalidKey") return "API Key 无效，请核对是否完整复制了 Google AI Studio 密钥";
  if (code === "regionBlocked") return "当前代理节点地区不被 Gemini 支持，请切美区或日区节点";
  if (code === "rateLimited") return "免费额度暂时限流，稍后自动恢复";
  if (code === "network") {
    const detail = error?.detail || "";
    return detail ? `网络连接失败：${detail}` : "网络不太稳定，翻译没成功";
  }
  if (code === "rejected") {
    const detail = error?.detail || "";
    const status = error?.status ?? "";
    return detail ? `接口拒绝（HTTP ${status}）：${detail}` : `接口拒绝（HTTP ${status}），请检查模型名与 Key`;
  }
  return "这条暂时没翻译成，请稍后再试";
}
