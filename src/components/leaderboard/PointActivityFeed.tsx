import { useCallback, useEffect, useState, useRef } from 'react';
import { MessageCircle, ThumbsUp, Calendar, Award, FileText, Loader2 } from 'lucide-react';
import { getUserPointActivities } from '../../services';
import type { PointActivity } from '../../types/database';
import { t, locale } from '@/i18n';

interface PointActivityFeedProps {
    userId: string;
    limit?: number;
}

const ITEMS_PER_PAGE = 15;

// Map action types to icons and labels
const ACTION_CONFIG = {
    post_created: { icon: FileText, label: t('components.leaderboard.PointActivityFeed.createdPost'), color: 'text-blue-500' },
    comment_created: { icon: MessageCircle, label: t('components.leaderboard.PointActivityFeed.wroteComment'), color: 'text-green-500' },
    reaction_given: { icon: ThumbsUp, label: t('components.leaderboard.PointActivityFeed.reactedContent'), color: 'text-purple-500' },
    reaction_received: { icon: Award, label: t('components.leaderboard.PointActivityFeed.receivedReaction'), color: 'text-yellow-500' },
    event_attended: { icon: Calendar, label: t('components.leaderboard.PointActivityFeed.attendedEvent'), color: 'text-pink-500' },
    daily_login: { icon: Award, label: t('components.leaderboard.PointActivityFeed.dailyLogin'), color: 'text-indigo-500' },
    profile_completed: { icon: Award, label: t('components.leaderboard.PointActivityFeed.completedProfile'), color: 'text-teal-500' },
    manual_adjustment: { icon: Award, label: t('components.leaderboard.PointActivityFeed.manualAdjustment'), color: 'text-gray-500' },
} as const;

export default function PointActivityFeed({ userId, limit = ITEMS_PER_PAGE }: PointActivityFeedProps) {
    const [activities, setActivities] = useState<PointActivity[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [offset, setOffset] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const observerTarget = useRef<HTMLDivElement>(null);

    const loadActivities = useCallback(async () => {
        try {
            setLoading(true);
            setOffset(0);
            setError(null);
            const data = await getUserPointActivities(userId, limit, 0);
            setActivities(data);
            setHasMore(data.length >= limit);
        } catch (err) {
            console.error('Error loading point activities:', err);
            setError(t('components.leaderboard.PointActivityFeed.failedLoadPointActivities'));
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [userId, limit]);

    const loadMore = useCallback(async () => {
        if (!hasMore || loadingMore) return;
        setLoadingMore(true);
        const newOffset = offset + limit;
        setOffset(newOffset);
        try {
            const data = await getUserPointActivities(userId, limit, newOffset);
            setActivities(prev => [...prev, ...data]);
            setHasMore(data.length >= limit);
        } catch (err) {
            console.error('Error loading more activities:', err);
        } finally {
            setLoadingMore(false);
        }
    }, [hasMore, limit, loadingMore, offset, userId]);

    useEffect(() => {
        // Reset when userId changes
        setActivities([]);
        setOffset(0);
        setHasMore(true);
        void loadActivities();
    }, [loadActivities]);

    // Infinite scroll observer
    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
                    void loadMore();
                }
            },
            { threshold: 0.1 }
        );

        if (observerTarget.current) {
            observer.observe(observerTarget.current);
        }

        return () => observer.disconnect();
    }, [hasMore, loadingMore, loading, loadMore]);

    const formatTimestamp = (timestamp: string) => {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now.getTime() - date.getTime();
        const minutes = Math.floor(diff / 60000);
        const hours = Math.floor(diff / 3600000);
        const days = Math.floor(diff / 86400000);

        if (minutes < 1) return t('components.leaderboard.PointActivityFeed.justNow');
        if (minutes < 60) return t('components.leaderboard.PointActivityFeed.minutesMAgo', { minutes });
        if (hours < 24) return t('components.leaderboard.PointActivityFeed.hoursHAgo', { hours });
        if (days < 7) return t('components.leaderboard.PointActivityFeed.daysDAgo', { days });
        return date.toLocaleDateString(locale());
    };

    if (loading) {
        return (
            <div className="space-y-3">
                {[...Array(5)].map((_, i) => (
                    <div key={i} className="flex items-start gap-3 animate-pulse">
                        <div className="w-10 h-10 bg-gray-200 dark:bg-surface-700 rounded-full" />
                        <div className="flex-1">
                            <div className="h-4 bg-gray-200 dark:bg-surface-700 rounded w-3/4 mb-2" />
                            <div className="h-3 bg-gray-200 dark:bg-surface-700 rounded w-1/2" />
                        </div>
                    </div>
                ))}
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-center py-8 text-red-600 dark:text-red-400">
                <p>{error}</p>
            </div>
        );
    }

    if (activities.length === 0) {
        return (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                <Award size={48} className="mx-auto mb-2 opacity-20" />
                <p>{t('components.leaderboard.PointActivityFeed.noPointActivitiesYet')}</p>
                <p className="text-sm mt-1">{t('components.leaderboard.PointActivityFeed.startEarningPointsCreatingPosts')}</p>
            </div>
        );
    }

    // Default config for unknown action types
    const DEFAULT_CONFIG = { icon: Award, label: t('components.leaderboard.PointActivityFeed.activity'), color: 'text-gray-500' };

    return (
        <div className="space-y-3">
            {activities.map((activity) => {
                const config = ACTION_CONFIG[activity.action_type as keyof typeof ACTION_CONFIG] || DEFAULT_CONFIG;
                const Icon = config.icon;

                return (
                    <div key={activity.id} className="flex items-start gap-3 group hover:bg-gray-50 dark:hover:bg-surface-800 -mx-2 px-2 py-2 rounded-lg transition-colors">
                        {/* Icon */}
                        <div className={`w-10 h-10 rounded-full bg-gray-100 dark:bg-surface-800 flex items-center justify-center ${config.color}`}>
                            <Icon size={20} />
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                            <div className="flex items-baseline gap-2">
                                <p className="text-sm text-gray-700 dark:text-gray-300">
                                    {activity.description || config.label}
                                </p>
                                <span className={`text-sm font-semibold ${activity.points > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                    {activity.points > 0 ? '+' : ''}{activity.points}
                                </span>
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                {formatTimestamp(activity.created_at || new Date().toISOString())}
                            </p>
                        </div>
                    </div>
                );
            })}

            {/* Infinite scroll trigger */}
            {hasMore && (
                <div ref={observerTarget} className="py-3 text-center">
                    {loadingMore ? (
                        <div className="flex items-center justify-center gap-2 text-gray-500 dark:text-gray-400">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span className="text-xs">{t('components.leaderboard.PointActivityFeed.loadingMore')}</span>
                        </div>
                    ) : (
                        <span className="text-xs text-gray-400 dark:text-gray-500">{t('components.leaderboard.PointActivityFeed.scrollMore')}</span>
                    )}
                </div>
            )}
        </div>
    );
}
