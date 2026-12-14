import { getCurrentSession } from './supabase';
import { ALLOWED_VIDEO_TYPES } from './s3';
import { t } from '@/i18n';

// Optional Cloudflare R2 source for lesson videos. The browser uploads straight to
// R2 with a pre-signed URL and plays through a short-lived pre-signed URL; the
// backend only signs after checking permissions. Credentials never reach the browser.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

async function authHeader(): Promise<Record<string, string>> {
    const session = await getCurrentSession();
    if (!session?.access_token) throw new Error(t('services.r2_video.authenticationRequired'));
    return { Authorization: `Bearer ${session.access_token}` };
}

async function readError(response: Response, fallback: string): Promise<Error> {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    return new Error(body?.error || fallback);
}

// Returns the R2 object key to store in recordings.video_id.
export async function uploadLessonVideoToR2(
    file: File,
    groupId: string,
    onProgress?: (percent: number) => void,
): Promise<string> {
    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
        throw new Error(t('services.r2_video.invalidVideoType'));
    }
    const response = await fetch(`${API_URL}/api/r2-video/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body: JSON.stringify({ groupId, fileName: file.name, contentType: file.type, size: file.size }),
    });
    if (!response.ok) throw await readError(response, t('services.r2_video.failedPrepareUpload'));
    const { key, uploadUrl } = await response.json() as { key: string; uploadUrl: string };

    // XHR instead of fetch: fetch has no upload progress events.
    await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', uploadUrl);
        xhr.setRequestHeader('Content-Type', file.type);
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
        };
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(t('services.r2_video.uploadFailedStatus', { status: xhr.status }))));
        xhr.onerror = () => reject(new Error(t('services.r2_video.uploadFailedNetwork')));
        xhr.send(file);
    });
    return key;
}

export async function getR2PlaybackUrl(recordingId: string): Promise<string> {
    const response = await fetch(`${API_URL}/api/r2-video/play/${encodeURIComponent(recordingId)}`, {
        headers: await authHeader(),
    });
    if (!response.ok) throw await readError(response, t('services.r2_video.videoUnavailable'));
    const { url } = await response.json() as { url: string };
    return url;
}

// R2 lessons are deleted through the backend so the file leaves the bucket too.
export async function deleteR2Recording(recordingId: string): Promise<void> {
    const response = await fetch(`${API_URL}/api/r2-video/recordings/${encodeURIComponent(recordingId)}`, {
        method: 'DELETE',
        headers: await authHeader(),
    });
    if (!response.ok) throw await readError(response, t('components.groups.RecordingCard.failedDeleteRecording'));
}
