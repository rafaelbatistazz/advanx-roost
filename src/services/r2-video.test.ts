import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getR2PlaybackUrl, uploadLessonVideoToR2 } from './r2-video';

vi.mock('./supabase', () => ({
  getCurrentSession: vi.fn(async () => ({ access_token: 'token-1' })),
}));

describe('R2 video service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('asks the backend for a signed playback URL with the user token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ url: 'https://signed.example/video.mp4' }), { status: 200 }),
    );
    await expect(getR2PlaybackUrl('rec-1')).resolves.toBe('https://signed.example/video.mp4');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/r2-video\/play\/rec-1$/);
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer token-1');
  });

  it('surfaces the backend error when access is denied', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Video access denied' }), { status: 403 }),
    );
    await expect(getR2PlaybackUrl('rec-1')).rejects.toThrow('Video access denied');
  });

  it('rejects non-video files before calling the backend', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });
    await expect(uploadLessonVideoToR2(file, 'group-1')).rejects.toThrow('Invalid video type');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
