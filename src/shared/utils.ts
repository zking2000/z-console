export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://api.openai.com/v1';
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed.replace(/\/chat\/completions$/i, '');
  }
  return trimmed;
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const clean = normalizeBaseUrl(baseUrl);
  return `${clean}/chat/completions`;
}

export function buildModelsUrl(baseUrl: string): string {
  const clean = normalizeBaseUrl(baseUrl);
  return `${clean}/models`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function deriveThreadTitle(content: string, imageCount: number): string {
  const cleaned = content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned) {
    return cleaned.length > 42 ? `${cleaned.slice(0, 42)}…` : cleaned;
  }
  if (imageCount > 0) {
    return imageCount === 1 ? '截图分析对话' : `${imageCount} 张截图分析`;
  }
  return '新对话';
}

export function safeJsonParse<T = Record<string, unknown>>(
  raw: string,
  fallback?: T,
): T | undefined {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const min = Math.floor(diff / 60_000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} 天前`;
  const d = new Date(timestamp);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function shortenHomePath(filePath: string, homeDir: string): string {
  if (!filePath) return '';
  if (homeDir && filePath.startsWith(homeDir)) {
    return `~${filePath.slice(homeDir.length)}`;
  }
  return filePath;
}
