export interface KeyPoolEnv {
  GEMINI_API_KEY?: string;
  GEMINI_API_KEY_2?: string;
  GEMINI_API_KEY_3?: string;
  GEMINI_API_KEY_4?: string;
  GEMINI_API_KEYS?: string;
}

export function loadGeminiApiKeys(env: KeyPoolEnv = process.env): string[] {
  const candidates: string[] = [];

  const pushUnique = (raw?: string) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    if (!candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  pushUnique(env.GEMINI_API_KEY);
  pushUnique(env.GEMINI_API_KEY_2);
  pushUnique(env.GEMINI_API_KEY_3);
  pushUnique(env.GEMINI_API_KEY_4);

  if (env.GEMINI_API_KEYS) {
    for (const part of env.GEMINI_API_KEYS.split(',')) {
      pushUnique(part);
    }
  }

  return candidates.slice(0, 4);
}

export function extractErrorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  try {
    return JSON.stringify(error ?? '');
  } catch {
    return String(error ?? '');
  }
}

export function isKeyExhaustedOrInvalidError(error: unknown): boolean {
  const raw = extractErrorText(error).toLowerCase();
  return (
    raw.includes('429') ||
    raw.includes('resource_exhausted') ||
    raw.includes('quota') ||
    raw.includes('rate_limit') ||
    raw.includes('api_key_invalid') ||
    raw.includes('permission_denied') ||
    raw.includes('403')
  );
}

export function isDeadlineOrTimeoutError(error: unknown): boolean {
  const raw = extractErrorText(error).toLowerCase();
  return (
    raw.includes('504') ||
    raw.includes('deadline_exceeded') ||
    raw.includes('deadline expired') ||
    raw.includes('abort') ||
    raw.includes('timeout') ||
    raw.includes('timed out') ||
    raw.includes('etimedout')
  );
}

export function isRetryableGeminiError(error: unknown): boolean {
  const raw = extractErrorText(error).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('econnreset') ||
    isDeadlineOrTimeoutError(error)
  );
}

export function formatGeminiError(
  error: unknown,
  keyCount = 1
): { status: number; message: string } {
  const raw = extractErrorText(error);
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      message: 'تعذر التحقق من مفتاح Gemini API. يرجى مراجعة المفاتيح في Settings > Secrets.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        keyCount > 1
          ? `تم استنفاد الحصة في جميع المفاتيح المضافة (${keyCount} مفاتيح) مؤقتاً (429). يرجى الانتظار قليلاً أو إضافة مفتاح مفعّل الفوترة من Settings > Secrets.`
          : 'تم استنفاد الحصة اليومية المجانية لمفتاح Gemini API الحالي (429). أضف مفاتيح إضافية (GEMINI_API_KEY_2 إلى GEMINI_API_KEY_4) أو مفتاحاً مفعّل الفوترة في Settings > Secrets.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: 'نموذج الذكاء الاصطناعي المطلوب غير متاح حالياً لهذا المفتاح.',
    };
  }
  if (isDeadlineOrTimeoutError(error)) {
    return {
      status: 504,
      message:
        'تأخر رد البلاط الملكي بسبب ضغط مؤقت على الخادم (504). يرجى المحاولة مرة أخرى.',
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      message:
        'يشهد البلاط الملكي (خادم الذكاء الاصطناعي) ضغطاً مؤقتاً الآن. يرجى المحاولة مرة أخرى بعد لحظات.',
    };
  }
  return {
    status: 500,
    message:
      raw && !raw.startsWith('{') && !raw.includes('ApiError:')
        ? raw
        : 'حدث خطأ مؤقت أثناء التواصل مع البلاط الملكي. حاول مرة أخرى.',
  };
}

export class GeminiKeyPool {
  private keys: string[];
  private activeIndex = 0;
  private cooldownUntilMs: number[];

  constructor(keys: string[]) {
    this.keys = keys;
    this.cooldownUntilMs = keys.map(() => 0);
  }

  get size(): number {
    return this.keys.length;
  }

  getActiveIndex(): number {
    return this.activeIndex;
  }

  async executeWithRotation<T>(
    runWithKey: (apiKey: string, keyIndex: number) => Promise<T>,
    nowMs: () => number = () => Date.now()
  ): Promise<T> {
    if (this.keys.length === 0) {
      throw new Error('مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم.');
    }

    const now = nowMs();
    const total = this.keys.length;

    // Order candidates starting from activeIndex, prioritizing keys not on cooldown
    const readyIndices: number[] = [];
    const coolingIndices: number[] = [];

    for (let offset = 0; offset < total; offset++) {
      const idx = (this.activeIndex + offset) % total;
      if (this.cooldownUntilMs[idx] <= now) {
        readyIndices.push(idx);
      } else {
        coolingIndices.push(idx);
      }
    }

    // If every key is currently cooling down, try the one whose cooldown is oldest/earliest once
    const attemptOrder =
      readyIndices.length > 0
        ? readyIndices
        : [...coolingIndices].sort((a, b) => this.cooldownUntilMs[a] - this.cooldownUntilMs[b]);

    let lastError: unknown;

    for (const idx of attemptOrder) {
      try {
        const result = await runWithKey(this.keys[idx], idx);
        this.activeIndex = idx;
        this.cooldownUntilMs[idx] = 0;
        return result;
      } catch (err) {
        lastError = err;
        if (isKeyExhaustedOrInvalidError(err)) {
          const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
          const cooldownMs =
            msg.includes('per day') || msg.includes('daily') || msg.includes('403')
              ? 15 * 60 * 1000
              : 60 * 1000;
          this.cooldownUntilMs[idx] = now + cooldownMs;
          this.activeIndex = (idx + 1) % total;
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }
}
