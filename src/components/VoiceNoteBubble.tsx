import { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Flame,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import type { VoiceNoteData } from '../types';
import { formatDuration, formatExactTimestamp } from '../lib/format';

interface VoiceNoteBubbleProps {
  messageId: string;
  voice: VoiceNoteData;
  isOwn: boolean;
  onBurnAudio: (messageId: string) => void;
  onRequestTranscribe: (messageId: string, audioDataUrl: string, mimeType: string) => void;
}

export function VoiceNoteBubble({
  messageId,
  voice,
  isOwn,
  onBurnAudio,
  onRequestTranscribe,
}: VoiceNoteBubbleProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [showTranscript, setShowTranscript] = useState(true);
  const [burningCountdown, setBurningCountdown] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const togglePlay = () => {
    if (voice.audioBurned || !voice.audioDataUrl) return;
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const handleTimeUpdate = () => {
    const el = audioRef.current;
    if (!el) return;
    const dur = el.duration && Number.isFinite(el.duration) ? el.duration : voice.durationSec || 1;
    setCurrentTime(el.currentTime);
    setProgress(Math.min(1, el.currentTime / dur));
  };

  const handleEnded = () => {
    setIsPlaying(false);
    setProgress(1);
    if (voice.burnAfterListening && !voice.audioBurned) {
      // Brief 1.2s visual burn confirmation then cryptographically purge audio across devices
      setBurningCountdown(1);
      window.setTimeout(() => {
        setBurningCountdown(null);
        onBurnAudio(messageId);
      }, 1100);
    }
  };

  const bars = voice.waveform.length > 0 ? voice.waveform : [28, 45, 70, 52, 84, 65, 42, 76, 58, 35, 62, 48, 30];

  return (
    <div className="w-[270px] sm:w-[300px] space-y-2.5">
      {voice.audioBurned ? (
        <div
          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border ${
            isOwn
              ? 'bg-emerald-700/15 dark:bg-emerald-950/50 border-emerald-600/25 text-emerald-900 dark:text-emerald-200'
              : 'bg-slate-200/70 dark:bg-slate-800/80 border-slate-300/70 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Flame className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0">
            <p className="text-xs font-medium">Encrypted audio deleted after listening</p>
            {voice.burnedAt && (
              <p className="text-[11px] opacity-75 tabular-nums">
                Purged · {formatExactTimestamp(voice.burnedAt)}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <audio
            ref={audioRef}
            src={voice.audioDataUrl}
            preload="metadata"
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleEnded}
            className="hidden"
          />

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause voice note' : 'Play encrypted voice note'}
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isOwn
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white'
            }`}
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-end gap-[2.5px] h-7">
              {bars.map((amp, i) => {
                const ratio = (i + 1) / bars.length;
                const active = ratio <= progress;
                const heightPct = Math.max(18, Math.min(100, amp));
                return (
                  <div
                    key={i}
                    style={{ height: `${heightPct}%` }}
                    className={`flex-1 rounded-full transition-colors duration-150 ${
                      active
                        ? isOwn
                          ? 'bg-emerald-700 dark:bg-emerald-300'
                          : 'bg-emerald-600 dark:bg-emerald-400'
                        : isOwn
                        ? 'bg-emerald-900/25 dark:bg-emerald-200/25'
                        : 'bg-slate-400/40 dark:bg-slate-500/45'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums opacity-80">
              <span className="inline-flex items-center gap-1">
                <Volume2 className="w-3 h-3" />
                {isPlaying ? formatDuration(currentTime) : formatDuration(voice.durationSec)}
              </span>
              {burningCountdown !== null ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                  <Flame className="w-3 h-3" />
                  Deleting audio...
                </span>
              ) : voice.burnAfterListening ? (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <Flame className="w-3 h-3" />
                  Deletes after play
                </span>
              ) : (
                <span>AES-256-GCM</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Optional Voice Note Transcription */}
      {voice.transcript ||
      voice.transcriptStatus === 'transcribing' ||
      voice.transcriptStatus === 'error' ? (
        <div
          className={`pt-2 border-t ${
            isOwn
              ? 'border-emerald-700/15 dark:border-emerald-400/15'
              : 'border-slate-300/60 dark:border-slate-700/70'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className="inline-flex items-center gap-1 font-medium opacity-80 hover:opacity-100 cursor-pointer"
            >
              <FileText className="w-3 h-3" />
              <span>{showTranscript ? 'Hide transcript' : 'Show transcript'}</span>
            </button>

            {!voice.audioBurned && voice.transcriptStatus !== 'transcribing' && (
              <button
                type="button"
                onClick={() => onRequestTranscribe(messageId, voice.audioDataUrl, voice.mimeType)}
                className="inline-flex items-center gap-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                title="Re-transcribe voice note"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {showTranscript && (
            <div className="text-xs leading-relaxed">
              {voice.transcriptStatus === 'transcribing' ? (
                <div className="flex items-center gap-1.5 opacity-75">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Transcribing voice note...</span>
                </div>
              ) : voice.transcriptStatus === 'error' ? (
                <p className="text-rose-600 dark:text-rose-400 text-[11px]">
                  {voice.transcriptError || 'Transcription failed. Click Refresh to retry.'}
                </p>
              ) : (
                <p className="opacity-95">{voice.transcript}</p>
              )}
            </div>
          )}
        </div>
      ) : !voice.audioBurned ? (
        <div
          className={`pt-2 border-t flex items-center justify-between ${
            isOwn
              ? 'border-emerald-700/15 dark:border-emerald-400/15'
              : 'border-slate-300/60 dark:border-slate-700/70'
          }`}
        >
          <span className="text-[11px] opacity-65">Audio only</span>
          <button
            type="button"
            onClick={() => onRequestTranscribe(messageId, voice.audioDataUrl, voice.mimeType)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            <FileText className="w-3 h-3" />
            <span>Transcribe (Optional)</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
