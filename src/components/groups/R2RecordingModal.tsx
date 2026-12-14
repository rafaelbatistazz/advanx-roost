import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createRecording, updateRecording } from '@/services/group';
import { uploadLessonVideoToR2 } from '@/services/r2-video';
import { ALLOWED_VIDEO_TYPES } from '@/services/s3';
import { t } from '@/i18n';

// Advanx customization (see CUSTOMIZACOES.md): lesson form for the extra
// "Cloudflare R2" video source. Kept out of AddRecordingModal to ease upstream merges.

export type VideoSource = 'link' | 'r2';

export function VideoSourceSelect({ value, onChange, disabled }: { value: VideoSource; onChange: (value: VideoSource) => void; disabled?: boolean }) {
    return (
        <div>
            <label htmlFor="videoSource" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                {t('components.groups.R2RecordingModal.videoSource')}
            </label>
            <select id="videoSource" value={value} onChange={(e) => onChange(e.target.value as VideoSource)} disabled={disabled} className="input">
                <option value="link">{t('components.groups.R2RecordingModal.sourceLink')}</option>
                <option value="r2">{t('components.groups.R2RecordingModal.sourceR2')}</option>
            </select>
        </div>
    );
}

interface R2RecordingModalProps {
    groupId: string;
    moduleId?: string | null;
    onClose: () => void;
    onSuccess: () => void;
    onPickLink: () => void;
    editingRecording?: { id: string; title: string; description?: string | null; video_platform: string; video_id: string } | null;
}

export default function R2RecordingModal({ groupId, moduleId, onClose, onSuccess, onPickLink, editingRecording }: R2RecordingModalProps) {
    const { user } = useAuth();
    const isEditing = !!editingRecording;
    const existingKey = editingRecording?.video_platform === 'r2' ? editingRecording.video_id : null;
    const [file, setFile] = useState<File | null>(null);
    const [title, setTitle] = useState(editingRecording?.title ?? '');
    const [description, setDescription] = useState(editingRecording?.description ?? '');
    const [progress, setProgress] = useState<number | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        if (!file && !existingKey) return setError(t('components.groups.R2RecordingModal.chooseVideoFile'));
        setError(null);
        setIsSubmitting(true);
        try {
            const key = file ? await uploadLessonVideoToR2(file, groupId, setProgress) : existingKey!;
            const fields = {
                title: title.trim(),
                description: description.trim() || null,
                video_url: `r2:${key}`,
                video_platform: 'r2',
                video_id: key,
                thumbnail_url: null,
            };
            if (isEditing && editingRecording) {
                await updateRecording(editingRecording.id, fields);
            } else {
                await createRecording({ group_id: groupId, ...fields, published_by: user.id, ...(moduleId ? { module_id: moduleId } : {}) });
            }
            onSuccess();
        } catch (err) {
            console.error('Error saving R2 recording:', err);
            setError(err instanceof Error ? err.message : t('components.groups.R2RecordingModal.failedSaveRecording'));
        } finally {
            setIsSubmitting(false);
            setProgress(null);
        }
    };

    const handleClose = () => { if (!isSubmitting) onClose(); };

    return createPortal(
        <div className="fixed inset-0 bg-black/50 dark:bg-black/70 flex items-center justify-center z-50 p-4">
            <div role="dialog" aria-modal="true" aria-label={isEditing ? t('components.groups.R2RecordingModal.editRecording') : t('components.groups.R2RecordingModal.addRecording')} className="bg-white dark:bg-surface-900 rounded-xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-surface-100 dark:border-surface-700">
                    <h2 className="text-xl font-semibold text-surface-900 dark:text-surface-100">
                        {isEditing ? t('components.groups.R2RecordingModal.editRecording') : t('components.groups.R2RecordingModal.addRecording')}
                    </h2>
                    <button onClick={handleClose} aria-label={t('components.groups.R2RecordingModal.closeRecordingDialog')} disabled={isSubmitting} className="p-2 hover:bg-surface-100 dark:hover:bg-surface-800 rounded-lg transition-colors disabled:opacity-50">
                        <X className="w-5 h-5 text-surface-500 dark:text-surface-400" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-6">
                    {error && (
                        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-400 text-sm">
                            {error}
                        </div>
                    )}

                    <VideoSourceSelect value="r2" onChange={(value) => value === 'link' && onPickLink()} disabled={isSubmitting} />

                    <div>
                        <label htmlFor="r2File" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {existingKey ? t('components.groups.R2RecordingModal.videoFileKeep') : t('components.groups.R2RecordingModal.videoFileRequired')}
                        </label>
                        <input
                            type="file"
                            id="r2File"
                            accept={ALLOWED_VIDEO_TYPES.join(',')}
                            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                            disabled={isSubmitting}
                            className="input"
                            required={!existingKey}
                        />
                        <p className="mt-1 text-xs text-surface-500 dark:text-surface-400">
                            {t('components.groups.R2RecordingModal.fileHint')}
                        </p>
                        {progress !== null && (
                            <p className="mt-1 text-xs text-surface-600 dark:text-surface-300" aria-live="polite">
                                {t('components.groups.R2RecordingModal.uploading', { progress })}
                            </p>
                        )}
                    </div>

                    <div>
                        <label htmlFor="r2Title" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('components.groups.R2RecordingModal.title')}
                        </label>
                        <input type="text" id="r2Title" value={title} onChange={(e) => setTitle(e.target.value)} className="input" required minLength={3} maxLength={200} />
                    </div>

                    <div>
                        <label htmlFor="r2Description" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                            {t('components.groups.R2RecordingModal.descriptionOptional')}
                        </label>
                        <textarea id="r2Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} className="input resize-none" maxLength={1000} />
                        <p className="mt-1 text-xs text-surface-500 dark:text-surface-400 text-right">{description.length}/1000</p>
                    </div>

                    <div className="flex gap-3 pt-4">
                        <button type="button" onClick={handleClose} disabled={isSubmitting} className="flex-1 px-4 py-2.5 border border-surface-200 dark:border-surface-700 rounded-lg text-surface-700 dark:text-surface-300 font-medium hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors disabled:opacity-50">
                            {t('components.groups.R2RecordingModal.cancel')}
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting || !title.trim() || (!file && !existingKey)}
                            className="flex-1 px-4 py-2.5 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                            {isSubmitting ? t('components.groups.R2RecordingModal.saving') : isEditing ? t('components.groups.R2RecordingModal.saveChanges') : t('components.groups.R2RecordingModal.addRecording')}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
}
