import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ActiveCallState } from '../types';
import { Avatar } from './Avatar';
import { formatDuration } from '../lib/format';

interface CallOverlayProps {
  call: ActiveCallState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  mediaError: string | null;
  onAcceptIncoming: () => void;
  onDeclineIncoming: () => void;
  onEndCall: (durationSec: number) => void;
  onToggleMode: () => void;
}

export function CallOverlay({
  call,
  localStream,
  remoteStream,
  mediaError,
  onAcceptIncoming,
  onDeclineIncoming,
  onEndCall,
  onToggleMode,
}: CallOverlayProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(call.mode === 'audio');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [screenSharing, setScreenSharing] = useState(false);

  useEffect(() => {
    setCameraOff(call.mode === 'audio');
  }, [call.mode]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, cameraOff]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (call.status !== 'connected' && call.status !== 'connecting') return;
    const interval = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [call.status]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (localStream) {
      localStream.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    setCameraOff(next);
    if (localStream) {
      localStream.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    onToggleMode();
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      setScreenSharing(false);
      if (localVideoRef.current && localStream) {
        localVideoRef.current.srcObject = localStream;
      }
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      setScreenSharing(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream;
      }
      const track = displayStream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          setScreenSharing(false);
          if (localVideoRef.current && localStream) {
            localVideoRef.current.srcObject = localStream;
          }
        };
      }
    } catch {
      // User dismissed screen picker
    }
  };

  // Compact incoming call prompt if ringing & incoming
  if (call.direction === 'incoming' && call.status === 'ringing') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
        <div className="w-full max-w-sm rounded-2xl bg-[#111922] border border-slate-800 p-6 text-center space-y-5 shadow-2xl text-slate-100">
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>End-to-end encrypted {call.mode} call</span>
          </div>

          <div className="flex flex-col items-center gap-3">
            <Avatar src={call.peerAvatar} name={call.peerName} size="xl" />
            <div>
              <h3 className="text-lg font-display font-semibold">{call.peerName}</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Incoming {call.mode === 'video' ? 'video' : 'voice'} call · Safety code{' '}
                <span className="font-mono text-slate-200">{call.safetyCode}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-5 pt-2">
            <button
              type="button"
              onClick={onDeclineIncoming}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <span className="w-13 h-13 rounded-full bg-rose-600 group-hover:bg-rose-500 text-white flex items-center justify-center transition-colors">
                <PhoneOff className="w-5 h-5" />
              </span>
              <span className="text-xs text-slate-400">Decline</span>
            </button>

            <button
              type="button"
              onClick={onAcceptIncoming}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <span className="w-13 h-13 rounded-full bg-emerald-600 group-hover:bg-emerald-500 text-white flex items-center justify-center transition-colors">
                {call.mode === 'video' ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
              </span>
              <span className="text-xs text-slate-400">Accept</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#0B1117] text-slate-100 flex flex-col">
      {/* Top call bar */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <Avatar src={call.peerAvatar} name={call.peerName} size="sm" />
          <div>
            <h3 className="text-sm font-display font-semibold">{call.peerName}</h3>
            <p className="text-xs text-slate-400 tabular-nums">
              {call.status === 'ringing'
                ? 'Ringing peer...'
                : call.status === 'connecting'
                ? 'Negotiating DTLS-SRTP keys...'
                : `Encrypted ${call.mode} call · ${formatDuration(elapsedSec)}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-emerald-400 font-mono tabular-nums">
          <ShieldCheck className="w-4 h-4" />
          <span>DTLS-SRTP · {call.safetyCode}</span>
        </div>
      </div>

      {/* Main media viewport */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden p-6">
        {remoteStream && remoteStream.getVideoTracks().length > 0 ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full max-w-5xl rounded-2xl object-cover bg-slate-900 border border-slate-800"
          />
        ) : (
          <div className="flex flex-col items-center gap-4 text-center max-w-md">
            <Avatar src={call.peerAvatar} name={call.peerName} size="xl" />
            <div className="space-y-1">
              <p className="text-xl font-display font-semibold">{call.peerName}</p>
              <p className="text-sm text-slate-400 tabular-nums">
                {call.status === 'ringing'
                  ? 'Waiting for contact to answer on their device (open a second tab as this contact to connect live WebRTC media).'
                  : `Live encrypted ${call.mode} channel · ${formatDuration(elapsedSec)}`}
              </p>
            </div>
            {mediaError && (
              <p className="text-xs text-amber-400 bg-amber-950/50 border border-amber-500/30 rounded-lg px-3 py-2">
                {mediaError}
              </p>
            )}
          </div>
        )}

        {/* Remote audio element when audio-only */}
        {remoteStream && remoteStream.getVideoTracks().length === 0 && (
          <audio ref={remoteVideoRef as unknown as React.RefObject<HTMLAudioElement>} autoPlay />
        )}

        {/* Local Picture-in-Picture Camera Preview */}
        {!cameraOff && (localStream || screenSharing) && (
          <div className="absolute bottom-6 right-6 w-52 sm:w-64 aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shadow-2xl">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-2 left-2 text-[11px] font-medium px-2 py-0.5 rounded bg-black/65 text-white">
              {screenSharing ? 'Screen Share' : 'You'}
            </span>
          </div>
        )}
      </div>

      {/* Bottom controls */}
      <div className="px-6 py-5 border-t border-slate-800/80 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={toggleMute}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            muted
              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
          }`}
          title={muted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={toggleCamera}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            cameraOff
              ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
          title={cameraOff ? 'Turn camera on' : 'Turn camera off'}
        >
          {cameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={toggleScreenShare}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            screenSharing
              ? 'bg-sky-600 text-white'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
          }`}
          title="Share screen"
        >
          <MonitorUp className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => onEndCall(elapsedSec)}
          className="px-6 h-12 rounded-full bg-rose-600 hover:bg-rose-500 text-white inline-flex items-center gap-2 text-sm font-medium transition-colors cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" />
          <span>End Call</span>
        </button>
      </div>
    </div>
  );
}
