import { useState, useRef } from 'react';
import { useSiteSettings } from '@/contexts/SiteSettingsContext';
import {
    Save,
    Upload,
    Palette,
    Type,
    Image,
    Globe,
    Loader2,
    Check,
    X,
    Puzzle,
    Radio,
    Key,
    Lightbulb,
    Rocket,
} from 'lucide-react';
import type { FeatureAccess } from '@/contexts/SiteSettingsContext';
import { t } from '@/i18n';

const COLOR_PRESETS = [
    { name: t('pages.admin.SiteSettings.colorSkyBlue'), value: '#0ea5e9' },
    { name: t('pages.admin.SiteSettings.colorIndigo'), value: '#6366f1' },
    { name: t('pages.admin.SiteSettings.colorEmerald'), value: '#10b981' },
    { name: t('pages.admin.SiteSettings.colorRose'), value: '#f43f5e' },
    { name: t('pages.admin.SiteSettings.colorAmber'), value: '#f59e0b' },
    { name: t('pages.admin.SiteSettings.colorPurple'), value: '#8b5cf6' },
    { name: t('pages.admin.SiteSettings.colorTeal'), value: '#14b8a6' },
    { name: t('pages.admin.SiteSettings.colorOrange'), value: '#f97316' },
    { name: t('pages.admin.SiteSettings.colorCyan'), value: '#06b6d4' },
    { name: t('pages.admin.SiteSettings.colorSlate'), value: '#64748b' },
];

