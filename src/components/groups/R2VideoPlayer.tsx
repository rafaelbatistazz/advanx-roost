import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getR2PlaybackUrl } from '@/services/r2-video';
import { t } from '@/i18n';

interface R2VideoPlayerProps {
    recordingId: string;
    title: string;
    autoPlay?: boolean;
}

// Plays a lesson stored in Cloudflare R2 through a short-lived signed URL.
export default function R2VideoPlayer({ recordingId, title, autoPlay = false }: R2VideoPlayerProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [url, setUrl] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);
    const retried = useRef(false);

    useEffect(() => {
        let cancelled = false;
        setUrl(null);
        setFailed(false);
        retried.current = false;
        getR2PlaybackUrl(recordingId)
            .then((signed) => { if (!cancelled) setUrl(signed); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [recordingId]);

    // The signed URL expires; on a playback error, fetch a fresh one and resume.
    // retried resets once the new URL loads, so long sessions renew on every expiry,
    // while a URL that fails right away still ends in "Video unavailable" (no loop).
    const handleError = async () => {
        if (retried.current) return setFailed(true);
        retried.current = true;
        const position = videoRef.current?.currentTime || 0;
        try {
            const fresh = await getR2PlaybackUrl(recordingId);
            setUrl(fresh);
            requestAnimationFrame(() => { if (videoRef.current) videoRef.current.currentTime = position; });
        } catch {
            setFailed(true);
        }
    };

    if (failed) {
        return <div className="absolute inset-0 flex items-center justify-center text-surface-400">{t('components.groups.R2VideoPlayer.videoUnavailable')}</div>;
    }
    if (!url) {
        return <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-surface-400" /></div>;
    }
    return (
        <video
            ref={videoRef}
            src={url}
            className="absolute inset-0 w-full h-full"
            controls
            controlsList="nodownload"
            playsInline
            autoPlay={autoPlay}
            preload="metadata"
            title={title}
            onLoadedMetadata={() => { retried.current = false; }}
            onError={() => void handleError()}
        />
    );
}
