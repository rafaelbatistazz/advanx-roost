import { useState } from 'react';
import { X, Loader2, AlertCircle, ShieldOff } from 'lucide-react';
import { supabase } from '@/services/supabase';
import { t } from '@/i18n';

interface TwoFactorDisableModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
}

export default function TwoFactorDisableModal({ isOpen, onClose, onSuccess }: TwoFactorDisableModalProps) {
    const [verificationCode, setVerificationCode] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleClose = () => {
        if (!isLoading) {
            setVerificationCode('');
            setError(null);
            onClose();
        }
    };

    const handleDisable = async () => {
        if (verificationCode.length !== 6) {
            setError(t('components.settings.TwoFactorDisableModal.pleaseEnter6DigitCode'));
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
            if (factorsError) throw factorsError;
            const factor = factors.totp.find((item) => item.status === 'verified');
            if (!factor) throw new Error(t('components.settings.TwoFactorDisableModal.noVerifiedAuthenticatorWasFound'));

            const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
                factorId: factor.id,
                code: verificationCode,
            });
            if (verifyError) throw verifyError;

            const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
            if (unenrollError) throw unenrollError;

            const { data: { session } } = await supabase.auth.getSession();
            const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
            if (session) {
                const response = await fetch(`${apiUrl}/api/auth/mfa/status`, {
                    headers: { Authorization: `Bearer ${session.access_token}` },
                });
                if (!response.ok) throw new Error(t('components.settings.TwoFactorDisableModal.n2faWasDisabledButAccount'));
            }

            onSuccess();
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : t('components.settings.TwoFactorDisableModal.failedDisable2fa'));
        } finally {
            setIsLoading(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/50 dark:bg-black/70"
                onClick={handleClose}
            />

            {/* Modal */}
            <div
                className="relative w-full max-w-md mx-4 bg-white dark:bg-surface-900 rounded-xl shadow-xl max-h-[90dvh] overflow-y-auto"
                role="dialog"
                aria-modal="true"
                aria-labelledby="two-factor-disable-title"
            >
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-surface-200 dark:border-surface-700">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-lg">
                            <ShieldOff className="w-5 h-5 text-red-600 dark:text-red-400" />
                        </div>
                        <h2 id="two-factor-disable-title" className="text-lg font-semibold text-surface-900 dark:text-surface-100">
                            {t('components.settings.TwoFactorDisableModal.disableTwoFactorAuthentication')}
                        </h2>
                    </div>
                    <button
                        onClick={handleClose}
                        disabled={isLoading}
                        aria-label={t('components.settings.TwoFactorDisableModal.closeTwoFactorAuthenticationDialog')}
                        className="p-2 text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 rounded-lg transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 space-y-5">
                    {/* Warning */}
                    <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                        <p className="text-sm text-yellow-700 dark:text-yellow-400">
                            <strong>{t('components.settings.TwoFactorDisableModal.warning')}</strong> {t('components.settings.TwoFactorDisableModal.disabling2faWillMakeAccount')}
                        </p>
                    </div>

                    {/* Error message */}
                    {error && (
                        <div className="p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg flex items-center gap-3">
                            <AlertCircle className="w-5 h-5 flex-shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Verification code */}
                    <div>
                        <label htmlFor="disable-two-factor-code" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('components.settings.TwoFactorDisableModal.enter2faCodeConfirm')}
                        </label>
                        <input
                            id="disable-two-factor-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={verificationCode}
                            onChange={(e) => {
                                const value = e.target.value.replace(/\D/g, '').slice(0, 6);
                                setVerificationCode(value);
                            }}
                            placeholder="000000"
                            className="input text-center text-xl tracking-widest font-mono"
                            maxLength={6}
                            autoFocus
                        />
                    </div>

                    {/* Actions */}
                    <div className="flex gap-3 pt-2">
                        <button
                            type="button"
                            onClick={handleClose}
                            disabled={isLoading}
                            className="flex-1 px-4 py-2.5 border border-surface-300 dark:border-surface-600 text-surface-700 dark:text-surface-300 rounded-lg font-medium hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors disabled:opacity-50"
                        >
                            {t('components.settings.TwoFactorDisableModal.cancel')}
                        </button>
                        <button
                            onClick={handleDisable}
                            disabled={isLoading || verificationCode.length !== 6}
                            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>{t('components.settings.TwoFactorDisableModal.disabling')}</span>
                                </>
                            ) : (
                                <span>{t('components.settings.TwoFactorDisableModal.disable2fa')}</span>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
