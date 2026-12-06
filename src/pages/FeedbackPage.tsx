import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Send, Star, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MemberAvatar } from '../components/MemberAvatar';
import { ErrorBanner } from '../components/StateFeedback';
import { api } from '../services/api';
import type { FeedbackRating, Member, Trainer } from '../types/gym';

interface FeedbackPageProps {
  canDelete: boolean;
  canSelectAnyMember: boolean;
  defaultMemberId?: number | null;
  onDataMutated: () => void;
}

const CATEGORIES = ['All', 'Trainer', 'Facility', 'Equipment', 'Classes'] as const;

export function FeedbackPage({
  canDelete,
  canSelectAnyMember,
  defaultMemberId,
  onDataMutated,
}: FeedbackPageProps) {
  const [reviews, setReviews] = useState<FeedbackRating[]>([]);
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [trainerFilter, setTrainerFilter] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeedbackRating | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Submit Review Form
  const [submitting, setSubmitting] = useState(false);
  const [formState, setFormState] = useState({
    memberId: defaultMemberId || 0,
    trainerId: 0,
    category: 'Trainer' as FeedbackRating['category'],
    rating: 5,
    comment: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [feedbackRows, trainerRows, memberRows] = await Promise.all([
        api.getFeedback({
          category: categoryFilter,
          trainerId: trainerFilter || undefined,
        }),
        api.getTrainers(),
        canSelectAnyMember ? api.getMembers() : Promise.resolve([]),
      ]);
      setReviews(feedbackRows);
      setTrainers(trainerRows);
      setMembers(memberRows);
      setFormState((prev) => ({
        ...prev,
        memberId: prev.memberId || defaultMemberId || memberRows[0]?.id || 0,
        trainerId: prev.trainerId || trainerRows[0]?.id || 0,
      }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load member reviews.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, trainerFilter, canSelectAnyMember, defaultMemberId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.comment.trim()) {
      setError('Please write a brief review comment.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await api.createFeedback({
        memberId: Number(formState.memberId || defaultMemberId),
        trainerId:
          formState.category === 'Trainer' && formState.trainerId
            ? Number(formState.trainerId)
            : null,
        rating: formState.rating,
        category: formState.category,
        comment: formState.comment.trim(),
      });
      setFormState((prev) => ({ ...prev, comment: '', rating: 5 }));
      setNotice('Thank you! Feedback and rating recorded.');
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await api.deleteFeedback(deleteTarget.id);
      setNotice('Feedback entry deleted.');
      setDeleteTarget(null);
      await loadData();
      onDataMutated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete feedback.');
    } finally {
      setDeleting(false);
    }
  };

  const avgRating =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Member Feedback & Trainer Ratings
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Collect athlete reviews across coaching quality, training floor equipment, and classes.
        </p>
      </div>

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
      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* Trainer Rating Leaderboard Strip */}
      {trainers.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {trainers.map((t) => (
            <div
              key={t.id}
              className="p-4 rounded-xl bg-[#121316] border border-[#23252C] flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar name={t.fullName} photoUrl={t.photoUrl} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{t.fullName}</p>
                  <p className="text-[11px] text-zinc-500 truncate">{t.specialty}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="inline-flex items-center gap-1 font-mono tabular-nums text-sm font-bold text-white">
                  <Star className="h-3.5 w-3.5 text-[#B8FF2C] fill-[#B8FF2C]" />
                  <span>{(t.reviewCount || 0) > 0 ? (t.averageRating || 0).toFixed(1) : '—'}</span>
                </div>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  {t.reviewCount || 0} rev
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Submit Feedback Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 p-6 rounded-xl bg-[#121316] border border-[#23252C] space-y-4"
        >
          <div className="pb-3 border-b border-[#23252C]">
            <h2 className="text-sm font-semibold text-white">Submit Review</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Ratings update trainer scorecards immediately.
            </p>
          </div>

          {canSelectAnyMember && members.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Member</label>
              <select
                required
                value={formState.memberId}
                onChange={(e) =>
                  setFormState({ ...formState, memberId: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Category</label>
              <select
                value={formState.category}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    category: e.target.value as FeedbackRating['category'],
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
              >
                <option value="Trainer">Trainer</option>
                <option value="Facility">Facility</option>
                <option value="Equipment">Equipment</option>
                <option value="Classes">Classes</option>
              </select>
            </div>

            {formState.category === 'Trainer' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Coach</label>
                <select
                  value={formState.trainerId}
                  onChange={(e) =>
                    setFormState({ ...formState, trainerId: Number(e.target.value) })
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white focus:outline-none focus:border-[#B8FF2C]"
                >
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Interactive Star Picker */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Star Rating ({formState.rating} / 5)
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setFormState({ ...formState, rating: star })}
                  className="p-1.5 rounded-lg bg-[#0B0C0E] border border-[#262830] hover:border-[#B8FF2C]"
                  aria-label={`Rate ${star} stars`}
                >
                  <Star
                    className={`h-5 w-5 ${
                      star <= formState.rating
                        ? 'text-[#B8FF2C] fill-[#B8FF2C]'
                        : 'text-zinc-600'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Review Comment
            </label>
            <textarea
              rows={4}
              required
              value={formState.comment}
              onChange={(e) => setFormState({ ...formState, comment: e.target.value })}
              placeholder="Share feedback on coaching clarity, workout progression, or gym atmosphere..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0C0E] border border-[#262830] text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#B8FF2C]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#B8FF2C] text-[#09090B] text-xs font-semibold hover:bg-[#c8ff57] disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? 'Submitting...' : 'Submit Feedback'}</span>
          </button>
        </form>

        {/* Reviews Feed */}
        <div className="lg:col-span-7 space-y-4">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#181B14] text-[#B8FF2C] border-[#B8FF2C]/30'
                      : 'bg-[#121316] text-zinc-400 border-[#23252C] hover:text-zinc-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <select
                aria-label="Filter feedback by trainer"
                value={trainerFilter}
                onChange={(e) => setTrainerFilter(Number(e.target.value))}
                className="px-3 py-1.5 rounded-lg bg-[#121316] border border-[#23252C] text-xs text-white focus:outline-none focus:border-[#B8FF2C]"
              >
                <option value={0}>All Trainers</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
              <span className="text-xs font-mono text-zinc-400 whitespace-nowrap">
                Avg {avgRating > 0 ? avgRating.toFixed(1) : '—'}★
              </span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-32 rounded-xl bg-[#121316] border border-[#23252C] animate-pulse"
                />
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div className="p-10 rounded-xl bg-[#121316] border border-[#23252C] text-center">
              <MessageSquare className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-zinc-200">No feedback matches this filter.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-5 rounded-xl bg-[#121316] border border-[#23252C] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        name={rev.memberName}
                        photoUrl={rev.memberPhoto}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {rev.memberName}{' '}
                          <span className="font-mono text-[11px] text-zinc-500">
                            {rev.memberCode}
                          </span>
                        </p>
                        <p className="text-xs text-zinc-500">
                          {rev.category}
                          {rev.trainerName ? ` · Coach ${rev.trainerName}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`h-3.5 w-3.5 ${
                              s <= rev.rating
                                ? 'text-[#B8FF2C] fill-[#B8FF2C]'
                                : 'text-zinc-700'
                            }`}
                          />
                        ))}
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rev)}
                          className="p-1 text-zinc-500 hover:text-rose-400"
                          aria-label="Delete review"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Feedback Review"
        description="Permanently remove this member review? Trainer average ratings will be recalculated automatically."
        itemLabel={
          deleteTarget
            ? `${deleteTarget.memberName} · ${deleteTarget.rating}★ (${deleteTarget.category})`
            : undefined
        }
        confirmLabel="Delete Review"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
