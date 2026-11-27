import { ArrowDownLeft, ArrowUpRight, Phone, Video } from 'lucide-react';
import type { CallRecord, ChatRoom, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { formatDuration, formatExactTimestamp } from '../lib/format';

interface CallsPaneProps {
  currentUserId: string;
  calls: CallRecord[];
  rooms: ChatRoom[];
  users: Record<string, UserProfile>;
  onStartCall: (chatId: string, peerId: string, mode: 'audio' | 'video') => void;
}

export function CallsPane({
  currentUserId,
  calls,
  rooms,
  users,
  onStartCall,
}: CallsPaneProps) {
  const directRooms = rooms.filter((r) => r.type === 'direct');

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          Encrypted Calls
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Peer-to-peer WebRTC audio &amp; video
        </p>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
        {/* Quick Call Contacts */}
        <section className="p-4 space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Start Encrypted Call
          </h3>
          <div className="space-y-1.5">
            {directRooms.map((room) => {
              const peerId = room.participantIds.find((id) => id !== currentUserId) ?? '';
              const peer = users[peerId];
              if (!peer) return null;
              return (
                <div
                  key={room.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-[#16202B] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={peer.avatar}
                      name={peer.name}
                      size="sm"
                      online={peer.online}
                      showPresence
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {peer.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {peer.online ? 'Available for live WebRTC' : 'Offline'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartCall(room.id, peer.id, 'audio')}
                      title={`Audio call ${peer.name}`}
                      className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartCall(room.id, peer.id, 'video')}
                      title={`Video call ${peer.name}`}
                      className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Call History */}
        <section className="p-4 space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Recent Call History ({calls.length})
          </h3>
          {calls.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              No calls logged yet.
            </p>
          ) : (
            <div className="space-y-2">
              {calls.map((call) => {
                const outgoing = call.callerId === currentUserId;
                const peerId = outgoing ? call.calleeId : call.callerId;
                const peer = users[peerId];
                return (
                  <div
                    key={call.id}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/60 dark:bg-[#16202B]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={peer?.avatar ?? call.peerAvatar}
                        name={peer?.name ?? call.peerName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {peer?.name ?? call.peerName}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {outgoing ? (
                            <ArrowUpRight className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <ArrowDownLeft
                              className={`w-3 h-3 ${
                                call.status === 'missed' || call.status === 'declined'
                                  ? 'text-rose-500'
                                  : 'text-sky-500'
                              }`}
                            />
                          )}
                          <span>
                            {call.mode === 'video' ? 'Video' : 'Audio'} · {call.status} ·{' '}
                            {formatDuration(call.durationSec)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {formatExactTimestamp(call.startedAt)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onStartCall(call.chatId, peerId, call.mode)}
                      title="Call back"
                      className="p-2 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer shrink-0"
                    >
                      {call.mode === 'video' ? (
                        <Video className="w-4 h-4" />
                      ) : (
                        <Phone className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
