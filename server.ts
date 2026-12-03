import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { GeminiKeyPool, loadGeminiApiKeys } from './src/server/geminiKeyPool';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const keyPool = new GeminiKeyPool(loadGeminiApiKeys(process.env));

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 12000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();
  const keyCount = keyPool.size;

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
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
  if (lower.includes('abort') || lower.includes('timeout')) {
    return {
      status: 504,
      message: 'تأخر رد البلاط الملكي عن المدة المحددة (12 ثانية). يرجى المحاولة مرة أخرى.',
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      message: 'يشهد البلاط الملكي (خادم الذكاء الاصطناعي) ضغطاً مؤقتاً الآن. يرجى المحاولة مرة أخرى بعد لحظات.',
    };
  }
  return {
    status: 500,
    message: raw && !raw.startsWith('{') ? raw : 'حدث خطأ مؤقت أثناء التواصل مع البلاط الملكي. حاول مرة أخرى.',
  };
}

function isRetryableGeminiError(error: unknown): boolean {
  const raw = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('econnreset') ||
    raw.includes('etimedout')
  );
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableGeminiError(err)) {
        const delayMs = 500 * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';

async function generateTextWithKeyRotation<T>(
  callModel: (ai: GoogleGenAI, model: string, thinkingLevel: ThinkingLevel) => Promise<T>
): Promise<T> {
  return await keyPool.executeWithRotation(async (apiKey) => {
    const ai = createGeminiClient(apiKey);
    return await generateWithRetry(() => callModel(ai, PRIMARY_TEXT_MODEL, ThinkingLevel.LOW), 2);
  });
}

interface DiplomacyChatBody {
  kingdom: {
    id: string;
    name: string;
    rulerName: string;
    rulerTitle: string;
    personality: string;
    specialty: string;
    scarcity: string;
    militaryPower: number;
    relation: number;
    stance: string;
    treaties: {
      peace: boolean;
      trade: boolean;
      alliance: boolean;
      techShared: boolean;
    };
    techBonusName: string;
  };
  player: {
    citadelName: string;
    day: number;
    resources: {
      gold: number;
      stone: number;
      wood: number;
      iron: number;
      food: number;
    };
    wallIntegrityPct: number;
    defenseRating: number;
    soldiers: {
      spearman: number;
      archer: number;
      cavalry: number;
      engineer: number;
    };
    morale: number;
    activeWars: number;
    activeAlliances: number;
  };
  history: Array<{
    sender: 'player' | 'ruler' | 'system';
    text: string;
  }>;
  userMessage: string;
  proposedAction?: 'none' | 'peace' | 'trade' | 'alliance' | 'military_exchange' | 'gift';
  giftOffer?: {
    gold?: number;
    food?: number;
    iron?: number;
  };
}

interface StewardAdviseBody {
  day: number;
  doctrine: string;
  resources: {
    gold: number;
    stone: number;
    wood: number;
    iron: number;
    food: number;
  };
  ratesPerMin: {
    gold: number;
    stone: number;
    wood: number;
    iron: number;
    food: number;
  };
  wallIntegrityPct: number;
  defenseRating: number;
  soldiers: {
    spearman: number;
    archer: number;
    cavalry: number;
    engineer: number;
  };
  morale: number;
  incomingSiegesCount: number;
  nextEnemyPower: number;
  kingdoms: Array<{
    name: string;
    stance: string;
    relation: number;
    militaryPower: number;
  }>;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/diplomacy/chat', async (req, res) => {
    try {
      const body = req.body as DiplomacyChatBody;
      if (!body || !body.kingdom || !body.player || !body.userMessage) {
        res.status(400).json({ error: 'بيانات المحادثة الدبلوماسية غير مكتملة.' });
        return;
      }

      const { kingdom, player, history, userMessage, proposedAction = 'none', giftOffer } = body;

      const totalSoldiers =
        player.soldiers.spearman +
        player.soldiers.archer +
        player.soldiers.cavalry +
        player.soldiers.engineer;

      const recentHistory = history
        .slice(-10)
        .map((m) => {
          const role = m.sender === 'player' ? 'حاكم قلعة الصمود (اللاعب)' : m.sender === 'ruler' ? kingdom.rulerName : 'سجل البلاط';
          return `${role}: ${m.text}`;
        })
        .join('\n');

      const systemInstruction = `أنت ${kingdom.rulerName} (${kingdom.rulerTitle}) حاكم "${kingdom.name}".
شخصيتك الدبلوماسية: ${kingdom.personality}
موارد مملكتك الوفيرة: ${kingdom.specialty} | موارد مملكتك الشحيحة: ${kingdom.scarcity}
قوتك العسكرية: ${kingdom.militaryPower} | العلاقة الحالية مع اللاعب: ${kingdom.relation} من أصل (-100 إلى +100) | الموقف الحالي: ${kingdom.stance}.
المعاهدات السارية مع اللاعب الآن:
- معاهدة سلام: ${kingdom.treaties.peace ? 'نعم' : 'لا'}
- اتفاقية تجارة: ${kingdom.treaties.trade ? 'نعم' : 'لا'}
- تحالف عسكري: ${kingdom.treaties.alliance ? 'نعم' : 'لا'}
- تبادل خبرات عسكرية (${kingdom.techBonusName}): ${kingdom.treaties.techShared ? 'تم التبادل' : 'لا'}

وضع قلعة اللاعب (${player.citadelName}) في اليوم ${player.day}:
- سلامة الأسوار والتحصينات: ${player.wallIntegrityPct}% | التصنيف الدفاعي: ${player.defenseRating}
- إجمالي الجنود: ${totalSoldiers} (رماح: ${player.soldiers.spearman}، رماة: ${player.soldiers.archer}، فرسان: ${player.soldiers.cavalry}، مهندسون: ${player.soldiers.engineer})
- المعنويات: ${player.morale}%
- الخزانة والمخازن: ذهب ${Math.floor(player.resources.gold)}، غذاء ${Math.floor(player.resources.food)}، حجر ${Math.floor(player.resources.stone)}، خشب ${Math.floor(player.resources.wood)}، حديد ${Math.floor(player.resources.iron)}

قواعد التفاوض الواقعي:
1. تحدث بالعربية الفصحى المهيبة والمناسبة لملك أو حاكم واقعي في العصور الوسطى، باختصار وبلاغة (2 إلى 4 جمل).
2. استند في حكمك إلى الأرقام الواقعية: إذا كانت أسوار اللاعب ضعيفة أو جيشه قليلاً، فالأقوياء قد يطالبون بجزية أو ضمانات؛ وإذا كانت قلعته حصينة، يحترمونه كـندٍّ قوي.
3. إذا قدم اللاعب مقترحاً رسمياً (${proposedAction}) أو هدية (${JSON.stringify(giftOffer ?? {})}):
   - معاهدة سلام (peace): اقبل إذا كانت العلاقة >= -25 أو إذا قدم عرضاً مقنعاً أو قوة عسكرية رادعة؛ وإلا اطلب جزية (counter_offer) من الذهب أو الغذاء (خصوصاً الموارد الشحيحة لديك) أو ارفض إذا كان عداءك شديداً.
   - اتفاقية تجارة (trade): اقبل إذا لم تكن في حالة حرب وكانت العلاقة >= -10، خصوصاً إذا امتلك اللاعب موارد تحتاجها مملكتك.
   - تحالف استراتيجي (alliance): يتطلب علاقة >= 45 ومعاهدة سلام مسبقة أو ثقة عالية وقوة محترمة.
   - تبادل خبرات عسكرية (military_exchange): يتطلب تحالفاً أو علاقة >= 55 وتقديراً عسكرياً متبادلاً.
4. يجب أن تعكس حقول JSON القرار الدبلوماسي بدقة واتساق مع ردك النصي.`;

      const prompt = `سجل المحادثة السابق:\n${recentHistory || 'لا يوجد حديث سابق.'}\n\nالخطاب الجديد من حاكم ${player.citadelName}:\n"${userMessage}"\nالإجراء الرسمي المرفق: ${proposedAction}${giftOffer ? ` | الهدية المعروضة: ${JSON.stringify(giftOffer)}` : ''}`;

      const response = await generateTextWithKeyRotation((ai, model, thinkingLevel) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            abortSignal: AbortSignal.timeout(12000),
            systemInstruction,
            thinkingConfig: { thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: {
                  type: Type.STRING,
                  description: 'رد الملك أو الحاكم بالعربية الفصحى المهيبة (2-4 جمل).',
                },
                relationDelta: {
                  type: Type.INTEGER,
                  description: 'التغير في العلاقة من -20 إلى +25 بناءً على الحوار والاحترام والمنفعة.',
                },
                mood: {
                  type: Type.STRING,
                  description: 'واحد من: hostile, suspicious, neutral, cordial, allied',
                },
                treatyDecision: {
                  type: Type.STRING,
                  description: 'واحد من: none, accepted, rejected, counter_offer',
                },
                treatyType: {
                  type: Type.STRING,
                  description: 'واحد من: none, peace, trade, alliance, military_exchange',
                },
                counterDemandGold: {
                  type: Type.INTEGER,
                  description: 'مبلغ الذهب المطلوب في حال counter_offer، وإلا 0.',
                },
                counterDemandFood: {
                  type: Type.INTEGER,
                  description: 'كمية الغذاء المطلوبة في حال counter_offer، وإلا 0.',
                },
                stewardNote: {
                  type: Type.STRING,
                  description: 'ملاحظة دبلوماسية موجزة من جملة واحدة تلخص موقف الملك للاعب.',
                },
              },
              required: [
                'reply',
                'relationDelta',
                'mood',
                'treatyDecision',
                'treatyType',
                'counterDemandGold',
                'counterDemandFood',
                'stewardNote',
              ],
            },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'لم يصدر رد من البلاط الملكي.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error) {
      const formatted = formatGeminiError(error);
      if (formatted.status === 500) {
        console.error('Diplomacy API error:', error);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/steward/advise', async (req, res) => {
    try {
      const body = req.body as StewardAdviseBody;
      if (!body || !body.resources || !body.soldiers) {
        res.status(400).json({ error: 'بيانات القلعة غير مكتملة لتحليل المستشار.' });
        return;
      }

      const prompt = `حلل وضع القلعة التالي وقدّم 3 توصيات استراتيجية دقيقة وفورية:
اليوم: ${body.day} | عقيدة الذكاء الاصطناعي الحالية: ${body.doctrine}
الموارد: ذهب ${Math.floor(body.resources.gold)} (${body.ratesPerMin.gold >= 0 ? '+' : ''}${body.ratesPerMin.gold}/د)، حجر ${Math.floor(body.resources.stone)}، خشب ${Math.floor(body.resources.wood)}، حديد ${Math.floor(body.resources.iron)}، غذاء ${Math.floor(body.resources.food)} (${body.ratesPerMin.food >= 0 ? '+' : ''}${body.ratesPerMin.food}/د)
سلامة الأسوار: ${body.wallIntegrityPct}% | القوة الدفاعية: ${body.defenseRating} | المعنويات: ${body.morale}%
الجيش: رماح ${body.soldiers.spearman}، رماة ${body.soldiers.archer}، فرسان ${body.soldiers.cavalry}، مهندسون ${body.soldiers.engineer}
التهديدات القادمة على الخريطة: ${body.incomingSiegesCount} جيش قادم بقوة تقديرية ${body.nextEnemyPower}
الممالك المجاورة: ${body.kingdoms.map((k) => `${k.name} (${k.stance}, علاقة ${k.relation}, قوة ${k.militaryPower})`).join(' | ')}`;

      const response = await generateTextWithKeyRotation((ai, model, thinkingLevel) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            abortSignal: AbortSignal.timeout(12000),
            systemInstruction:
              'أنت كبير المستشارين العسكريين ومهندس الحصون في قلعة عربية تاريخية في المرحلة الأولى (المعسكر المحصّن 20×20). المباني المفتوحة حالياً فقط هي: الحقول، المحجر، معسكر الأخشاب، السوق، الثكنات، السور، والبوابة. يُمنع اقتراح أي مبنى غير مفتوح مثل برج الرماة أو المنجنيق أو قدر الزيت أو المسبك. قدّم تحليلاً واقعياً ومختصراً مع 3 إجراءات قابلة للتنفيذ فوراً.',
            thinkingConfig: { thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description: 'تقييم استراتيجي موجز من جملتين لوضع القلعة والتهديدات.',
                },
                recommendations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING, description: 'عنوان قصير للتوصية بالعربية' },
                      reason: { type: Type.STRING, description: 'السبب الواقعي بالأرقام من جملة واحدة' },
                      actionType: {
                        type: Type.STRING,
                        description:
                          'واحد فقط من: train_archers, train_spearmen, upgrade_walls, build_farm, repair_walls',
                      },
                    },
                    required: ['title', 'reason', 'actionType'],
                  },
                },
              },
              required: ['summary', 'recommendations'],
            },
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'لم يصدر تحليل من المستشار العسكري.' });
        return;
      }

      res.json(JSON.parse(rawText));
    } catch (error) {
      const formatted = formatGeminiError(error);
      if (formatted.status === 500) {
        console.error('Steward API error:', error);
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
