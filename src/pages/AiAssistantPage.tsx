import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Bot,
  Check,
  Clock,
  Dumbbell,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type { GeneratedWorkoutPlan, Member } from '../types/gym';

interface AiAssistantPageProps {
  canSelectAnyMember: boolean;
  defaultMemberId?: number | null;
  onWorkoutSaved: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const GOAL_OPTIONS = [
  'Hypertrophy & Muscle Gain',
  'Fat Loss & Conditioning',
  'Strength & Powerlifting',
  'Athletic Performance',
  'Mobility & Core Stability',
];

const EQUIPMENT_OPTIONS = [
  'Full Commercial Gym (Barbells, Dumbbells, Cables, Machines)',
  'Free Weights Only (Barbells, Dumbbells, Bench, Pull-up Bar)',
  'Dumbbells & Resistance Bands',
  'Bodyweight & Functional Turf',
];

const CHAT_STARTER_PROMPTS = [
  'Suggest a 120g protein Indian vegetarian daily meal plan for lean muscle gain.',
  'How should I combine strength training and cardio for steady fat loss?',
  'Give me a 10-minute shoulder and hip warmup before heavy lifting.',
  'My knees ache during back squats — what safe leg alternatives should I do?',
];

export function AiAssistantPage({
  canSelectAnyMember,
  defaultMemberId,
  onWorkoutSaved,
}: AiAssistantPageProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'generator'>('chat');
  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState<number>(defaultMemberId || 0);

  // Workout Generator state
  const [goal, setGoal] = useState<string>(GOAL_OPTIONS[0]);
  const [experienceLevel, setExperienceLevel] = useState<
    'Beginner' | 'Intermediate' | 'Advanced'
  >('Intermediate');
  const [daysPerWeek, setDaysPerWeek] = useState<number>(4);
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState<number>(60);
  const [equipment, setEquipment] = useState<string>(EQUIPMENT_OPTIONS[0]);
  const [focusAreas, setFocusAreas] = useState<string>('');
  const [injuriesOrConstraints, setInjuriesOrConstraints] = useState<string>('');

  const [generating, setGenerating] = useState(false);
  const [plan, setPlan] = useState<GeneratedWorkoutPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingDayIdx, setSavingDayIdx] = useState<number | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [savedIndices, setSavedIndices] = useState<number[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Multi-Turn Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'Welcome to IRONCORE AI Coach. Ask me anything about workout splits, exercise form, fat loss, recovery, or high-protein Indian meal planning — I remember our full conversation and adapt to the selected member profile.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      chatAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading]);

  useEffect(() => {
    let active = true;
    const loadMembers = async () => {
      if (!canSelectAnyMember) return;
      try {
        const list = await api.getMembers();
        if (!active) return;
        setMembers(list);
        if (!memberId && list.length > 0) {
          setMemberId(list[0].id);
        }
      } catch {
        // non-blocking
      }
    };
    void loadMembers();
    return () => {
      active = false;
    };
  }, [canSelectAnyMember, memberId]);

  const handleSendChatMessage = async (rawText?: string) => {
    const text = (rawText ?? chatInput).trim();
    if (!text || chatLoading) return;

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatInput('');
    setChatError(null);
    setChatLoading(true);

    // Exclude static welcome greeting when sending API history so history always starts with a user turn.
    const apiMessages = nextHistory
      .filter((m) => m.id !== 'welcome')
      .slice(-24)
      .map((m) => ({ role: m.role, text: m.text }));

    try {
      const res = await api.chatWithAiCoach(
        {
          memberId: memberId || defaultMemberId || null,
          messages: apiMessages,
        },
        controller.signal
      );
      if (chatAbortRef.current !== controller) return;
      setChatMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: res.reply,
        },
      ]);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setChatError(
        err instanceof Error ? err.message : 'Unable to get a response right now. Please try again.'
      );
    } finally {
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
        setChatLoading(false);
      }
    }
  };

  const handleResetChat = () => {
    chatAbortRef.current?.abort();
    setChatLoading(false);
    setChatError(null);
    setChatMessages([
      {
        id: 'welcome',
        role: 'model',
        text: 'Chat cleared. What fitness, training, or nutrition goal would you like to work on next?',
      },
    ]);
  };

  const handleCancelGenerate = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setGenerating(false);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setGenerating(true);
    setError(null);
    setNotice(null);
    setSavedIndices([]);
    try {
      const result = await api.generateAiWorkout(
        {
          memberId: memberId || defaultMemberId || null,
          goal,
          experienceLevel,
          daysPerWeek,
          sessionDurationMinutes,
          equipment,
          focusAreas: focusAreas.trim() || undefined,
          injuriesOrConstraints: injuriesOrConstraints.trim() || undefined,
        },
        controller.signal
      );
      if (abortControllerRef.current !== controller) return;
      setPlan(result);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate workout program right now. Please try again.'
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setGenerating(false);
      }
    }
  };

  const targetMemberId = memberId || defaultMemberId || 0;

  const handleSaveDay = async (dayIdx: number) => {
    if (!plan || !targetMemberId) {
      setError('Select a member first to save workouts into the Workout Planner.');
      return;
    }
    const splitDay = plan.weeklySplit[dayIdx];
    if (!splitDay) return;
    setSavingDayIdx(dayIdx);
    setError(null);
    try {
      await api.createWorkout({
        memberId: targetMemberId,
        title: `${plan.programName}: ${splitDay.title}`,
        goal,
        difficulty: experienceLevel,
        dayOfWeek: splitDay.dayOfWeek,
        durationMinutes: splitDay.durationMinutes || sessionDurationMinutes,
        notes: `${splitDay.focus}. ${plan.recoveryGuidance}`,
        exercises: splitDay.exercises,
      });
      setSavedIndices((prev) => (prev.includes(dayIdx) ? prev : [...prev, dayIdx]));
      setNotice(`Saved "${splitDay.title}" (${splitDay.dayOfWeek}) to the Workout Planner.`);
      onWorkoutSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save workout day.');
    } finally {
      setSavingDayIdx(null);
    }
  };

  const handleSaveFullProgram = async () => {
    if (!plan || !targetMemberId) {
      setError('Select a member first to assign the full generated program.');
      return;
    }
    setSavingAll(true);
    setError(null);
    try {
      const unsavedDays = plan.weeklySplit.filter((_, idx) => !savedIndices.includes(idx));
      await Promise.all(
        unsavedDays.map((splitDay) =>
          api.createWorkout({
            memberId: targetMemberId,
            title: `${plan.programName}: ${splitDay.title}`,
            goal,
            difficulty: experienceLevel,
            dayOfWeek: splitDay.dayOfWeek,
            durationMinutes: splitDay.durationMinutes || sessionDurationMinutes,
            notes: `${splitDay.focus}. ${plan.recoveryGuidance}`,
            exercises: splitDay.exercises,
          })
        )
      );
      setSavedIndices(plan.weeklySplit.map((_, idx) => idx));
      setNotice(
        `Saved all ${plan.weeklySplit.length} training days of "${plan.programName}" to the Workout Planner.`
      );
      onWorkoutSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save full program.');
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
            AI Fitness Coach
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Chat interactively about workouts and nutrition, or generate a full weekly training split ready to save to the Workout Planner.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#121316] border border-[#23252C] self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'chat'
                ? 'bg-[#B8FF2C] text-[#09090B] font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Fitness Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('generator')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'generator'
                ? 'bg-[#B8FF2C] text-[#09090B] font-semibold'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Workout Split Builder</span>
          </button>
        </div>
      </div>

      {/* TAB 1: Multi-Turn Fitness Chatbot */}
      {activeTab === 'chat' && (
        <div className="rounded-xl bg-[#121316] border border-[#23252C] overflow-hidden flex flex-col h-[calc(100vh-230px)] min-h-[500px] max-h-[760px]">
          {/* Chat Top Bar */}
          <div className="px-5 py-3.5 border-b border-[#23252C] flex flex-wrap items-center justify-between gap-3 bg-[#0E0F13]">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[#1B2113] border border-[#B8FF2C]/30 flex items-center justify-center text-[#B8FF2C]">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">IRONCORE Coaching Thread</p>
                <p className="text-[11px] text-zinc-500">
                  Multi-turn memory enabled · Biometric context synced
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {canSelectAnyMember && members.length > 0 && (
                <select
                  aria-label="Member context for AI chat"
                  value={memberId}
                  onChange={(e) => setMemberId(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-lg bg-[#121316] border border-[#262830] text-xs text-zinc-200 focus:outline-none focus:border-[#B8FF2C]"
                >
                  <option value={0}>General Advice (No member)</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      Context: {m.fullName} ({m.memberCode})
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleResetChat}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#2A2D37] text-xs text-zinc-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>New Chat</span>
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {chatMessages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  <div
                    className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      isUser
                        ? 'bg-[#B8FF2C] text-[#09090B]'
                        : 'bg-[#18191E] border border-[#2A2D37] text-[#B8FF2C]'
                    }`}
                  >
                    {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                  </div>
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#1C2312] border border-[#B8FF2C]/30 text-zinc-100'
                        : 'bg-[#0B0C0E] border border-[#23252C] text-zinc-200'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}

            {chatLoading && (
              <div className="flex items-start gap-3">
                <div className="h-7 w-7 rounded-lg bg-[#18191E] border border-[#2A2D37] text-[#B8FF2C] flex items-center justify-center shrink-0">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="rounded-xl px-4 py-3 bg-[#0B0C0E] border border-[#23252C] text-xs text-zinc-400 inline-flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 text-[#B8FF2C] animate-spin" />
                  <span>Thinking through your coaching response...</span>
                </div>
              </div>
            )}

            {chatError && (
              <div className="px-4 py-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">
                {chatError}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Starter Prompts (when only welcome message is present) */}
          {chatMessages.length <= 1 && !chatLoading && (
            <div className="px-5 pb-3 flex flex-wrap gap-2">
              {CHAT_STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSendChatMessage(prompt)}
                  className="text-left px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#222530] border border-[#262830] text-xs text-zinc-300 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendChatMessage();
            }}
            className="p-4 border-t border-[#23252C] bg-[#0E0F13] flex items-end gap-2.5"
          >
            <textarea
              rows={2}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendChatMessage();
                }
              }}
              placeholder="Ask about exercises, macros, Indian meal prep, progressive overload, or recovery..."
              className="flex-1 resize-none px-3.5 py-2.5 rounded-lg bg-[#121316] border border-[#262830] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B8FF2C]"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-50 shrink-0"
            >
              {chatLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: Structured Workout Split Builder */}
      {activeTab === 'generator' && (
        <>
          {notice && (
            <div className="px-4 py-3 rounded-lg bg-[#161A12] border border-[#B8FF2C]/30 text-xs text-[#D5FF7C] flex items-center justify-between gap-3">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-zinc-400 hover:text-white"
                aria-label="Dismiss message"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {error && (
            <div className="px-4 py-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Input Form */}
            <form
              onSubmit={handleGenerate}
              className="lg:col-span-5 p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-4"
            >
              <div className="pb-3 border-b border-[#23252C] flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#B8FF2C]" />
                <h2 className="text-sm font-semibold text-white">Program Parameters</h2>
              </div>

              {canSelectAnyMember && members.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Target Athlete (Loads Latest BMI & Age)
                  </label>
                  <select
                    value={memberId}
                    onChange={(e) => setMemberId(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value={0}>General Template (No member linked)</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.memberCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Primary Training Goal
                </label>
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  {GOAL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Experience</label>
                  <select
                    value={experienceLevel}
                    onChange={(e) =>
                      setExperienceLevel(
                        e.target.value as 'Beginner' | 'Intermediate' | 'Advanced'
                      )
                    }
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Days / Wk</label>
                  <select
                    value={daysPerWeek}
                    onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    {[2, 3, 4, 5, 6].map((d) => (
                      <option key={d} value={d}>
                        {d} days
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Minutes</label>
                  <select
                    value={sessionDurationMinutes}
                    onChange={(e) => setSessionDurationMinutes(Number(e.target.value))}
                    className="w-full px-2.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-xs font-mono text-white focus:outline-none focus:border-[#B8FF2C]"
                  >
                    {[30, 45, 60, 75, 90].map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Available Equipment
                </label>
                <select
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  {EQUIPMENT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Focus Areas (Optional)
                </label>
                <input
                  type="text"
                  value={focusAreas}
                  onChange={(e) => setFocusAreas(e.target.value)}
                  placeholder="e.g., Posterior chain, upper back, core conditioning"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Injuries or Mobility Constraints (Optional)
                </label>
                <input
                  type="text"
                  value={injuriesOrConstraints}
                  onChange={(e) => setInjuriesOrConstraints(e.target.value)}
                  placeholder="e.g., Avoid heavy overhead press, knee-friendly squats"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
                />
              </div>

              <button
                type="submit"
                disabled={generating}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-60 transition-colors"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Building Training Split...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Generate Workout Program</span>
                  </>
                )}
              </button>
            </form>

            {/* Right: Generated Program Output */}
            <div className="lg:col-span-7 space-y-5">
              {!plan && !generating && (
                <div className="p-12 rounded-xl bg-[#121316] border border-[#23252C] text-center">
                  <Dumbbell className="h-9 w-9 text-zinc-600 mx-auto mb-3" />
                  <h2 className="text-base font-semibold text-zinc-200">
                    Ready to Design a Periodized Program
                  </h2>
                  <p className="text-xs text-zinc-500 mt-1.5 max-w-md mx-auto">
                    Configure an athlete&apos;s goal, schedule, and equipment on the left. IRONCORE will produce a structured multi-day workout split you can save directly to their schedule.
                  </p>
                </div>
              )}

              {generating && (
                <div className="space-y-4">
                  <div className="p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Loader2 className="h-5 w-5 text-[#B8FF2C] animate-spin shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Building {daysPerWeek}-Day {goal} Program...
                          </p>
                          <p className="text-xs text-zinc-500">
                            Structuring exercises, sets, reps, and recovery guidance.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelGenerate}
                        className="px-3 py-1.5 rounded-lg border border-[#2A2D37] text-xs font-medium text-zinc-300 hover:bg-[#1B1D24] hover:text-white shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="space-y-2 pt-2">
                      <div className="h-3.5 w-2/3 rounded bg-[#1E2028] animate-pulse" />
                      <div className="h-3 w-full rounded bg-[#1A1C23] animate-pulse" />
                    </div>
                  </div>

                  {Array.from({ length: Math.min(daysPerWeek, 3) }).map((_, idx) => (
                    <div
                      key={idx}
                      className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-3"
                    >
                      <div className="flex items-center justify-between pb-3 border-b border-[#1E2028]">
                        <div className="space-y-2">
                          <div className="h-3 w-24 rounded bg-[#1F2418] animate-pulse" />
                          <div className="h-4 w-44 rounded bg-[#1E2028] animate-pulse" />
                        </div>
                        <div className="h-7 w-24 rounded-lg bg-[#1A1C23] animate-pulse" />
                      </div>
                      <div className="space-y-2.5">
                        {[0, 1, 2, 3].map((row) => (
                          <div key={row} className="grid grid-cols-12 gap-3 items-center">
                            <div className="col-span-6 h-3.5 rounded bg-[#1A1C23] animate-pulse" />
                            <div className="col-span-2 h-3.5 rounded bg-[#1A1C23] animate-pulse" />
                            <div className="col-span-2 h-3.5 rounded bg-[#1A1C23] animate-pulse" />
                            <div className="col-span-2 h-3.5 rounded bg-[#1A1C23] animate-pulse" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {plan && !generating && (
                <div className="space-y-5">
                  {/* Program Header Card */}
                  <div className="p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-medium text-[#B8FF2C] uppercase tracking-wider">
                          Generated Program
                        </p>
                        <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-bold text-white mt-0.5">
                          {plan.programName}
                        </h2>
                      </div>
                      {canSelectAnyMember && targetMemberId > 0 && (
                        <button
                          type="button"
                          disabled={savingAll || savedIndices.length === plan.weeklySplit.length}
                          onClick={() => void handleSaveFullProgram()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {savedIndices.length === plan.weeklySplit.length ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>Saved to Planner</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="h-3.5 w-3.5" />
                              <span>{savingAll ? 'Saving...' : 'Save Full Program'}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{plan.summary}</p>
                  </div>

                  {/* Weekly Split Days */}
                  {plan.weeklySplit.map((day, idx) => {
                    const isSaved = savedIndices.includes(idx);
                    return (
                      <div
                        key={`${day.dayOfWeek}-${idx}`}
                        className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1E2028]">
                          <div>
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#B8FF2C] uppercase">
                                {day.dayOfWeek}
                              </span>
                              <span className="text-zinc-600">·</span>
                              <span className="inline-flex items-center gap-1 font-mono text-zinc-400">
                                <Clock className="h-3.5 w-3.5" />
                                {day.durationMinutes}m
                              </span>
                            </div>
                            <h3 className="text-base font-semibold text-white mt-0.5">{day.title}</h3>
                            <p className="text-xs text-zinc-500">{day.focus}</p>
                          </div>

                          {canSelectAnyMember && targetMemberId > 0 && (
                            <button
                              type="button"
                              disabled={isSaved || savingDayIdx === idx}
                              onClick={() => void handleSaveDay(idx)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#18191E] hover:bg-[#22242C] border border-[#2A2D37] text-xs font-medium text-zinc-200 disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
                            >
                              {isSaved ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#B8FF2C]" />
                                  <span>Saved</span>
                                </>
                              ) : (
                                <>
                                  <BookmarkPlus className="h-3.5 w-3.5 text-[#B8FF2C]" />
                                  <span>
                                    {savingDayIdx === idx ? 'Saving...' : 'Save to Planner'}
                                  </span>
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-[#23252C] text-[11px] uppercase tracking-wider text-zinc-500">
                                <th className="py-2 pr-3 font-medium">Exercise</th>
                                <th className="py-2 px-2 font-medium text-center">Sets</th>
                                <th className="py-2 px-2 font-medium text-center">Reps</th>
                                <th className="py-2 pl-2 font-medium text-right">Rest</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1A1C22] text-xs">
                              {day.exercises.map((ex, eIdx) => (
                                <tr key={eIdx}>
                                  <td className="py-2.5 pr-3">
                                    <p className="text-zinc-100 font-medium">{ex.name}</p>
                                    {ex.notes && <p className="text-[11px] text-zinc-500">{ex.notes}</p>}
                                  </td>
                                  <td className="py-2.5 px-2 text-center font-mono tabular-nums text-zinc-200">
                                    {ex.sets}
                                  </td>
                                  <td className="py-2.5 px-2 text-center font-mono tabular-nums text-[#B8FF2C]">
                                    {ex.reps}
                                  </td>
                                  <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-zinc-400">
                                    {ex.rest}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}

                  {/* Progression & Recovery */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#B8FF2C]">
                        Progressive Overload Strategy
                      </h3>
                      <ul className="space-y-1.5 text-xs text-zinc-300">
                        {plan.progressionTips.map((tip, idx) => (
                          <li key={idx} className="leading-relaxed">
                            • {tip}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                        Recovery & Warmup Guidance
                      </h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">{plan.recoveryGuidance}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
