import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export interface WorkoutAssistantInput {
  goal: string;
  experienceLevel: string;
  daysPerWeek: number;
  sessionDurationMinutes: number;
  equipment: string;
  focusAreas?: string;
  injuriesOrConstraints?: string;
  memberContext?: {
    fullName: string;
    age: number;
    gender: string;
    latestWeightKg?: number;
    latestBmi?: number;
    latestBodyFatPct?: number | null;
  } | null;
}

export interface GeneratedWorkoutPlan {
  programName: string;
  summary: string;
  weeklySplit: Array<{
    dayOfWeek: string;
    title: string;
    durationMinutes: number;
    focus: string;
    exercises: Array<{
      name: string;
      sets: string;
      reps: string;
      rest: string;
      notes: string;
    }>;
  }>;
  progressionTips: string[];
  recoveryGuidance: string;
}

export async function generateAiWorkoutPlan(
  input: WorkoutAssistantInput
): Promise<GeneratedWorkoutPlan> {
  const ai = getGeminiClient();

  const memberLine = input.memberContext
    ? `Athlete: ${input.memberContext.fullName}, Age ${input.memberContext.age}, ${input.memberContext.gender}${
        input.memberContext.latestWeightKg
          ? `, ${input.memberContext.latestWeightKg} kg`
          : ''
      }${input.memberContext.latestBmi ? `, BMI ${input.memberContext.latestBmi}` : ''}${
        input.memberContext.latestBodyFatPct
          ? `, BF ${input.memberContext.latestBodyFatPct}%`
          : ''
      }.`
    : 'Athlete: General gym member.';

  const prompt = [
    memberLine,
    `Goal: ${input.goal} | Level: ${input.experienceLevel} | Split: ${input.daysPerWeek} days/wk | Session: ${input.sessionDurationMinutes} min`,
    `Equipment: ${input.equipment}`,
    input.focusAreas ? `Focus: ${input.focusAreas}` : '',
    input.injuriesOrConstraints ? `Avoid / Adapt for: ${input.injuriesOrConstraints}` : '',
    `Return exactly ${input.daysPerWeek} training days (standard weekdays) with 4-5 exercises per day.`,
    'Keep every field crisp and concise: summary max 2 short sentences, each exercise note max 7 words, 3 short progression tips, recoveryGuidance max 2 short sentences.',
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      programName: { type: Type.STRING },
      summary: { type: Type.STRING },
      weeklySplit: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            dayOfWeek: { type: Type.STRING },
            title: { type: Type.STRING },
            durationMinutes: { type: Type.INTEGER },
            focus: { type: Type.STRING },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  sets: { type: Type.STRING },
                  reps: { type: Type.STRING },
                  rest: { type: Type.STRING },
                  notes: { type: Type.STRING },
                },
                required: ['name', 'sets', 'reps', 'rest', 'notes'],
              },
            },
          },
          required: ['dayOfWeek', 'title', 'durationMinutes', 'focus', 'exercises'],
        },
      },
      progressionTips: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      recoveryGuidance: { type: Type.STRING },
    },
    required: ['programName', 'summary', 'weeklySplit', 'progressionTips', 'recoveryGuidance'],
  };

  const candidates: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  ];

  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: prompt,
        config: {
          thinkingConfig: {
            thinkingLevel: candidate.thinkingLevel,
          },
          systemInstruction:
            'You are an NSCA-certified strength coach at IRONCORE Athletics. Produce safe, practical, concise workout JSON.',
          responseMimeType: 'application/json',
          responseSchema,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('The AI coach returned an empty response. Please try again.');
      }

      return JSON.parse(rawText) as GeneratedWorkoutPlan;
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('500') ||
        msg.includes('DEADLINE_EXCEEDED');

      if (isTransient && i < candidates.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        continue;
      }
      break;
    }
  }

  console.error('Gemini workout assistant error:', lastError);
  const msg = lastError instanceof Error ? lastError.message : 'AI workout generation failed.';
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    throw new Error(
      'Gemini API key error. Please verify your GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    throw new Error(
      'AI request quota reached. Please wait a moment or check your billing plan in Settings > Secrets.'
    );
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
    throw new Error(
      'The AI service is temporarily experiencing high demand. Please try again in a few seconds.'
    );
  }
  throw new Error('Unable to generate the workout program right now. Please try again.');
}

export interface FitnessChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface FitnessChatInput {
  messages: FitnessChatTurn[];
  memberContext?: {
    fullName: string;
    age: number;
    gender: string;
    latestWeightKg?: number;
    latestBmi?: number;
    latestBodyFatPct?: number | null;
  } | null;
}

export async function chatWithFitnessCoach(input: FitnessChatInput): Promise<string> {
  const ai = getGeminiClient();
  const turns = input.messages.filter((m) => m.text.trim().length > 0);
  if (turns.length === 0) {
    throw new Error('Please enter a message for the AI coach.');
  }

  const latest = turns[turns.length - 1];
  if (latest.role !== 'user') {
    throw new Error('The latest message must be from the user.');
  }

  const history = turns.slice(0, -1).map((t) => ({
    role: t.role,
    parts: [{ text: t.text }],
  }));

  const profileNote = input.memberContext
    ? `Active athlete profile: ${input.memberContext.fullName}, age ${input.memberContext.age}, ${input.memberContext.gender}${
        input.memberContext.latestWeightKg ? `, weight ${input.memberContext.latestWeightKg} kg` : ''
      }${input.memberContext.latestBmi ? `, BMI ${input.memberContext.latestBmi}` : ''}${
        input.memberContext.latestBodyFatPct ? `, body fat ${input.memberContext.latestBodyFatPct}%` : ''
      }. Tailor advice to this profile when relevant.`
    : 'No specific member profile is linked; provide general gym coaching advice.';

  const systemInstruction = [
    'You are the IRONCORE Athletics AI Fitness Coach — an NSCA-certified strength, hypertrophy, fat-loss, mobility, and nutrition advisor.',
    profileNote,
    'Give clear, practical, injury-safe answers using concise bullet points or short paragraphs. Use metric units (kg, cm, kcal) and practical Indian or everyday meal examples when nutrition is asked. Never give medical diagnoses; advise consulting a doctor for acute injuries.',
  ].join(' ');

  const candidates: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  ];

  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const chat = ai.chats.create({
        model: candidate.model,
        history,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: candidate.thinkingLevel,
          },
        },
      });
      const response = await chat.sendMessage({ message: latest.text });
      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('The AI coach returned an empty reply. Please try again.');
      }
      return text;
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('500') ||
        msg.includes('DEADLINE_EXCEEDED');
      if (isTransient && i < candidates.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        continue;
      }
      break;
    }
  }

  console.error('Gemini fitness chat error:', lastError);
  const msg = lastError instanceof Error ? lastError.message : 'AI chat failed.';
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    throw new Error('Gemini API key error. Please verify your GEMINI_API_KEY in Settings > Secrets.');
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    throw new Error('AI request quota reached. Please wait a moment or check Settings > Secrets.');
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
    throw new Error('The AI coach is briefly busy. Please send your message again in a few seconds.');
  }
  throw new Error('Unable to reach the AI Fitness Coach right now. Please try again.');
}
