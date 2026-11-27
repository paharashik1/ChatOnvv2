import { useEffect, useRef, useState } from 'react';
import { Flame, Mic, Send, Square, Trash2, FileText } from 'lucide-react';
import { formatDuration } from '../lib/format';

interface VoiceRecorderBarProps {
  onCancel: () => void;
  onSendVoiceNote: (payload: {
    audioDataUrl: string;
    mimeType: string;
    durationSec: number;
    waveform: number[];
    burnAfterListening: boolean;
    keepTranscriptAfterBurn: boolean;
    autoTranscribe: boolean;
  }) => void;
}

export function VoiceRecorderBar({ onCancel, onSendVoiceNote }: VoiceRecorderBarProps) {
  const [status, setStatus] = useState<'initializing' | 'recording' | 'ready' | 'error'>('initializing');
  const [errorMessage, setErrorMessage] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(20).fill(18));
  const [burnAfterListening, setBurnAfterListening] = useState(true);
  const [keepTranscriptAfterBurn, setKeepTranscriptAfterBurn] = useState(true);
  const [autoTranscribe, setAutoTranscribe] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<{
    dataUrl: string;
    mimeType: string;
    duration: number;
    waveform: number[];
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const capturedLevelsRef = useRef<number[]>([]);
  const durationRef = useRef<number>(0);

  const cleanupMedia = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    let mounted = true;

    async function startRecording() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Microphone recording is not supported in this browser.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

        const recorder = new MediaRecorder(stream, { mimeType });
        mediaRecorderRef.current = recorder;
        chunksRef.current = [];
        capturedLevelsRef.current = [];
        durationRef.current = 0;

        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const sampleLevel = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);
          const avg = dataArray.reduce((sum, val) => sum + val, 0) / dataArray.length;
          const scaled = Math.max(16, Math.min(100, Math.round((avg / 140) * 100)));
          capturedLevelsRef.current.push(scaled);
          setLevels((prev) => [...prev.slice(1), scaled]);
          rafRef.current = requestAnimationFrame(sampleLevel);
        };
        rafRef.current = requestAnimationFrame(sampleLevel);

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };

        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: mimeType });
          const reader = new FileReader();
          reader.onloadend = () => {
            const dataUrl = String(reader.result || '');
            const rawLevels = capturedLevelsRef.current;
            const condensed: number[] = [];
            const targetCount = 22;
            const step = Math.max(1, Math.floor(rawLevels.length / targetCount));
            for (let i = 0; i < targetCount; i++) {
              condensed.push(rawLevels[i * step] ?? 32);
            }
            if (mounted) {
              setRecordedBlob({
                dataUrl,
                mimeType: mimeType.split(';')[0],
                duration: Math.max(1, durationRef.current),
                waveform: condensed,
              });
              setStatus('ready');
            }
          };
          reader.readAsDataURL(blob);
          cleanupMedia();
        };

        recorder.start(200);
        setStatus('recording');

        timerRef.current = window.setInterval(() => {
          durationRef.current += 1;
          setDurationSec(durationRef.current);
        }, 1000);
      } catch (err) {
        if (mounted) {
          setStatus('error');
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Microphone access denied. Please allow microphone permission.'
          );
        }
      }
    }

    startRecording();

    return () => {
      mounted = false;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupMedia();
    };
  }, []);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSend = () => {
    if (status === 'recording') {
      const rec = mediaRecorderRef.current;
      if (!rec) return;
      rec.onstop = () => {
        const mimeType = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const rawLevels = capturedLevelsRef.current;
          const condensed: number[] = [];
          const targetCount = 22;
          const step = Math.max(1, Math.floor(rawLevels.length / targetCount));
          for (let i = 0; i < targetCount; i++) {
            condensed.push(rawLevels[i * step] ?? 35);
          }
          onSendVoiceNote({
            audioDataUrl: dataUrl,
            mimeType: mimeType.split(';')[0],
            durationSec: Math.max(1, durationRef.current),
            waveform: condensed,
            burnAfterListening,
            keepTranscriptAfterBurn,
            autoTranscribe,
          });
        };
        reader.readAsDataURL(blob);
        cleanupMedia();
      };
      rec.stop();
      return;
    }

    if (recordedBlob) {
      onSendVoiceNote({
        audioDataUrl: recordedBlob.dataUrl,
        mimeType: recordedBlob.mimeType,
        durationSec: recordedBlob.duration,
        waveform: recordedBlob.waveform,
        burnAfterListening,
        keepTranscriptAfterBurn,
        autoTranscribe,
      });
    }
  };

  return (
    <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111922] space-y-2.5">
      {status === 'error' ? (
        <div className="flex items-center justify-between gap-3 text-sm text-rose-600 dark:text-rose-400">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                cleanupMedia();
                onCancel();
              }}
              aria-label="Discard voice note"
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <Mic
                className={`w-4 h-4 ${
                  status === 'recording' ? 'text-rose-500' : 'text-emerald-500'
                }`}
              />
              <span className="text-sm font-mono tabular-nums font-medium text-slate-800 dark:text-slate-100">
                {formatDuration(durationSec)}
              </span>
            </div>

            <div className="flex-1 flex items-center gap-1 h-8 px-3 rounded-lg bg-slate-100 dark:bg-[#18222E]">
              {levels.map((lvl, idx) => (
                <div
                  key={idx}
                  style={{ height: `${Math.max(16, lvl)}%` }}
                  className="flex-1 rounded-full bg-emerald-500/80 dark:bg-emerald-400/80 transition-all duration-75"
                />
              ))}
            </div>

            {status === 'recording' && (
              <button
                type="button"
                onClick={stopRecording}
                title="Stop recording to preview"
                className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Square className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleSend}
              disabled={status === 'initializing'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Encrypt &amp; Send</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={burnAfterListening}
                onChange={(e) => setBurnAfterListening(e.target.checked)}
                className="accent-emerald-600 rounded"
              />
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>Auto-delete audio after listening</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoTranscribe}
                onChange={(e) => setAutoTranscribe(e.target.checked)}
                className="accent-emerald-600 rounded"
              />
              <FileText className="w-3.5 h-3.5 text-emerald-500" />
              <span>Transcribe voice note (Optional)</span>
            </label>

            {burnAfterListening && autoTranscribe && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keepTranscriptAfterBurn}
                  onChange={(e) => setKeepTranscriptAfterBurn(e.target.checked)}
                  className="accent-emerald-600 rounded"
                />
                <span>Keep text transcript after audio burns</span>
              </label>
            )}
          </div>
        </>
      )}
    </div>
  );
}