export default function AdminSiteSettings() {
    const { settings, updateSettings, uploadBrandingAsset } = useSiteSettings();
    const [form, setForm] = useState(settings);
    const [isSaving, setIsSaving] = useState(false);
    const [isUploading, setIsUploading] = useState<string | null>(null);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const logoRef = useRef<HTMLInputElement>(null);
    const logoDarkRef = useRef<HTMLInputElement>(null);
    const faviconRef = useRef<HTMLInputElement>(null);

    const handleSave = async () => {
        setIsSaving(true);
        setMessage(null);
        try {
            await updateSettings({
                site_name: form.site_name,
                site_tagline: form.site_tagline,
                site_description: form.site_description,
                primary_color: form.primary_color,
                support_email: form.support_email,
                support_url: form.support_url,
                feature_live_room: form.feature_live_room,
                feature_activations: form.feature_activations,
                feature_roadmap: form.feature_roadmap,
                feature_showcase: form.feature_showcase,
            });
            setMessage({ type: 'success', text: t('pages.admin.SiteSettings.settingsSavedSuccessfully') });
        } catch (err) {
            setMessage({ type: 'error', text: err instanceof Error ? err.message : t('pages.admin.SiteSettings.failedSaveSettings') });
        } finally {
            setIsSaving(false);
        }
    };

    const handleUpload = async (file: File, type: 'logo' | 'logo_dark' | 'favicon') => {
        setIsUploading(type);
        setMessage(null);
        try {
            const url = await uploadBrandingAsset(file, type);
            const key = type === 'logo' ? 'logo_url' : type === 'logo_dark' ? 'logo_dark_url' : 'favicon_url';
            setForm(prev => ({ ...prev, [key]: url }));
            setMessage({ type: 'success', text: t('pages.admin.SiteSettings.valueUploaded', { value: type === 'favicon' ? 'Favicon' : 'Logo' }) });
        } catch (err) {
            setMessage({ type: 'error', text: err instanceof Error ? err.message : t('pages.admin.SiteSettings.uploadFailed') });
        } finally {
            setIsUploading(null);
        }
    };

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>, type: 'logo' | 'logo_dark' | 'favicon') => {
        const file = e.target.files?.[0];
        if (file) handleUpload(file, type);
        e.target.value = '';
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100">{t('pages.admin.SiteSettings.siteSettings')}</h1>
                    <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
                        {t('pages.admin.SiteSettings.customizeCommunitySBrandingAppearance')}
                    </p>
                </div>
                <button
                    onClick={handleSave}
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    {t('pages.admin.SiteSettings.saveChanges')}
                </button>
            </div>

            {/* Status message */}
            {message && (
                <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${
                    message.type === 'success'
                        ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800'
                        : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800'
                }`}>
                    {message.type === 'success' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                    {message.text}
                </div>
            )}

            {/* Site Identity */}
            <div className="card p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Type className="w-5 h-5 text-primary-500" />
                    <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100">{t('pages.admin.SiteSettings.siteIdentity')}</h2>
                </div>

                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                            {t('pages.admin.SiteSettings.siteName')}
                        </label>
                        <input
                            type="text"
                            value={form.site_name}
                            onChange={e => setForm(prev => ({ ...prev, site_name: e.target.value }))}
                            className="w-full px-3 py-2 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                            placeholder={t('pages.admin.SiteSettings.myCommunity')}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                            {t('pages.admin.SiteSettings.tagline')}
                        </label>
                        <input
                            type="text"
                            value={form.site_tagline}
                            onChange={e => setForm(prev => ({ ...prev, site_tagline: e.target.value }))}
                            className="w-full px-3 py-2 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                            placeholder={t('pages.admin.SiteSettings.learnBuildGrowTogether')}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                            {t('pages.admin.SiteSettings.description')}
                        </label>
                        <textarea
                            value={form.site_description}
                            onChange={e => setForm(prev => ({ ...prev, site_description: e.target.value }))}
                            rows={2}
                            className="w-full px-3 py-2 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
                            placeholder={t('pages.admin.SiteSettings.communityPlatformLearningGrowingTogether')}
                        />
                    </div>
                </div>
            </div>

            {/* Logos */}
            <div className="card p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Image className="w-5 h-5 text-primary-500" />
                    <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100">{t('pages.admin.SiteSettings.logos')}</h2>
                </div>

                <div className="grid md:grid-cols-3 gap-6">
                    {/* Light Logo */}
                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('pages.admin.SiteSettings.logoLightTheme')}
                        </label>
                        <div className="border-2 border-dashed border-surface-200 dark:border-surface-700 rounded-lg p-4 text-center">
                            {form.logo_url ? (
                                <img src={form.logo_url} alt={t('pages.admin.SiteSettings.logo')} className="h-16 mx-auto mb-2 object-contain" />
                            ) : (
                                <div className="h-16 flex items-center justify-center text-surface-400">
                                    <Image className="w-8 h-8" />
                                </div>
                            )}
                            <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={e => handleFileSelect(e, 'logo')} />
                            <button
                                onClick={() => logoRef.current?.click()}
                                disabled={isUploading === 'logo'}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-surface-100 dark:bg-surface-800 hover:bg-surface-200 dark:hover:bg-surface-700 text-surface-700 dark:text-surface-300 rounded-md transition-colors disabled:opacity-50"
                            >
                                {isUploading === 'logo' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                                {t('pages.admin.SiteSettings.upload')}
                            </button>
                        </div>
                    </div>

                    {/* Dark Logo */}
                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('pages.admin.SiteSettings.logoDarkTheme')}
                        </label>
                        <div className="border-2 border-dashed border-surface-200 dark:border-surface-700 rounded-lg p-4 text-center bg-surface-900 dark:bg-surface-800">
                            {form.logo_dark_url ? (
                                <img src={form.logo_dark_url} alt={t('pages.admin.SiteSettings.darkLogo')} className="h-16 mx-auto mb-2 object-contain" />
                            ) : (
                                <div className="h-16 flex items-center justify-center text-surface-500">
                                    <Image className="w-8 h-8" />
                                </div>
                            )}
                            <input ref={logoDarkRef} type="file" accept="image/*" className="hidden" onChange={e => handleFileSelect(e, 'logo_dark')} />
                            <button
                                onClick={() => logoDarkRef.current?.click()}
                                disabled={isUploading === 'logo_dark'}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-surface-700 hover:bg-surface-600 text-surface-200 rounded-md transition-colors disabled:opacity-50"
                            >
                                {isUploading === 'logo_dark' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                                {t('pages.admin.SiteSettings.upload')}
                            </button>
                        </div>
                    </div>

                    {/* Favicon */}
                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('pages.admin.SiteSettings.favicon')}
                        </label>
                        <div className="border-2 border-dashed border-surface-200 dark:border-surface-700 rounded-lg p-4 text-center">
                            {form.favicon_url ? (
                                <img src={form.favicon_url} alt={t('pages.admin.SiteSettings.favicon')} className="h-16 w-16 mx-auto mb-2 object-contain" />
                            ) : (
                                <div className="h-16 flex items-center justify-center text-surface-400">
                                    <Globe className="w-8 h-8" />
                                </div>
                            )}
                            <input ref={faviconRef} type="file" accept="image/png,image/x-icon,image/svg+xml" className="hidden" onChange={e => handleFileSelect(e, 'favicon')} />
                            <button
                                onClick={() => faviconRef.current?.click()}
                                disabled={isUploading === 'favicon'}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-surface-100 dark:bg-surface-800 hover:bg-surface-200 dark:hover:bg-surface-700 text-surface-700 dark:text-surface-300 rounded-md transition-colors disabled:opacity-50"
                            >
                                {isUploading === 'favicon' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                                {t('pages.admin.SiteSettings.upload')}
                            </button>
                        </div>
                        <p className="text-xs text-surface-400 mt-1">{t('pages.admin.SiteSettings.recommended32x3264x64Png')}</p>
                    </div>
                </div>
            </div>

            {/* Primary Color */}
            <div className="card p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Palette className="w-5 h-5 text-primary-500" />
                    <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100">{t('pages.admin.SiteSettings.brandColor')}</h2>
                </div>

                <div className="space-y-4">
                    {/* Color presets */}
                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('pages.admin.SiteSettings.presets')}
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {COLOR_PRESETS.map(preset => (
                                <button
                                    key={preset.value}
                                    onClick={() => setForm(prev => ({ ...prev, primary_color: preset.value }))}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                                        form.primary_color === preset.value
                                            ? 'border-surface-900 dark:border-white ring-2 ring-offset-2 ring-surface-400'
                                            : 'border-surface-200 dark:border-surface-700 hover:border-surface-400'
                                    }`}
                                    title={preset.name}
                                >
                                    <span
                                        className="w-4 h-4 rounded-full border border-black/10"
                                        style={{ backgroundColor: preset.value }}
                                    />
                                    {preset.name}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Custom color */}
                    <div className="flex items-center gap-3">
                        <label className="text-sm font-medium text-surface-700 dark:text-surface-300">
                            {t('pages.admin.SiteSettings.custom')}
                        </label>
                        <input
                            type="color"
                            value={form.primary_color}
                            onChange={e => setForm(prev => ({ ...prev, primary_color: e.target.value }))}
                            className="w-10 h-10 rounded-lg cursor-pointer border border-surface-200 dark:border-surface-700"
                        />
                        <input
                            type="text"
                            value={form.primary_color}
                            onChange={e => {
                                const val = e.target.value;
                                if (val.match(/^#[0-9a-fA-F]{0,6}$/)) {
                                    setForm(prev => ({ ...prev, primary_color: val }));
                                }
                            }}
                            className="w-28 px-3 py-2 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm font-mono"
                            placeholder="#0ea5e9"
                        />
                        {/* Preview */}
                        <div className="flex items-center gap-2 ml-4">
                            <span className="text-xs text-surface-500">{t('pages.admin.SiteSettings.preview')}</span>
                            <button
                                className="px-4 py-1.5 rounded-lg text-white text-xs font-medium"
                                style={{ backgroundColor: form.primary_color }}
                            >
                                {t('pages.admin.SiteSettings.button')}
                            </button>
                            <span
                                className="text-sm font-medium"
                                style={{ color: form.primary_color }}
                            >
                                {t('pages.admin.SiteSettings.linkText')}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Support */}
            <div className="card p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Globe className="w-5 h-5 text-primary-500" />
                    <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100">{t('pages.admin.SiteSettings.support')}</h2>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                            {t('pages.admin.SiteSettings.supportEmail')}
                        </label>
                        <input
                            type="email"
                            value={form.support_email}
                            onChange={e => setForm(prev => ({ ...prev, support_email: e.target.value }))}
                            className="w-full px-3 py-2 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                            placeholder="support@example.com"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1">
                            {t('pages.admin.SiteSettings.supportUrl')}
                        </label>
                        <input
                            type="url"
                            value={form.support_url}
                            onChange={e => setForm(prev => ({ ...prev, support_url: e.target.value }))}
                            className="w-full px-3 py-2 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                            placeholder="https://support.example.com"
                        />
                    </div>
                </div>
            </div>

            {/* Feature Modules */}
            <div className="card p-6">
                <div className="flex items-center gap-2 mb-4">
                    <Puzzle className="w-5 h-5 text-primary-500" />
                    <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100">{t('pages.admin.SiteSettings.featureModules')}</h2>
                </div>
                <p className="text-sm text-surface-500 dark:text-surface-400 mb-4">
                    {t('pages.admin.SiteSettings.enableDisableFeaturesControlWho')}
                </p>

                <div className="space-y-3">
                    {([
                        { key: 'feature_live_room' as const, name: t('pages.admin.SiteSettings.featureLiveRoom'), description: t('pages.admin.SiteSettings.liveStreamingSessionsChat'), icon: Radio },
                        { key: 'feature_activations' as const, name: t('pages.admin.SiteSettings.featureActivations'), description: t('pages.admin.SiteSettings.productActivationLicenseManagement'), icon: Key },
                        { key: 'feature_roadmap' as const, name: t('pages.admin.SiteSettings.featureRoadmap'), description: t('pages.admin.SiteSettings.featureRequestsBugReportsFrom'), icon: Lightbulb },
                        { key: 'feature_showcase' as const, name: t('pages.admin.SiteSettings.featureShowcase'), description: t('pages.admin.SiteSettings.memberProjectGalleryReviewsVoting'), icon: Rocket },
                    ]).map(feature => {
                        const Icon = feature.icon;
                        const value = (form[feature.key] || 'all') as FeatureAccess;
                        return (
                            <div key={feature.key} className="flex items-center justify-between p-3 bg-surface-50 dark:bg-surface-800/50 rounded-lg">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-white dark:bg-surface-700 rounded-lg">
                                        <Icon className="w-4 h-4 text-surface-600 dark:text-surface-300" />
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-surface-900 dark:text-surface-100">{feature.name}</p>
                                        <p className="text-xs text-surface-500 dark:text-surface-400">{feature.description}</p>
                                    </div>
                                </div>
                                <select
                                    value={value}
                                    onChange={e => setForm(prev => ({ ...prev, [feature.key]: e.target.value as FeatureAccess }))}
                                    className="px-3 py-1.5 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                                >
                                    <option value="all">{t('pages.admin.SiteSettings.everyone')}</option>
                                    <option value="premium_only">{t('pages.admin.SiteSettings.premiumOnly')}</option>
                                    <option value="disabled">{t('pages.admin.SiteSettings.disabled')}</option>
                                </select>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
