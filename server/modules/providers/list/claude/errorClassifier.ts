/**
 * 把 provider 抛出的原始报错翻译成张凯能直接行动的人话。
 *
 * 背景（2026-12-09 断线事故）：MiniMax 额度耗尽后聊天只是"没反应"，
 * 原始报错要么不显示要么是一串英文 JSON——用户不知道发生了什么、
 * 也不知道下一步做什么。这里按特征分类，每类给出：发生了什么 +
 * 怎么自救。
 */

export type ProviderErrorKind =
  | 'quota'
  | 'auth'
  | 'rate_limit'
  | 'model_not_found'
  | 'context_too_long'
  | 'network'
  | 'unknown';

export type ClassifiedProviderError = {
  kind: ProviderErrorKind;
  /** 已经是可以直接给用户看的多行文案：发生了什么 + 自救步骤。 */
  userMessage: string;
};

const RULES: Array<{ kind: ProviderErrorKind; pattern: RegExp }> = [
  // 余额/欠费。MiniMax/DeepSeek/GLM 的 402 与中文文案都覆盖。
  { kind: 'quota', pattern: /\b402\b|quota|insufficient\s+balance|billing|arrears|欠费|余额不足|额度/i },
  // 鉴权：key 失效/填错。
  { kind: 'auth', pattern: /\b40[13]\b|unauthorized|invalid\s+api\s*key|authentication|api\s*key\s+invalid/i },
  // 限流：等一会就好。
  { kind: 'rate_limit', pattern: /\b429\b|rate.?limit|too\s+many\s+requests/i },
  // 模型名不被当前端点认识（GLM 线遇到 MiniMax 模型名报 1211）。
  { kind: 'model_not_found', pattern: /\b1211\b|model\s+not\s+(?:found|exist)|unknown\s+model|模型不存在|does\s+not\s+exist/i },
  // 会话太肥：上下文超限，换模型救不了，只能翻新。
  { kind: 'context_too_long', pattern: /prompt\s+is\s+too\s+long|context\s+(?:length|window)|too\s+long|maximum\s+context|exceeds?\s+the\s+context/i },
  // 网络/端点连不上。
  { kind: 'network', pattern: /timeout|timed?\s+out|econnrefused|enotfound|econnreset|network|fetch\s+failed|socket\s+hang\s+up|502|503|504/i },
];

const ADVICE: Record<ProviderErrorKind, string> = {
  quota: '这条线的额度/余额用完了，等充值期间可以先用别的线。\n自救：点左下角的模型选择器 → 换一个 GLM 或 DeepSeek 的模型 → 重发你刚才的话。',
  auth: '这家的 API 钥匙没通过验证（可能过期或填错）。\n自救：换一个模型先用着；有空时检查 data/ 目录里对应厂商的 key 文件。',
  rate_limit: '请求太密，被限流了。等半分钟到一分钟再重发即可，不用换任何东西。',
  model_not_found: '当前线路不认识这个模型名（跨厂商混配了）。\n自救：点左下角模型选择器 → 选当前厂商自己的模型 → 重发。',
  context_too_long: '这个对话太长了，AI 的记忆装不下了——换模型也救不了。\n自救：点左侧栏的「新建对话」开个新会话；需要旧内容时让 AI 在旧会话里把要点整理出来再搬过去。',
  network: '连不上模型服务（网络或服务端问题）。\n自救：先重发一次；还不行就换一条线试试；都不行是网络本身断了。',
  unknown: '',
};

const TITLE: Record<ProviderErrorKind, string> = {
  quota: '额度用完',
  auth: '钥匙无效',
  rate_limit: '被限流',
  model_not_found: '模型名不被识别',
  context_too_long: '对话太长',
  network: '网络连不上',
  unknown: '出错了',
};

export function classifyProviderError(rawMessage: string): ClassifiedProviderError {
  const text = String(rawMessage || '');
  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      const advice = ADVICE[rule.kind];
      const userMessage = advice
        ? `【${TITLE[rule.kind]}】${advice}\n（原始报错：${text.slice(0, 300)}）`
        : text;
      return { kind: rule.kind, userMessage };
    }
  }
  return { kind: 'unknown', userMessage: text };
}
