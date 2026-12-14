import { useSubscription } from '@/hooks/useSubscription';
import { CheckCircle, AlertCircle, Clock, XCircle } from 'lucide-react';
import { t, locale } from '@/i18n';

interface SubscriptionBadgeProps {
    showDetails?: boolean;
    className?: string;
}

export default function SubscriptionBadge({ showDetails = false, className = '' }: SubscriptionBadgeProps) {
    const { subscription, isLoading, isActive, inGracePeriod } = useSubscription();

    if (isLoading) {
        return (
            <div className={`animate-pulse bg-surface-200 rounded-lg h-10 w-32 ${className}`} />
        );
    }

    // No subscription
    if (!subscription?.hasSubscription) {
        return (
            <div className={`inline-flex items-center gap-2 px-3 py-1.5 bg-surface-100 text-surface-600 rounded-lg ${className}`}>
                <XCircle className="w-4 h-4" />
                <span className="text-sm font-medium">{t('components.common.SubscriptionBadge.noSubscription')}</span>
            </div>
        );
    }

    // Active subscription
    if (isActive && !inGracePeriod) {
        return (
            <div className={`${showDetails ? 'p-4 rounded-xl border' : 'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg'} bg-green-50 border-green-200 ${className}`}>
                <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-600" />
                    <span className="text-sm font-medium text-green-700">{t('components.common.SubscriptionBadge.active')}</span>
                    {subscription.productName && !showDetails && (
                        <span className="text-sm text-green-600">- {subscription.variantName || subscription.productName}</span>
                    )}
                </div>
                {showDetails && subscription.productName && (
                    <div className="mt-2 space-y-1">
                        <p className="text-sm text-green-700">
                            <strong>{subscription.productName}</strong>
                            {subscription.variantName && ` (${subscription.variantName})`}
                        </p>
                        {subscription.billingCycle && (
                            <p className="text-xs text-green-600 capitalize">
                                {t('components.common.SubscriptionBadge.billing')} {subscription.billingCycle}
                            </p>
                        )}
                        {subscription.startedAt && (
                            <p className="text-xs text-green-600">
                                {t('components.common.SubscriptionBadge.memberSince')} {new Date(subscription.startedAt).toLocaleDateString(locale())}
                            </p>
                        )}
                    </div>
                )}
            </div>
        );
    }

    // Grace period
    if (inGracePeriod) {
        const endDate = subscription.endsAt || subscription.currentPeriodEnd;
        const endsAt = endDate ? new Date(endDate) : null;
        const daysRemaining = endsAt
            ? Math.ceil((endsAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : null;

        return (
            <div className={`${showDetails ? 'p-4 rounded-xl border' : 'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg'} bg-amber-50 border-amber-200 ${className}`}>
                <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span className="text-sm font-medium text-amber-700">{t('components.common.SubscriptionBadge.gracePeriod')}</span>
                    {daysRemaining !== null && !showDetails && (
                        <span className="text-sm text-amber-600">
                            - {t('components.common.SubscriptionBadge.daysLeft', { count: daysRemaining })}
                        </span>
                    )}
                </div>
                {showDetails && (
                    <div className="mt-2 space-y-1">
                        <p className="text-sm text-amber-700">
                            {t('components.common.SubscriptionBadge.subscriptionWasCancelledButStill')}
                        </p>
                        {endsAt && (
                            <p className="text-xs text-amber-600">
                                {t('components.common.SubscriptionBadge.accessEnds')} {endsAt.toLocaleDateString(locale())}
                                {daysRemaining !== null && t('components.common.SubscriptionBadge.daysremainingDayValueRemaining', { daysRemaining, value: daysRemaining !== 1 ? 's' : '' })}
                            </p>
                        )}
                    </div>
                )}
            </div>
        );
    }

    // Expired or other status
    const statusConfig: Record<string, { bg: string; border: string; text: string; icon: typeof AlertCircle; label: string }> = {
        expired: {
            bg: 'bg-red-50',
            border: 'border-red-200',
            text: 'text-red-700',
            icon: XCircle,
            label: t('components.common.SubscriptionBadge.expired'),
        },
        cancelled: {
            bg: 'bg-surface-100',
            border: 'border-surface-200',
            text: 'text-surface-600',
            icon: XCircle,
            label: t('components.common.SubscriptionBadge.cancelled'),
        },
        failed_payment: {
            bg: 'bg-red-50',
            border: 'border-red-200',
            text: 'text-red-700',
            icon: AlertCircle,
            label: t('components.common.SubscriptionBadge.paymentFailed'),
        },
        refunded: {
            bg: 'bg-surface-100',
            border: 'border-surface-200',
            text: 'text-surface-600',
            icon: XCircle,
            label: t('components.common.SubscriptionBadge.refunded'),
        },
    };

    const config = statusConfig[subscription.status || ''] || statusConfig.expired;
    const Icon = config.icon;

    return (
        <div className={`${showDetails ? 'p-4 rounded-xl border' : 'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg'} ${config.bg} ${config.border} ${className}`}>
            <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 ${config.text}`} />
                <span className={`text-sm font-medium ${config.text}`}>{config.label}</span>
            </div>
            {showDetails && (
                <div className="mt-2">
                    <p className={`text-sm ${config.text}`}>
                        {t('components.common.SubscriptionBadge.subscriptionNoLongerActivePlease')}
                    </p>
                </div>
            )}
        </div>
    );
}
