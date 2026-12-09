import { useState, useEffect } from 'react';
import { farsiOfflineTts } from '../services/tts/farsiOfflineTTS';
import { useReaderStore } from '../store/ReaderStoreContext';

export interface TtsDownloadProgressBanner {
  active: boolean;
  percent: number;
  modelSize?: string;
  detail?: string;
}

export interface TtsDownloadStatusState {
  kokoroDownloadProgress: TtsDownloadProgressBanner;
  kittenDownloadProgress: TtsDownloadProgressBanner;
}

/**
 * Bridges background TTS status notices (e.g. engine fallbacks) to the app toast
 * and tracks one-time Kokoro-82M / KittenTTS model download progress for floating banners.
 */
export function useTtsDownloadStatus(): TtsDownloadStatusState {
  const { showToast } = useReaderStore();

  const [kokoroDownloadProgress, setKokoroDownloadProgress] = useState<TtsDownloadProgressBanner>({
    active: false,
    percent: 0,
  });

  const [kittenDownloadProgress, setKittenDownloadProgress] = useState<TtsDownloadProgressBanner>({
    active: false,
    percent: 0,
  });

  // Surface non-blocking TTS fallback notices (e.g. tiny-ava -> Piper/eSpeak, Kokoro -> System Voice)
  useEffect(() => {
    return farsiOfflineTts.subscribeStatusNotice((notice) => {
      if (notice?.message) {
        showToast(notice.message, { durationMs: 6000 });
      }
    });
  }, [showToast]);

  // Track one-time Kokoro-82M (~92 MB) download progress
  useEffect(() => {
    return farsiOfflineTts.subscribeKokoroCache((info) => {
      if (info.status === 'downloading') {
        setKokoroDownloadProgress({
          active: true,
          percent: info.downloadProgress || 0,
          detail: info.statusDetail,
        });
      } else {
        setKokoroDownloadProgress((prev) => (prev.active ? { active: false, percent: 100 } : prev));
      }
    });
  }, []);

  // Track one-time KittenTTS download progress
  useEffect(() => {
    return farsiOfflineTts.subscribeKittenCache((info) => {
      if (info.status === 'downloading') {
        setKittenDownloadProgress({
          active: true,
          percent: info.downloadProgress || 0,
          modelSize: info.modelSize,
          detail: info.statusDetail,
        });
      } else {
        setKittenDownloadProgress((prev) => (prev.active ? { active: false, percent: 100 } : prev));
      }
    });
  }, []);

  return {
    kokoroDownloadProgress,
    kittenDownloadProgress,
  };
}
