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

export function isKeyExhaustedOrInvalidError(error: unknown): boolean {
  const raw = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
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
