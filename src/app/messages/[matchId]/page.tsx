'use client';

import {
  FormEvent,
  Fragment,
  type TouchEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import MemberNav from '@/components/MemberNav';
import { VeloMark } from '@/components/VeloLogo';
import type { MemberProfileModalData } from '@/components/MemberProfileModal';

const ReportDialog = dynamic(() => import('@/components/ReportDialog'), { ssr: false });
const MemberProfileModal = dynamic(() => import('@/components/MemberProfileModal'), { ssr: false });
const CallCreditsSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(m => m.CallCreditsSheet),
  { ssr: false }
);
const TierPerksSheet = dynamic(
  () => import('@/components/SwipeExtrasModals').then(m => m.TierPerksSheet),
  { ssr: false }
);
import { loadMemberSettings, patchMemberSettings } from '@/lib/member-settings';
import { triggerPushNotification } from '@/lib/push-client';
import { ChatThreadSkeleton } from '@/components/VeloLoader';
import { isOptimizableImageUrl } from '@/lib/image-optimize';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type VeloSettingsState,
} from '@/lib/velo-local';
import { getCuratedSpotsForCity, type CuratedDateSpot } from '@/lib/curated-date-spots';
import {
  buildSmsShareUrl,
  buildWhatsAppShareUrl,
  generateQuietThreadIcebreaker,
} from '@/lib/social-helpers';
import {
  inspectIncomingMessageSafety,
  triggerHaptic,
  type MessageSafetyTip,
} from '@/lib/safety-filter';
import { formatPresenceStatus, useOnlineUsers } from '@/lib/presence';
import { formatAudioCaptureError, requestMicrophoneStream } from '@/lib/audio-capture';
import { isDeviceOffline } from '@/lib/pwa-install';

type QueuedChatMessage = {
  id: string;
  body: string;
  replyToId: string | null;
};

function isLikelyNetworkSendError(err: unknown): boolean {
  if (isDeviceOffline()) return true;
  if (!err || typeof err !== 'object') return false;
  const maybeCode = (err as { code?: unknown }).code;
  if (typeof maybeCode === 'string' && /^(42|22|23|PGRST)/i.test(maybeCode)) return false;
  const msg =
    err instanceof Error
      ? err.message
      : typeof (err as { message?: unknown }).message === 'string'
        ? String((err as { message?: unknown }).message)
        : '';
  return /(failed to fetch|networkerror|network request failed|load failed|err_internet|timed out|timeout|aborted)/i.test(
    msg
  );
}

function getReadableErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === 'object') {
    const maybeMsg = (err as { message?: unknown }).message;
    if (typeof maybeMsg === 'string' && maybeMsg.trim()) return maybeMsg.trim();
  }
  return fallback;
}

type Message = {
  id: string;
  match_id: string;
  sender_id: string;
  body: string;
  reply_to_id?: string | null;
  created_at: string;
  liked_by_me?: boolean;
  liked_by_them?: boolean;
};
type MessageReactionRow = {
  message_id: string;
  user_id: string;
  reaction?: string;
  created_at?: string;
};
type DateInviteStatus = 'pending' | 'accepted' | 'declined' | 'rescheduled' | 'cancelled';
type DateInvite = {
  id: string;
  match_id: string;
  sender_id: string;
  activity: string;
  place: string;
  proposed_at: string;
  note?: string | null;
  venue_perk?: string | null;
  status: DateInviteStatus;
  responder_id?: string | null;
  created_at: string;
  updated_at?: string;
};
type DateFeedbackItem = {
  invite_id: string;
  did_meet: boolean;
  would_see_again?: boolean | null;
  no_show?: boolean;
};
type DateSafetyCheckinItem = {
  invite_id: string;
  token: string;
  contact_label?: string | null;
  safe_confirmed_at?: string | null;
  expires_at: string;
};
type ConversationReadRow = {
  match_id: string;
  user_id: string;
  last_read_at: string;
};
type VibeCallType = 'audio' | 'video';
type VibeCallState = 'idle' | 'ringing-out' | 'ringing-in' | 'connecting' | 'connected';
type IncomingVibeCall = {
  callId: string;
  dbCallId?: string | null;
  callerId: string;
  callType: VibeCallType;
  sdp: RTCSessionDescriptionInit;
};
type TimelineItem =
  | { kind: 'message'; id: string; created_at: string; message: Message }
  | { kind: 'invite'; id: string; created_at: string; invite: DateInvite };
type PersonExtras = {
  zodiac?: string;
  lookingForGoal?: string;
  [key: string]: unknown;
};
type Person = MemberProfileModalData & {
  city: string;
  interests?: string[];
  profile_extras?: PersonExtras;
};

const DATE_ACTIVITIES = [
  'Coffee',
  'Dinner',
  'Drinks',
  'Gallery / Walk',
  'Live Music',
  'Game Night',
] as const;

function mapSpotActivityToForm(activity: CuratedDateSpot['activity']): string {
  if (activity === 'Walk' || activity === 'Gallery') return 'Gallery / Walk';
  if (activity === 'Activity') return 'Game Night';
  return activity;
}

const VIBE_CHECK_MAX_SECONDS = 300;
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
};

const ZODIAC_GLYPHS: Record<string, string> = {
  Aries: '♈',
  Taurus: '♉',
  Gemini: '♊',
  Cancer: '♋',
  Leo: '♌',
  Virgo: '♍',
  Libra: '♎',
  Scorpio: '♏',
  Sagittarius: '♐',
  Capricorn: '♑',
  Aquarius: '♒',
  Pisces: '♓',
};

function defaultDateTimeValue(): string {
  const target = new Date(Date.now() + 24 * 60 * 60 * 1000);
  target.setHours(19, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

type QuickDatePreset = 'tonight' | 'tomorrow' | 'saturday';

function resolveQuickDateValue(preset: QuickDatePreset): string {
  const now = new Date();
  const target = new Date(now.getTime());
  if (preset === 'tonight') {
    if (now.getHours() >= 19) {
      target.setDate(target.getDate() + 1);
    }
    target.setHours(19, 0, 0, 0);
  } else if (preset === 'tomorrow') {
    target.setDate(target.getDate() + 1);
    target.setHours(18, 0, 0, 0);
  } else {
    const day = target.getDay();
    const diff = (6 - day + 7) % 7 || 7;
    target.setDate(target.getDate() + diff);
    target.setHours(15, 0, 0, 0);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

function formatCallTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatDateInviteTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date TBD';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const QUICK_EMOJIS = [
  '😊',
  '😂',
  '❤️',
  '🔥',
  '😍',
  '🥰',
  '🙌',
  '✨',
  '☕',
  '🥂',
  '👀',
  '😅',
  '💬',
  '🎉',
] as const;

const SWIPE_REPLY_TRIGGER_PX = 52;
const SWIPE_REPLY_MAX_PX = 76;

function getDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatDayChip(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return 'Today';

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return 'Yesterday';

  const diffDays = Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays >= 0 && diffDays < 6) {
    return date.toLocaleDateString(undefined, { weekday: 'long' });
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function MessageTickIcon({ pending, read }: { pending: boolean; read: boolean }) {
  if (pending) {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="dm-tick"
        aria-label="Sending"
      >
        <polyline points="3.5 8.5 6.5 11.5 12.5 5" />
      </svg>
    );
  }
  return (
    <svg
      width="15"
      height="13"
      viewBox="0 0 18 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`dm-tick${read ? ' is-read' : ''}`}
      aria-label={read ? 'Read' : 'Delivered'}
    >
      <polyline points="1.5 7.5 4.7 10.7 10.6 3.8" />
      <polyline points="6.6 7.5 9.8 10.7 15.8 3.8" />
    </svg>
  );
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear()).slice(-2)}`;
}

function BrandVerifiedTick({ size = 19 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label="Official verified account"
      style={{ display: 'inline-block', flexShrink: 0 }}
    >
      <path
        d="M12 1.8 14.9 3.6 18.3 3.4 19.6 6.6 22.3 8.8 21.5 12 22.3 15.2 19.6 17.4 18.3 20.6 14.9 20.4 12 22.2 9.1 20.4 5.7 20.6 4.4 17.4 1.7 15.2 2.5 12 1.7 8.8 4.4 6.6 5.7 3.4 9.1 3.6 12 1.8Z"
        fill="#141414"
      />
      <path
        d="m8.4 12.2 2.4 2.4 4.9-5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function ConversationPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const router = useRouter();
  const [userId, setUserId] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [dateInvites, setDateInvites] = useState<DateInvite[]>([]);
  const [matchedAt, setMatchedAt] = useState<string | null>(null);
  const [partnerLastReadAt, setPartnerLastReadAt] = useState<string | null>(null);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [unsendingId, setUnsendingId] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [likedByThemIds, setLikedByThemIds] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [dateActivity, setDateActivity] = useState<string>('Coffee');
  const [datePlace, setDatePlace] = useState('');
  const [dateWhen, setDateWhen] = useState(defaultDateTimeValue);
  const [dateNote, setDateNote] = useState('');
  const [dateVenuePerk, setDateVenuePerk] = useState('');
  const [quickDatePreset, setQuickDatePreset] = useState<QuickDatePreset>('tonight');
  const [busyDate, setBusyDate] = useState(false);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [dateCheckinsByInvite, setDateCheckinsByInvite] = useState<Record<string, DateSafetyCheckinItem>>({});
  const [dateFeedbackByInvite, setDateFeedbackByInvite] = useState<Record<string, DateFeedbackItem>>({});
  const [busySafetyId, setBusySafetyId] = useState<string | null>(null);
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const [icebreakerDismissed, setIcebreakerDismissed] = useState(false);
  const [openIcebreakerFromUrl, setOpenIcebreakerFromUrl] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [unmatchOpen, setUnmatchOpen] = useState(false);
  const [busyBlock, setBusyBlock] = useState(false);
  const [busyUnmatch, setBusyUnmatch] = useState(false);
  const [notice, setNotice] = useState('');
  const [settings, setSettings] = useState<VeloSettingsState>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [swipeReply, setSwipeReply] = useState<{ id: string; dx: number; armed: boolean } | null>(null);
  const [unreadDivider, setUnreadDivider] = useState<{ firstMessageId: string; count: number } | null>(null);
  const [expandedInvites, setExpandedInvites] = useState<Record<string, boolean>>({});
  const [partnerLiveIso, setPartnerLiveIso] = useState<string | null>(null);
  const onlineUsers = useOnlineUsers();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOpenIcebreakerFromUrl(new URLSearchParams(window.location.search).get('icebreaker') === '1');
    }
  }, []);

  // 5-minute Audio / Video Vibe Check WebRTC state
  const [callState, setCallState] = useState<VibeCallState>('idle');
  const [callType, setCallType] = useState<VibeCallType>('audio');
  const [incomingCall, setIncomingCall] = useState<IncomingVibeCall | null>(null);
  const [callMuted, setCallMuted] = useState(false);
  const [callCameraOff, setCallCameraOff] = useState(false);
  const [callSecondsLeft, setCallSecondsLeft] = useState(VIBE_CHECK_MAX_SECONDS);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [callAccess, setCallAccess] = useState<{
    tier: string;
    hasUnlimitedCalls: boolean;
    callCredits: number;
  }>({
    tier: 'free',
    hasUnlimitedCalls: false,
    callCredits: 0,
  });
  const [callCreditsOpen, setCallCreditsOpen] = useState<VibeCallType | null>(null);
  const [tierUpgradeOpen, setTierUpgradeOpen] = useState(false);

  const accessTokenRef = useRef<string | null>(null);
  const messageIdsRef = useRef<Set<string>>(new Set());
  const canvasRef = useRef<HTMLElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const initialPositionedMatchRef = useRef<string | null>(null);
  const userScrolledUpRef = useRef(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);
  const typingExpireRef = useRef<number | null>(null);
  const lastTypingSentAtRef = useRef(0);
  const highlightTimerRef = useRef<number | null>(null);
  const swipeTouchRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    locked: 'none' | 'x' | 'y';
    armed: boolean;
    dx: number;
  } | null>(null);
  const lastTapRef = useRef<{ id: string; ts: number } | null>(null);
  const lastDoubleLikeRef = useRef<{ id: string; ts: number } | null>(null);
  const unreadCapturedMatchRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!emojiOpen) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.dm-emoji-tray') && !target?.closest('.dm-composer-bar')) {
        setEmojiOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setEmojiOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [emojiOpen]);

  const jumpToMessage = useCallback((targetId: string) => {
    const el = document.getElementById(`dm-msg-${targetId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgId(curr => (curr === targetId ? null : curr));
    }, 1450);
  }, []);

  const callStateRef = useRef<VibeCallState>('idle');
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const ringTimeoutRef = useRef<number | null>(null);
  const callCountdownRef = useRef<number | null>(null);
  const activeCallIdRef = useRef<string | null>(null);
  const callDbIdRef = useRef<string | null>(null);
  const callConnectedAtRef = useRef<number | null>(null);
  const pendingCallAfterBuyRef = useRef<VibeCallType | null>(null);
  const paidCallCreditIdRef = useRef<string | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    messageIdsRef.current = new Set(messages.map(m => m.id));
  }, [messages]);

  const [dmViewportHeight, setDmViewportHeight] = useState<string | null>(null);
  const [queuedMessages, setQueuedMessages] = useState<QueuedChatMessage[]>([]);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [dismissedSafetyCodes, setDismissedSafetyCodes] = useState<string[]>([]);
  const queuedMessagesRef = useRef<QueuedChatMessage[]>([]);
  useEffect(() => {
    queuedMessagesRef.current = queuedMessages;
  }, [queuedMessages]);

  const activeSafetyTip = useMemo<MessageSafetyTip | null>(() => {
    if (!userId || messages.length === 0) return null;
    const incoming = messages.filter(m => m.sender_id !== userId).slice(0, 4);
    for (let i = 0; i < incoming.length; i += 1) {
      const tip = inspectIncomingMessageSafety(incoming[i].body, i);
      if (tip && !dismissedSafetyCodes.includes(tip.code)) {
        return tip;
      }
    }
    return null;
  }, [messages, userId, dismissedSafetyCodes]);

  const quickDateSpots = useMemo<CuratedDateSpot[]>(() => {
    if (!person) return [];
    return getCuratedSpotsForCity(person.city).spots.slice(0, 2);
  }, [person]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const syncHeight = () => {
      setDmViewportHeight(`${Math.round(vv.height)}px`);
    };
    syncHeight();
    vv.addEventListener('resize', syncHeight);
    vv.addEventListener('scroll', syncHeight);
    return () => {
      vv.removeEventListener('resize', syncHeight);
      vv.removeEventListener('scroll', syncHeight);
    };
  }, []);

  const updateCallSessionStatus = useCallback(
    async (status: 'connected' | 'ended' | 'declined' | 'missed') => {
      const dbCallId = callDbIdRef.current;
      if (!dbCallId) return;
      const nowMs = Date.now();
      const durationSeconds =
        callConnectedAtRef.current && (status === 'ended' || status === 'missed')
          ? Math.max(0, Math.round((nowMs - callConnectedAtRef.current) / 1000))
          : 0;
      const patch: Record<string, unknown> = { status };
      if (status === 'ended' || status === 'declined' || status === 'missed') {
        patch.ended_at = new Date(nowMs).toISOString();
        patch.duration_seconds = durationSeconds;
      }
      try {
        await createClient().from('call_sessions').update(patch).eq('id', dbCallId);
      } catch {
        // Non-blocking audit update
      }
    },
    []
  );

  const refreshCallAccess = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc('get_my_call_access');
      if (!rpcError && data && typeof data === 'object') {
        const row = data as {
          tier?: string;
          has_unlimited_calls?: boolean;
          call_credits?: number;
        };
        const tier = String(row.tier || 'free').toLowerCase();
        setCallAccess({
          tier,
          hasUnlimitedCalls: Boolean(row.has_unlimited_calls) || tier === 'plus' || tier === 'gold' || tier === 'platinum',
          callCredits: Math.max(0, Number(row.call_credits ?? 0)),
        });
        return;
      }
      if (rpcError && (/PGRST202|42883/i.test(String((rpcError as { code?: unknown }).code || '')) || /does not exist|could not find the function/i.test(rpcError.message))) {
        const { data: statusData } = await supabase.rpc('get_my_membership_status');
        const tier = String((statusData as { tier?: string } | null)?.tier || 'free').toLowerCase();
        const unlimited = tier === 'plus' || tier === 'gold' || tier === 'platinum';
        setCallAccess(curr => ({
          tier,
          hasUnlimitedCalls: unlimited,
          callCredits: curr.callCredits,
        }));
      }
    } catch {
      // Non-blocking call balance refresh
    }
  }, []);

  const refundPendingCallCredit = useCallback(async (): Promise<boolean> => {
    const refundCallId = paidCallCreditIdRef.current;
    if (!refundCallId || callConnectedAtRef.current) {
      paidCallCreditIdRef.current = null;
      return false;
    }
    paidCallCreditIdRef.current = null;
    try {
      const { data, error: refundError } = await createClient().rpc('refund_unconnected_velo_call', {
        p_call_id: refundCallId,
      });
      if (!refundError && data && typeof data === 'object') {
        const row = data as { refunded?: boolean; call_credits?: number };
        if (typeof row.call_credits === 'number') {
          setCallAccess(curr => ({ ...curr, callCredits: Math.max(0, row.call_credits!) }));
        } else if (row.refunded) {
          setCallAccess(curr => ({ ...curr, callCredits: curr.callCredits + 1 }));
        }
        return Boolean(row.refunded);
      }
    } catch {
      // Non-blocking refund safeguard
    }
    return false;
  }, []);

  const attachMediaElements = useCallback(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
      if (remoteStreamRef.current) {
        void remoteAudioRef.current.play().catch(() => undefined);
      }
    }
  }, []);

  const cleanupCallResources = useCallback(() => {
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (callCountdownRef.current !== null) {
      window.clearInterval(callCountdownRef.current);
      callCountdownRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach(track => track.stop());
      remoteStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    pendingIceCandidatesRef.current = [];
    activeCallIdRef.current = null;
    callDbIdRef.current = null;
    callConnectedAtRef.current = null;
    callStateRef.current = 'idle';
    setCallState('idle');
    setIncomingCall(null);
    setCallMuted(false);
    setCallCameraOff(false);
    setHasRemoteVideo(false);
    setCallSecondsLeft(VIBE_CHECK_MAX_SECONDS);
  }, []);

  useEffect(() => {
    attachMediaElements();
  }, [attachMediaElements, callState, callType, hasRemoteVideo]);

  useEffect(() => {
    return () => {
      cleanupCallResources();
      if (typingExpireRef.current !== null) {
        window.clearTimeout(typingExpireRef.current);
      }
    };
  }, [cleanupCallResources]);

  const flushPendingIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceCandidatesRef.current];
    pendingIceCandidatesRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const fetchRtcConfig = useCallback(async (): Promise<RTCConfiguration> => {
    const token = accessTokenRef.current;
    if (!token) return RTC_CONFIG;
    try {
      const res = await fetch('/api/calls/ice', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return RTC_CONFIG;
      const body = (await res.json().catch(() => null)) as { iceServers?: RTCIceServer[] } | null;
      if (body && Array.isArray(body.iceServers) && body.iceServers.length > 0) {
        return { iceServers: body.iceServers };
      }
    } catch {
      // Fall back to default STUN config when ICE lookup fails or times out
    }
    return RTC_CONFIG;
  }, []);

  const createPeerConnection = useCallback(
    (callId: string, stream: MediaStream, rtcConfig: RTCConfiguration = RTC_CONFIG) => {
      const pc = new RTCPeerConnection(rtcConfig);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      pcRef.current = pc;

      stream.getTracks().forEach(track => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = event => {
        const incomingTracks =
          event.streams && event.streams[0] ? event.streams[0].getTracks() : [event.track];
        incomingTracks.forEach(track => {
          if (!remoteStream.getTracks().some(existing => existing.id === track.id)) {
            remoteStream.addTrack(track);
          }
          if (track.kind === 'video') {
            setHasRemoteVideo(true);
          }
        });
        attachMediaElements();
      };

      pc.onicecandidate = event => {
        if (!event.candidate || !channelRef.current || !userId) return;
        void channelRef.current.send({
          type: 'broadcast',
          event: 'call:ice',
          payload: {
            callId,
            senderId: userId,
            candidate: event.candidate.toJSON(),
          },
        });
      };

      pc.onconnectionstatechange = () => {
        if (activeCallIdRef.current !== callId) return;
        if (pc.connectionState === 'connected') {
          if (ringTimeoutRef.current !== null) {
            window.clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          if (!callConnectedAtRef.current) {
            callConnectedAtRef.current = Date.now();
            paidCallCreditIdRef.current = null;
            void updateCallSessionStatus('connected');
          }
          callStateRef.current = 'connected';
          setCallState('connected');
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          const hadConnected = Boolean(callConnectedAtRef.current);
          void updateCallSessionStatus(hadConnected ? 'ended' : 'missed');
          cleanupCallResources();
          if (!hadConnected && paidCallCreditIdRef.current) {
            void refundPendingCallCredit().then(refunded => {
              setNotice(
                refunded
                  ? 'Vibe Check call could not connect. Call credit refunded.'
                  : 'Vibe Check call ended.'
              );
            });
          } else {
            setNotice('Vibe Check call ended.');
          }
        }
      };

      attachMediaElements();
      return pc;
    },
    [attachMediaElements, cleanupCallResources, refundPendingCallCredit, updateCallSessionStatus, userId]
  );

  const endCall = useCallback(
    (customNotice?: string) => {
      const callId = activeCallIdRef.current;
      const hadConnected = Boolean(callConnectedAtRef.current);
      if (callId && channelRef.current && userId) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'call:hangup',
          payload: { callId, senderId: userId },
        });
      }
      void updateCallSessionStatus(hadConnected ? 'ended' : 'missed');
      cleanupCallResources();
      if (!hadConnected && paidCallCreditIdRef.current) {
        void refundPendingCallCredit().then(refunded => {
          const suffix = refunded ? ' Call credit refunded.' : '';
          if (customNotice) {
            setNotice(`${customNotice}${suffix}`);
          } else if (refunded) {
            setNotice('Vibe Check cancelled. Call credit refunded.');
          }
        });
      } else if (customNotice) {
        setNotice(customNotice);
      }
    },
    [cleanupCallResources, refundPendingCallCredit, updateCallSessionStatus, userId]
  );

  useEffect(() => {
    if (callState !== 'connected') {
      if (callCountdownRef.current !== null) {
        window.clearInterval(callCountdownRef.current);
        callCountdownRef.current = null;
      }
      return;
    }
    setCallSecondsLeft(VIBE_CHECK_MAX_SECONDS);
    callCountdownRef.current = window.setInterval(() => {
      setCallSecondsLeft(prev => {
        if (prev <= 1) {
          window.clearInterval(callCountdownRef.current ?? undefined);
          callCountdownRef.current = null;
          endCall('5-minute Vibe Check complete. Feel free to plan a date!');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (callCountdownRef.current !== null) {
        window.clearInterval(callCountdownRef.current);
        callCountdownRef.current = null;
      }
    };
  }, [callState, endCall]);

  async function startVibeCall(nextType: VibeCallType) {
    if (!userId || !person || !channelRef.current || callStateRef.current !== 'idle') return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Audio and video Vibe Check calls require a browser with microphone/camera access.');
      return;
    }
    setError('');
    setNotice('');
    paidCallCreditIdRef.current = null;

    const supabase = createClient();
    let preCreatedDbCallId: string | null = null;

    try {
      const { data: creditData, error: creditError } = await supabase.rpc('consume_velo_call_credit', {
        p_match_id: matchId,
        p_call_type: nextType,
      });

      if (creditError) {
        const missingRpc =
          /PGRST202|42883/i.test(String((creditError as { code?: unknown }).code || '')) ||
          /does not exist|could not find the function/i.test(creditError.message);
        if (missingRpc) {
          const { data: statusData } = await supabase.rpc('get_my_membership_status');
          const tier = String((statusData as { tier?: string } | null)?.tier || 'free').toLowerCase();
          const hasPaid = tier === 'plus' || tier === 'gold' || tier === 'platinum';
          if (!hasPaid) {
            pendingCallAfterBuyRef.current = nextType;
            setCallCreditsOpen(nextType);
            return;
          }
        } else {
          throw creditError;
        }
      } else {
        const authResult = creditData as {
          allowed?: boolean;
          mode?: 'unlimited' | 'credit';
          call_id?: string | null;
          call_credits?: number;
        } | null;

        if (!authResult?.allowed) {
          setCallAccess(curr => ({
            ...curr,
            callCredits: Math.max(0, Number(authResult?.call_credits ?? 0)),
          }));
          pendingCallAfterBuyRef.current = nextType;
          setCallCreditsOpen(nextType);
          return;
        }

        setCallAccess(curr => ({
          ...curr,
          hasUnlimitedCalls: authResult.mode === 'unlimited' ? true : curr.hasUnlimitedCalls,
          callCredits:
            typeof authResult.call_credits === 'number'
              ? Math.max(0, authResult.call_credits)
              : curr.callCredits,
        }));

        if (typeof authResult.call_id === 'string' && authResult.call_id) {
          preCreatedDbCallId = authResult.call_id;
          if (authResult.mode === 'credit') {
            paidCallCreditIdRef.current = authResult.call_id;
          }
        }
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
      }
      const stream = await requestMicrophoneStream({
        video: nextType === 'video' ? { facingMode: 'user' } : false,
      });
      const callId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      localStreamRef.current = stream;
      activeCallIdRef.current = callId;
      callConnectedAtRef.current = null;
      setCallType(nextType);
      setCallMuted(false);
      setCallCameraOff(false);
      callStateRef.current = 'ringing-out';
      setCallState('ringing-out');

      let dbCallId: string | null = preCreatedDbCallId;
      if (dbCallId) {
        callDbIdRef.current = dbCallId;
      } else {
        const { data: sessionRow } = await supabase
          .from('call_sessions')
          .insert({
            match_id: matchId,
            caller_id: userId,
            call_type: nextType,
            status: 'ringing',
          })
          .select('id')
          .maybeSingle();
        if (sessionRow?.id) {
          dbCallId = sessionRow.id as string;
          callDbIdRef.current = dbCallId;
        }
      }

      const rtcConfig = await fetchRtcConfig();
      const pc = createPeerConnection(callId, stream, rtcConfig);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await channelRef.current.send({
        type: 'broadcast',
        event: 'call:offer',
        payload: {
          callId,
          dbCallId,
          callerId: userId,
          callType: nextType,
          sdp: offer,
        },
      });

      if (dbCallId) {
        void triggerPushNotification(
          {
            type: 'vibe_call',
            match_id: matchId,
            call_id: dbCallId,
            preview: nextType,
          },
          accessTokenRef.current
        );
      }

      ringTimeoutRef.current = window.setTimeout(() => {
        if (callStateRef.current === 'ringing-out' && activeCallIdRef.current === callId) {
          endCall(`No answer from ${person.display_name.split(' ')[0]}.`);
        }
      }, 35000);
    } catch (e) {
      if (preCreatedDbCallId) {
        callDbIdRef.current = preCreatedDbCallId;
        await updateCallSessionStatus('missed');
        await refundPendingCallCredit();
      }
      cleanupCallResources();
      setError(
        formatAudioCaptureError(
          e,
          'Microphone or camera permission is needed to start a Vibe Check call.'
        )
      );
    }
  }

  async function acceptIncomingCall() {
    const invite = incomingCall;
    if (!invite || !userId || !channelRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Your browser does not support in-chat audio or video calls.');
      return;
    }
    setError('');
    setNotice('');
    try {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
      }
      const stream = await requestMicrophoneStream({
        video: invite.callType === 'video' ? { facingMode: 'user' } : false,
      });
      localStreamRef.current = stream;
      activeCallIdRef.current = invite.callId;
      callDbIdRef.current = invite.dbCallId ?? null;
      callConnectedAtRef.current = null;
      setIncomingCall(null);
      setCallType(invite.callType);
      setCallMuted(false);
      setCallCameraOff(false);
      callStateRef.current = 'connecting';
      setCallState('connecting');

      const rtcConfig = await fetchRtcConfig();
      const pc = createPeerConnection(invite.callId, stream, rtcConfig);
      await pc.setRemoteDescription(new RTCSessionDescription(invite.sdp));
      await flushPendingIceCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await channelRef.current.send({
        type: 'broadcast',
        event: 'call:answer',
        payload: {
          callId: invite.callId,
          responderId: userId,
          sdp: answer,
        },
      });
    } catch (e) {
      cleanupCallResources();
      setError(
        formatAudioCaptureError(
          e,
          'Could not access microphone or camera for this Vibe Check.'
        )
      );
    }
  }

  function declineIncomingCall() {
    const invite = incomingCall;
    if (!invite) return;
    if (channelRef.current && userId) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'call:decline',
        payload: { callId: invite.callId, senderId: userId },
      });
    }
    callDbIdRef.current = invite.dbCallId ?? null;
    void updateCallSessionStatus('declined');
    cleanupCallResources();
  }

  function toggleCallMute() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !callMuted;
    stream.getAudioTracks().forEach(track => {
      track.enabled = !nextMuted;
    });
    setCallMuted(nextMuted);
  }

  function toggleCallCamera() {
    const stream = localStreamRef.current;
    if (!stream || callType !== 'video') return;
    const nextOff = !callCameraOff;
    stream.getVideoTracks().forEach(track => {
      track.enabled = !nextOff;
    });
    setCallCameraOff(nextOff);
  }

  async function toggleMessageLike(messageId: string) {
    if (!userId || messageId.startsWith('temp-')) return;
    const prevLiked = Boolean(likedIds[messageId]);
    const nextLiked = !prevLiked;

    setLikedIds(curr => {
      const copy = { ...curr };
      if (nextLiked) copy[messageId] = true;
      else delete copy[messageId];
      return copy;
    });

    try {
      const supabase = createClient();
      if (nextLiked) {
        const { error: upsertError } = await supabase
          .from('message_reactions')
          .upsert(
            { message_id: messageId, user_id: userId, reaction: 'heart' },
            { onConflict: 'message_id,user_id' }
          );
        if (upsertError) throw upsertError;
        void triggerPushNotification(
          { type: 'message_reaction', message_id: messageId },
          accessTokenRef.current
        );
      } else {
        const { error: deleteError } = await supabase
          .from('message_reactions')
          .delete()
          .eq('message_id', messageId)
          .eq('user_id', userId);
        if (deleteError) throw deleteError;
      }
    } catch (e) {
      setLikedIds(curr => {
        const rollback = { ...curr };
        if (prevLiked) rollback[messageId] = true;
        else delete rollback[messageId];
        return rollback;
      });
      setError(e instanceof Error ? e.message : 'Could not update your message reaction.');
    }
  }

  async function unsendMessage(messageId: string) {
    if (!userId || messageId.startsWith('temp-') || unsendingId) return;
    setUnsendingId(messageId);
    setError('');
    try {
      const { error: delError } = await createClient().rpc('delete_chat_message', {
        p_message_id: messageId,
      });
      if (delError) throw delError;
      setMessages(current => current.filter(m => m.id !== messageId));
      setReplyingTo(curr => (curr?.id === messageId ? null : curr));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unsend this message.');
    } finally {
      setUnsendingId(null);
    }
  }

  const loadConversation = useCallback(async (silent = false) => {
    if (!matchId || matchId === 'team-velo') {
      if (!silent) setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const supabase = createClient();
      const { data: { session }, error: authError } = await supabase.auth.getSession();
      const user = session?.user;
      if (authError || !user) {
        router.replace('/auth');
        return;
      }
      setUserId(user.id);
      accessTokenRef.current = session.access_token ?? null;
      if (!silent) {
        void refreshCallAccess();
      }

      const shouldCaptureUnread = !silent && unreadCapturedMatchRef.current !== matchId;
      const [bundleRes, memberSettings, prevReadRes] = await Promise.all([
        supabase.rpc('get_conversation_bundle', { p_match_id: matchId }),
        loadMemberSettings(supabase, user.id).catch(() => null),
        shouldCaptureUnread
          ? supabase
              .from('conversation_reads')
              .select('last_read_at')
              .eq('match_id', matchId)
              .eq('user_id', user.id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (bundleRes.error) throw bundleRes.error;
      if (!bundleRes.data) {
        setError('This conversation is not available to your account.');
        return;
      }

      if (memberSettings?.settings) {
        setSettings(normalizeSettings(memberSettings.settings));
      }

      const payload = bundleRes.data as {
        matched_at?: string | null;
        partner_last_read_at?: string | null;
        person?: Person;
        messages?: Message[];
        reactions?: MessageReactionRow[];
        date_invites?: DateInvite[];
        my_date_feedback?: DateFeedbackItem[];
        my_date_checkins?: DateSafetyCheckinItem[];
      };
      if (!payload.person) throw new Error('This member profile is unavailable.');

      setPerson(payload.person);
      setMatchedAt(payload.matched_at ?? null);
      setPartnerLastReadAt(payload.partner_last_read_at ?? null);
      setAvatarBroken(false);
      const msgs = payload.messages ?? [];
      setMessages(msgs);
      setDateInvites(payload.date_invites ?? []);
      setNowMs(Date.now());

      if (shouldCaptureUnread) {
        unreadCapturedMatchRef.current = matchId;
        const prevReadIso =
          !prevReadRes.error && prevReadRes.data && typeof prevReadRes.data.last_read_at === 'string'
            ? prevReadRes.data.last_read_at
            : null;
        const prevReadMs = prevReadIso ? new Date(prevReadIso).getTime() : 0;
        if (prevReadMs > 0) {
          const unreadPartnerMsgs = msgs.filter(
            m => m.sender_id !== user.id && new Date(m.created_at).getTime() > prevReadMs
          );
          if (unreadPartnerMsgs.length > 0) {
            setUnreadDivider({
              firstMessageId: unreadPartnerMsgs[0].id,
              count: unreadPartnerMsgs.length,
            });
          } else {
            setUnreadDivider(null);
          }
        } else {
          setUnreadDivider(null);
        }
      }

      const nextCheckins: Record<string, DateSafetyCheckinItem> = {};
      for (const item of payload.my_date_checkins ?? []) {
        if (item?.invite_id) nextCheckins[item.invite_id] = item;
      }
      setDateCheckinsByInvite(nextCheckins);

      const nextFeedback: Record<string, DateFeedbackItem> = {};
      for (const item of payload.my_date_feedback ?? []) {
        if (item?.invite_id) nextFeedback[item.invite_id] = item;
      }
      setDateFeedbackByInvite(nextFeedback);

      const nextMine: Record<string, boolean> = {};
      const nextTheirs: Record<string, boolean> = {};
      for (const msg of msgs) {
        if (msg.liked_by_me) nextMine[msg.id] = true;
        if (msg.liked_by_them) nextTheirs[msg.id] = true;
      }
      for (const reaction of payload.reactions ?? []) {
        if (reaction.user_id === user.id) nextMine[reaction.message_id] = true;
        else nextTheirs[reaction.message_id] = true;
      }
      setLikedIds(nextMine);
      setLikedByThemIds(nextTheirs);

      void supabase
        .from('conversation_reads')
        .upsert(
          {
            match_id: matchId,
            user_id: user.id,
            last_read_at: new Date().toISOString(),
          },
          { onConflict: 'match_id,user_id' }
        )
        .then(() => undefined, () => undefined);
    } catch (e) {
      if (!silent) {
        setError(e instanceof Error ? e.message : 'Could not open this conversation.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [matchId, refreshCallAccess, router]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.inbox-menu-wrap')) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    void loadConversation(false);
    if (!matchId || matchId === 'team-velo') return;
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void loadConversation(true);
      }
    };
    const onOnline = () => {
      void loadConversation(true);
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('online', onOnline);
    };
  }, [loadConversation, matchId]);

  useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      accessTokenRef.current = session?.access_token ?? null;
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!matchId || matchId === 'team-velo' || !userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`conversation-${matchId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `match_id=eq.${matchId}`,
        },
        payload => {
          const incoming = payload.new as Message;
          setMessages(current =>
            current.some(message => message.id === incoming.id) ? current : [...current, incoming]
          );
          if (incoming.sender_id !== userId) {
            setPartnerTyping(false);
            setPartnerLiveIso(new Date().toISOString());
            void supabase.from('conversation_reads').upsert(
              {
                match_id: matchId,
                user_id: userId,
                last_read_at: new Date().toISOString(),
              },
              { onConflict: 'match_id,user_id' }
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `match_id=eq.${matchId}`,
        },
        payload => {
          const deleted = payload.old as Partial<Message>;
          if (!deleted?.id) return;
          setMessages(current => current.filter(m => m.id !== deleted.id));
          setReplyingTo(curr => (curr?.id === deleted.id ? null : curr));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_reactions',
        },
        payload => {
          const row = payload.new as MessageReactionRow;
          if (!row?.message_id || !messageIdsRef.current.has(row.message_id)) return;
          if (row.user_id === userId) {
            setLikedIds(curr => (curr[row.message_id] ? curr : { ...curr, [row.message_id]: true }));
          } else {
            setLikedByThemIds(curr => (curr[row.message_id] ? curr : { ...curr, [row.message_id]: true }));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'message_reactions',
        },
        payload => {
          const oldRow = payload.old as Partial<MessageReactionRow>;
          if (!oldRow?.message_id || !messageIdsRef.current.has(oldRow.message_id)) return;
          if (oldRow.user_id === userId) {
            setLikedIds(curr => {
              if (!curr[oldRow.message_id!]) return curr;
              const copy = { ...curr };
              delete copy[oldRow.message_id!];
              return copy;
            });
          } else {
            setLikedByThemIds(curr => {
              if (!curr[oldRow.message_id!]) return curr;
              const copy = { ...curr };
              delete copy[oldRow.message_id!];
              return copy;
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_reads',
          filter: `match_id=eq.${matchId}`,
        },
        payload => {
          const readRow = payload.new as Partial<ConversationReadRow>;
          if (!readRow?.user_id || readRow.user_id === userId || !readRow.last_read_at) return;
          setPartnerLastReadAt(readRow.last_read_at);
          setPartnerLiveIso(readRow.last_read_at);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'date_invites',
          filter: `match_id=eq.${matchId}`,
        },
        payload => {
          if (payload.eventType === 'INSERT') {
            const created = payload.new as DateInvite;
            setDateInvites(curr => (curr.some(i => i.id === created.id) ? curr : [...curr, created]));
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as DateInvite;
            setDateInvites(curr => curr.map(i => (i.id === updated.id ? updated : i)));
          } else if (payload.eventType === 'DELETE') {
            const oldInvite = payload.old as Partial<DateInvite>;
            if (oldInvite?.id) {
              setDateInvites(curr => curr.filter(i => i.id !== oldInvite.id));
            }
          }
        }
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const signal = payload as { senderId?: string; isTyping?: boolean } | null;
        if (!signal || signal.senderId === userId) return;
        setPartnerTyping(Boolean(signal.isTyping));
        if (signal.isTyping) {
          setPartnerLiveIso(new Date().toISOString());
        }
        if (typingExpireRef.current !== null) {
          window.clearTimeout(typingExpireRef.current);
        }
        if (signal.isTyping) {
          typingExpireRef.current = window.setTimeout(() => {
            setPartnerTyping(false);
          }, 3500);
        }
      })
      .on('broadcast', { event: 'call:offer' }, ({ payload }) => {
        const signal = payload as IncomingVibeCall | null;
        if (!signal || signal.callerId === userId) return;
        if (callStateRef.current !== 'idle') {
          void channel.send({
            type: 'broadcast',
            event: 'call:decline',
            payload: { callId: signal.callId, senderId: userId },
          });
          return;
        }
        activeCallIdRef.current = signal.callId;
        callDbIdRef.current = signal.dbCallId ?? null;
        setIncomingCall(signal);
        setCallType(signal.callType);
        callStateRef.current = 'ringing-in';
        setCallState('ringing-in');
      })
      .on('broadcast', { event: 'call:answer' }, async ({ payload }) => {
        const signal = payload as { callId?: string; responderId?: string; sdp?: RTCSessionDescriptionInit } | null;
        if (!signal || signal.responderId === userId) return;
        if (!signal.callId || signal.callId !== activeCallIdRef.current || !signal.sdp || !pcRef.current) {
          return;
        }
        try {
          callStateRef.current = 'connecting';
          setCallState('connecting');
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await flushPendingIceCandidates(pcRef.current);
        } catch {
          void updateCallSessionStatus('missed');
          cleanupCallResources();
          if (paidCallCreditIdRef.current) {
            void refundPendingCallCredit();
          }
          setError('Could not connect the Vibe Check call.');
        }
      })
      .on('broadcast', { event: 'call:ice' }, async ({ payload }) => {
        const signal = payload as { callId?: string; senderId?: string; candidate?: RTCIceCandidateInit } | null;
        if (!signal || signal.senderId === userId || !signal.candidate) return;
        if (!signal.callId || signal.callId !== activeCallIdRef.current) return;
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } catch {
            // Ignore late ICE candidates
          }
        } else {
          pendingIceCandidatesRef.current.push(signal.candidate);
        }
      })
      .on('broadcast', { event: 'call:decline' }, ({ payload }) => {
        const signal = payload as { callId?: string; senderId?: string } | null;
        if (!signal || signal.senderId === userId) return;
        if (signal.callId && signal.callId === activeCallIdRef.current) {
          void updateCallSessionStatus('declined');
          cleanupCallResources();
          if (paidCallCreditIdRef.current) {
            void refundPendingCallCredit().then(refunded => {
              setNotice(
                refunded
                  ? 'Vibe Check call declined. Call credit refunded.'
                  : 'Vibe Check call declined.'
              );
            });
          } else {
            setNotice('Vibe Check call declined.');
          }
        }
      })
      .on('broadcast', { event: 'call:hangup' }, ({ payload }) => {
        const signal = payload as { callId?: string; senderId?: string } | null;
        if (!signal || signal.senderId === userId) return;
        if (signal.callId && signal.callId === activeCallIdRef.current) {
          const hadConnected = Boolean(callConnectedAtRef.current);
          void updateCallSessionStatus(hadConnected ? 'ended' : 'missed');
          cleanupCallResources();
          if (!hadConnected && paidCallCreditIdRef.current) {
            void refundPendingCallCredit().then(refunded => {
              setNotice(
                refunded
                  ? 'Vibe Check call ended. Call credit refunded.'
                  : 'Vibe Check call ended.'
              );
            });
          } else {
            setNotice('Vibe Check call ended.');
          }
        }
      })
      .subscribe();

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [cleanupCallResources, flushPendingIceCandidates, matchId, refundPendingCallCredit, updateCallSessionStatus, userId]);

  useEffect(() => {
    initialPositionedMatchRef.current = null;
    userScrolledUpRef.current = false;
  }, [matchId]);

  useLayoutEffect(() => {
    if (loading || !person || !matchId) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scrollStorageKey = `velo_chat_scroll_offset_${matchId}`;
    const snapToSavedOrBottom = () => {
      const el = canvasRef.current;
      if (!el) return;
      let savedFromBottom = 0;
      try {
        savedFromBottom = Number(
          window.localStorage.getItem(scrollStorageKey) ??
            window.sessionStorage.getItem(scrollStorageKey) ??
            '0'
        );
      } catch {
        savedFromBottom = 0;
      }
      if (Number.isFinite(savedFromBottom) && savedFromBottom > 140 && el.scrollHeight > el.clientHeight) {
        el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - savedFromBottom);
      } else {
        el.scrollTop = el.scrollHeight;
      }
    };

    if (initialPositionedMatchRef.current !== matchId) {
      initialPositionedMatchRef.current = matchId;
      snapToSavedOrBottom();
      const rafId = window.requestAnimationFrame(snapToSavedOrBottom);
      const settleTimer = window.setTimeout(() => {
        if (!userScrolledUpRef.current) {
          snapToSavedOrBottom();
        }
      }, 120);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(settleTimer);
      };
    }

    if (!userScrolledUpRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
    return undefined;
  }, [loading, person, matchId, messages, dateInvites, partnerTyping]);

  function handleCanvasScroll() {
    const el = canvasRef.current;
    if (!el || !matchId) return;
    const distanceFromBottom = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
    const scrolledUp = distanceFromBottom > 140;
    userScrolledUpRef.current = scrolledUp;
    setShowJumpToLatest(scrolledUp);
    try {
      const scrollStorageKey = `velo_chat_scroll_offset_${matchId}`;
      if (scrolledUp) {
        const rounded = String(Math.round(distanceFromBottom));
        window.localStorage.setItem(scrollStorageKey, rounded);
        window.sessionStorage.setItem(scrollStorageKey, rounded);
      } else {
        window.localStorage.removeItem(scrollStorageKey);
        window.sessionStorage.removeItem(scrollStorageKey);
      }
    } catch {
      // Ignore storage failures
    }
  }

  function scrollToLatest() {
    userScrolledUpRef.current = false;
    setShowJumpToLatest(false);
    try {
      if (matchId) {
        const scrollStorageKey = `velo_chat_scroll_offset_${matchId}`;
        window.localStorage.removeItem(scrollStorageKey);
        window.sessionStorage.removeItem(scrollStorageKey);
      }
    } catch {
      // Ignore storage failures
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }

  function broadcastTyping(isTyping: boolean) {
    if (!channelRef.current || !userId) return;
    const now = Date.now();
    if (isTyping && now - lastTypingSentAtRef.current < 1800) return;
    lastTypingSentAtRef.current = now;
    void channelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { senderId: userId, isTyping },
    });
  }

  async function deliverMessage(rawText: string, clearComposer = false) {
    const body = rawText.trim();
    if (!body || !userId) return;
    const replyTarget = replyingTo;
    const safeReplyToId = replyTarget && !replyTarget.id.startsWith('temp-') ? replyTarget.id : null;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (isDeviceOffline()) {
      setError('');
      if (clearComposer) {
        setDraft('');
        setReplyingTo(null);
        setEmojiOpen(false);
        broadcastTyping(false);
      }
      setUnreadDivider(null);
      setQueuedMessages(curr => [...curr.slice(-19), { id: tempId, body, replyToId: safeReplyToId }]);
      return;
    }

    const optimistic: Message = {
      id: tempId,
      match_id: matchId,
      sender_id: userId,
      body,
      reply_to_id: replyTarget?.id ?? null,
      created_at: new Date().toISOString(),
    };

    setError('');
    if (clearComposer) {
      setDraft('');
      setReplyingTo(null);
      setEmojiOpen(false);
      broadcastTyping(false);
    }
    setUnreadDivider(null);
    userScrolledUpRef.current = false;
    setMessages(current => [...current, optimistic]);

    try {
      const { data, error: sendError } = await createClient()
        .from('messages')
        .insert({
          match_id: matchId,
          sender_id: userId,
          body,
          reply_to_id: safeReplyToId,
        })
        .select('id, match_id, sender_id, body, reply_to_id, created_at')
        .single();
      if (sendError) throw sendError;
      const sent = data as Message;
      setMessages(current => {
        const withoutTemp = current.filter(m => m.id !== tempId);
        return withoutTemp.some(m => m.id === sent.id) ? withoutTemp : [...withoutTemp, sent];
      });
      void triggerPushNotification(
        {
          type: 'new_message',
          match_id: matchId,
          message_id: sent.id,
          preview: sent.body,
        },
        accessTokenRef.current
      );
    } catch (e) {
      setMessages(current => current.filter(m => m.id !== tempId));
      if (isLikelyNetworkSendError(e)) {
        setQueuedMessages(curr => [...curr.slice(-19), { id: tempId, body, replyToId: safeReplyToId }]);
        return;
      }
      if (clearComposer) {
        setDraft(body);
        if (replyTarget) setReplyingTo(replyTarget);
      }
      setError(getReadableErrorMessage(e, 'Your message could not be sent.'));
    }
  }

  const flushQueuedMessages = useCallback(async () => {
    if (!userId || !matchId || flushingQueue) return;
    const pending = queuedMessagesRef.current;
    if (pending.length === 0) return;
    if (isDeviceOffline()) return;

    setFlushingQueue(true);
    setError('');
    const supabase = createClient();
    const remaining: QueuedChatMessage[] = [];
    let hardError = '';

    for (let i = 0; i < pending.length; i += 1) {
      const item = pending[i];
      try {
        const { data, error: sendError } = await supabase
          .from('messages')
          .insert({
            match_id: matchId,
            sender_id: userId,
            body: item.body,
            reply_to_id: item.replyToId,
          })
          .select('id, match_id, sender_id, body, reply_to_id, created_at')
          .single();
        if (sendError) throw sendError;
        const sent = data as Message;
        setMessages(current => (current.some(m => m.id === sent.id) ? current : [...current, sent]));
        void triggerPushNotification(
          {
            type: 'new_message',
            match_id: matchId,
            message_id: sent.id,
            preview: sent.body,
          },
          accessTokenRef.current
        );
      } catch (e) {
        if (isLikelyNetworkSendError(e)) {
          remaining.push(...pending.slice(i));
          break;
        }
        hardError = getReadableErrorMessage(e, 'A queued message could not be sent.');
      }
    }

    setQueuedMessages(remaining);
    if (hardError) setError(hardError);
    setFlushingQueue(false);
  }, [flushingQueue, matchId, userId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      if (queuedMessagesRef.current.length > 0) {
        void flushQueuedMessages();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [flushQueuedMessages]);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void deliverMessage(draft, true);
  }

  async function proposeDateInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId || !matchId || busyDate) return;
    const cleanPlace = datePlace.trim();
    const parsedWhen = new Date(dateWhen);
    if (cleanPlace.length < 2) {
      setError('Enter a spot or neighborhood (at least 2 characters).');
      return;
    }
    if (Number.isNaN(parsedWhen.getTime())) {
      setError('Choose a valid date and time.');
      return;
    }

    setBusyDate(true);
    setError('');
    try {
      const { data, error: inviteError } = await createClient()
        .from('date_invites')
        .insert({
          match_id: matchId,
          sender_id: userId,
          activity: dateActivity,
          place: cleanPlace,
          proposed_at: parsedWhen.toISOString(),
          note: dateNote.trim().slice(0, 240) || null,
          venue_perk: dateVenuePerk.trim().slice(0, 120) || null,
        })
        .select('*')
        .single();
      if (inviteError) throw inviteError;
      const created = data as DateInvite;
      setDateInvites(curr => (curr.some(i => i.id === created.id) ? curr : [...curr, created]));
      setDatePlace('');
      setDateNote('');
      setDateVenuePerk('');
      setDateWhen(defaultDateTimeValue());
      setDateSheetOpen(false);
      setNotice('Date invite sent!');
      void Promise.resolve(
        createClient().rpc('log_funnel_event', {
          p_event_type: 'chat_quick_date_sent',
          p_target_id: created.id,
          p_meta: { place: created.place, has_perk: Boolean(created.venue_perk) },
        })
      ).catch(() => undefined);
      void triggerPushNotification(
        {
          type: 'date_invite',
          match_id: matchId,
          invite_id: created.id,
          preview: created.place,
        },
        accessTokenRef.current
      );
    } catch (e) {
      setError(getReadableErrorMessage(e, 'Could not send date invite.'));
    } finally {
      setBusyDate(false);
    }
  }

  async function sendCuratedSpotInvite(spot: CuratedDateSpot) {
    if (!userId || !matchId || busyDate) return;
    const parsedWhen = new Date(dateWhen);
    const whenIso = Number.isNaN(parsedWhen.getTime())
      ? new Date(defaultDateTimeValue()).toISOString()
      : parsedWhen.toISOString();
    setBusyDate(true);
    setError('');
    try {
      const placeLabel = `${spot.name}, ${spot.neighborhood}`;
      const { data, error: inviteError } = await createClient()
        .from('date_invites')
        .insert({
          match_id: matchId,
          sender_id: userId,
          activity: mapSpotActivityToForm(spot.activity),
          place: placeLabel,
          proposed_at: whenIso,
          note: dateNote.trim().slice(0, 240) || spot.suggestedNote,
          venue_perk: spot.perk.slice(0, 120),
        })
        .select('*')
        .single();
      if (inviteError) throw inviteError;
      const created = data as DateInvite;
      setDateInvites(curr => (curr.some(i => i.id === created.id) ? curr : [...curr, created]));
      setDatePlace('');
      setDateNote('');
      setDateVenuePerk('');
      setDateWhen(defaultDateTimeValue());
      setDateSheetOpen(false);
      setNotice(`Date invite sent for ${spot.name}!`);
      void Promise.resolve(
        createClient().rpc('log_funnel_event', {
          p_event_type: 'chat_quick_date_sent',
          p_target_id: created.id,
          p_meta: { spot_id: spot.id, place: created.place, has_perk: true },
        })
      ).catch(() => undefined);
      void triggerPushNotification(
        {
          type: 'date_invite',
          match_id: matchId,
          invite_id: created.id,
          preview: created.place,
        },
        accessTokenRef.current
      );
    } catch (e) {
      setError(getReadableErrorMessage(e, 'Could not send curated date invite.'));
    } finally {
      setBusyDate(false);
    }
  }

  async function respondToDateInvite(inviteId: string, nextStatus: 'accepted' | 'declined' | 'cancelled') {
    if (!userId || busyInviteId) return;
    setBusyInviteId(inviteId);
    setError('');
    try {
      const { data, error: rpcError } = await createClient().rpc('respond_date_invite', {
        p_invite_id: inviteId,
        p_status: nextStatus,
      });
      if (rpcError) throw rpcError;
      if (data) {
        const rawPayload = data as DateInvite & { auto_checkin?: DateSafetyCheckinItem | null };
        const autoCheckin = rawPayload.auto_checkin ?? null;
        const updated: DateInvite = {
          id: rawPayload.id,
          match_id: rawPayload.match_id,
          sender_id: rawPayload.sender_id,
          activity: rawPayload.activity,
          place: rawPayload.place,
          proposed_at: rawPayload.proposed_at,
          note: rawPayload.note ?? null,
          venue_perk: rawPayload.venue_perk ?? null,
          status: rawPayload.status,
          responder_id: rawPayload.responder_id ?? null,
          created_at: rawPayload.created_at,
          updated_at: rawPayload.updated_at,
        };
        setDateInvites(curr => curr.map(i => (i.id === updated.id ? updated : i)));
        if (autoCheckin?.token) {
          setDateCheckinsByInvite(curr => ({ ...curr, [updated.id]: autoCheckin }));
          setNotice(
            settings.trustedContactName
              ? `Date confirmed — trusted contact check-in prepared for ${settings.trustedContactName}.`
              : 'Date confirmed — your safe check-in link is ready below.'
          );
        }
        if (nextStatus === 'accepted' || nextStatus === 'declined') {
          void triggerPushNotification(
            {
              type: 'date_invite_response',
              match_id: matchId,
              invite_id: updated.id,
            },
            accessTokenRef.current
          );
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update this date invite.');
    } finally {
      setBusyInviteId(null);
    }
  }

  async function shareDateCheckin(inviteId: string) {
    if (!userId || busySafetyId) return;
    setBusySafetyId(inviteId);
    setError('');
    try {
      const { data, error: rpcError } = await createClient().rpc('create_date_safety_checkin', {
        p_invite_id: inviteId,
        p_contact_label: null,
      });
      if (rpcError) throw rpcError;
      const item = data as DateSafetyCheckinItem;
      setDateCheckinsByInvite(curr => ({ ...curr, [inviteId]: item }));
      const shareUrl = `${window.location.origin}/checkin/${item.token}`;
      if (typeof navigator !== 'undefined' && navigator.share) {
        try {
          await navigator.share({
            title: 'VELO Date Check-In',
            text: `My date plan with ${person?.display_name?.split(' ')[0] || 'my match'} on VELO:`,
            url: shareUrl,
          });
          setNotice('Safe check-in link shared with your trusted contact.');
          return;
        } catch {
          // Fallback to clipboard below
        }
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setNotice('Safe check-in link copied — send it to a trusted friend.');
      } else {
        setNotice(`Check-in link ready: /checkin/${item.token}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create safe date check-in link.');
    } finally {
      setBusySafetyId(null);
    }
  }

  async function markDateSafe(inviteId: string) {
    if (!userId || busySafetyId) return;
    setBusySafetyId(inviteId);
    setError('');
    try {
      const { data, error: rpcError } = await createClient().rpc('mark_date_safety_checkin_safe', {
        p_invite_id: inviteId,
      });
      if (rpcError) throw rpcError;
      const updated = data as {
        invite_id: string;
        token: string;
        safe_confirmed_at?: string | null;
        expires_at: string;
      };
      setDateCheckinsByInvite(curr => ({
        ...curr,
        [inviteId]: {
          ...(curr[inviteId] ?? { invite_id: inviteId, token: updated.token, expires_at: updated.expires_at }),
          safe_confirmed_at: updated.safe_confirmed_at ?? new Date().toISOString(),
        },
      }));
      setNotice('Glad you made it back safely — your check-in page now shows Arrived home safe.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update safe check-in status.');
    } finally {
      setBusySafetyId(null);
    }
  }

  async function submitPostDateFeedback(
    inviteId: string,
    didMeet: boolean,
    wouldSeeAgain: boolean | null,
    noShow: boolean
  ) {
    if (!userId || busyFeedbackId) return;
    setBusyFeedbackId(inviteId);
    setError('');
    try {
      const { error: rpcError } = await createClient().rpc('submit_date_feedback', {
        p_invite_id: inviteId,
        p_did_meet: didMeet,
        p_would_see_again: wouldSeeAgain,
        p_no_show: noShow,
      });
      if (rpcError) throw rpcError;
      setDateFeedbackByInvite(curr => ({
        ...curr,
        [inviteId]: {
          invite_id: inviteId,
          did_meet: didMeet,
          would_see_again: wouldSeeAgain,
          no_show: noShow,
        },
      }));
      setNotice('Private date feedback saved to improve future matches.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save private date feedback.');
    } finally {
      setBusyFeedbackId(null);
    }
  }

  const isMuted = Boolean(
    matchId && (settings.mutedMatchIds.includes(matchId) || (person && settings.mutedMatchIds.includes(person.id)))
  );

  function toggleMute() {
    if (!matchId || !person) return;
    const nextIds = isMuted
      ? settings.mutedMatchIds.filter(id => id !== matchId && id !== person.id)
      : [...settings.mutedMatchIds, matchId];
    const nextSettings = { ...settings, mutedMatchIds: nextIds };
    setSettings(nextSettings);
    const prevSettings = settings;
    if (userId) {
      void patchMemberSettings(createClient(), userId, {
        settings: { mutedMatchIds: nextIds },
      })
        .then(row => {
          if (row.settings) setSettings(normalizeSettings(row.settings));
        })
        .catch(err => {
          setSettings(prevSettings);
          setError(err instanceof Error ? err.message : 'Could not save mute setting.');
        });
    }
    setNotice(
      isMuted
        ? `Notifications unmuted for ${person.display_name.split(' ')[0]}.`
        : `${person.display_name.split(' ')[0]} is muted. You can still message anytime.`
    );
  }

  async function confirmUnmatch() {
    if (!matchId || !userId) return;
    setBusyUnmatch(true);
    setError('');
    try {
      const { error: unmatchError } = await createClient().rpc('unmatch_member', {
        p_match_id: matchId,
      });
      if (unmatchError) throw unmatchError;
      setUnmatchOpen(false);
      router.replace('/matches');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not unmatch right now.');
    } finally {
      setBusyUnmatch(false);
    }
  }

  async function confirmBlock() {
    if (!person || !userId) return;
    setBusyBlock(true);
    setError('');
    try {
      const { error: blockError } = await createClient()
        .from('user_blocks')
        .insert({ blocker_id: userId, blocked_id: person.id });
      if (blockError && blockError.code !== '23505') throw blockError;
      setBlockOpen(false);
      router.replace('/matches');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block this member.');
    } finally {
      setBusyBlock(false);
    }
  }

  async function submitReport(reason: string, details: string) {
    if (!person || !userId) throw new Error('Please sign in again.');
    const { error: reportError } = await createClient().from('user_reports').insert({
      reporter_id: userId,
      reported_id: person.id,
      reason,
      details: details.slice(0, 2000) || null,
    });
    if (reportError) throw reportError;
    setNotice('Your report has been submitted for review.');
  }

  if (matchId === 'team-velo') {
    return (
      <div className="team-velo-screen">
        <header className="team-velo-header">
          <Link href="/matches" className="team-velo-back-btn" aria-label="Back to messages">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </Link>

          <span className="team-velo-avatar-circle is-header" aria-hidden="true">
            <VeloMark size={20} variant="light" boxed={false} />
          </span>

          <div className="team-velo-title-group">
            <h1>Team VELO</h1>
            <BrandVerifiedTick size={19} />
          </div>

          <div className="inbox-menu-wrap team-velo-menu-wrap">
            <button
              type="button"
              className="team-velo-dots-btn"
              aria-label="Conversation options"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(curr => !curr)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="12" cy="19" r="2" />
              </svg>
            </button>
            {menuOpen && (
              <div className="team-velo-dropdown" role="menu">
                <Link href="/discover" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Start Swiping
                </Link>
                <Link href="/privacy" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Privacy Policy
                </Link>
                <Link href="/terms" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Terms &amp; Conditions
                </Link>
                <Link href="/matches" role="menuitem" onClick={() => setMenuOpen(false)}>
                  Back to messages
                </Link>
              </div>
            )}
          </div>
        </header>

        <main className="team-velo-canvas" aria-live="polite">
          <div className="team-velo-thread-bottom">
            <p className="team-velo-timestamp">
              <strong>Friday</strong> 2:00PM
            </p>
            <div className="team-velo-msg-row">
              <span className="team-velo-avatar-circle is-msg" aria-hidden="true">
                <VeloMark size={16} variant="light" boxed={false} />
              </span>
              <div className="team-velo-bubble-wrap">
                <div className="team-velo-bubble">
                  Welcome to VELO! Come back here for tips to make sure you have the best possible experience. And when in doubt? Swipe Right.
                </div>
                <svg className="team-velo-bubble-tail" width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
                  <path d="M5 0C5 5.5 2.5 9.8 0 12.2c5.4-.4 10.6-2.5 14.5-6.2L5 0Z" fill="#e2e2df" />
                </svg>
              </div>
            </div>
          </div>
          <div ref={bottomRef} />
        </main>
      </div>
    );
  }

  const firstName = person?.display_name.split(' ')[0] || 'Match';
  const personZodiac = typeof person?.profile_extras?.zodiac === 'string' ? person.profile_extras.zodiac.trim() : '';
  const personLookingFor =
    typeof person?.profile_extras?.lookingForGoal === 'string' ? person.profile_extras.lookingForGoal.trim() : '';
  const personInterests = Array.isArray(person?.interests) ? person.interests.filter(Boolean).slice(0, 3) : [];
  const matchedDateStr = formatShortDate(matchedAt || messages[0]?.created_at);

  const starters = person
    ? [
        `Hey ${firstName}! What’s your favorite spot in ${person.city}?`,
        'Coffee walk or dinner for a first hangout?',
        'What’s been the highlight of your week so far?',
      ]
    : [];

  function triggerDoubleLike(message: Message) {
    if (message.sender_id === userId || message.id.startsWith('temp-')) return;
    const now = Date.now();
    if (
      lastDoubleLikeRef.current &&
      lastDoubleLikeRef.current.id === message.id &&
      now - lastDoubleLikeRef.current.ts < 380
    ) {
      return;
    }
    lastDoubleLikeRef.current = { id: message.id, ts: now };
    triggerHaptic('tap', settings.swipeHaptics);
    void toggleMessageLike(message.id);
  }

  function handleSwipeTouchStart(event: TouchEvent<HTMLDivElement>, message: Message) {
    if (message.id.startsWith('temp-') || event.touches.length !== 1) return;
    const touch = event.touches[0];
    swipeTouchRef.current = {
      id: message.id,
      startX: touch.clientX,
      startY: touch.clientY,
      locked: 'none',
      armed: false,
      dx: 0,
    };
  }

  function handleSwipeTouchMove(event: TouchEvent<HTMLDivElement>, message: Message) {
    const state = swipeTouchRef.current;
    if (!state || state.id !== message.id || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const rawDx = touch.clientX - state.startX;
    const rawDy = touch.clientY - state.startY;

    if (state.locked === 'none') {
      if (Math.abs(rawDy) > 8 && Math.abs(rawDy) > Math.abs(rawDx) * 1.08) {
        state.locked = 'y';
        return;
      }
      if (rawDx > 8 && Math.abs(rawDx) >= Math.abs(rawDy)) {
        state.locked = 'x';
      } else {
        return;
      }
    }

    if (state.locked !== 'x') return;

    const clamped = Math.max(0, rawDx);
    const damped =
      clamped <= SWIPE_REPLY_TRIGGER_PX
        ? clamped
        : Math.min(
            SWIPE_REPLY_MAX_PX,
            SWIPE_REPLY_TRIGGER_PX + (clamped - SWIPE_REPLY_TRIGGER_PX) * 0.35
          );
    const armed = damped >= SWIPE_REPLY_TRIGGER_PX;
    if (armed && !state.armed) {
      triggerHaptic('threshold', settings.swipeHaptics);
    }
    state.armed = armed;
    state.dx = damped;
    setSwipeReply({ id: message.id, dx: damped, armed });
  }

  function handleSwipeTouchEnd(event: TouchEvent<HTMLDivElement>, message: Message) {
    const state = swipeTouchRef.current;
    swipeTouchRef.current = null;
    if (state && state.id === message.id && state.locked === 'x') {
      const shouldReply = state.armed;
      setSwipeReply(null);
      if (shouldReply) {
        setReplyingTo(message);
        composerRef.current?.focus();
      }
      return;
    }

    setSwipeReply(curr => (curr?.id === message.id ? null : curr));

    if (message.sender_id !== userId && !message.id.startsWith('temp-')) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.dm-bubble') && !target.closest('.dm-reply-quote')) {
        const now = Date.now();
        if (lastTapRef.current && lastTapRef.current.id === message.id && now - lastTapRef.current.ts < 300) {
          lastTapRef.current = null;
          triggerDoubleLike(message);
        } else {
          lastTapRef.current = { id: message.id, ts: now };
        }
      }
    }
  }

  function handleSwipeTouchCancel(messageId: string) {
    if (swipeTouchRef.current?.id === messageId) {
      swipeTouchRef.current = null;
    }
    setSwipeReply(curr => (curr?.id === messageId ? null : curr));
  }

  function insertQuickEmoji(emoji: string) {
    const textarea = composerRef.current;
    if (textarea && typeof textarea.selectionStart === 'number') {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd ?? start;
      const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`.slice(0, 2000);
      setDraft(next);
      broadcastTyping(next.trim().length > 0);
      requestAnimationFrame(() => {
        textarea.focus();
        const caret = Math.min(next.length, start + emoji.length);
        textarea.setSelectionRange(caret, caret);
      });
      return;
    }
    const next = `${draft}${emoji}`.slice(0, 2000);
    setDraft(next);
    broadcastTyping(next.trim().length > 0);
    composerRef.current?.focus();
  }

  const messagesById = new Map(messages.map(m => [m.id, m]));
  const partnerReadMs = partnerLastReadAt ? new Date(partnerLastReadAt).getTime() : 0;

  const timelineItems: TimelineItem[] = [
    ...messages.map(message => ({
      kind: 'message' as const,
      id: `msg-${message.id}`,
      created_at: message.created_at,
      message,
    })),
    ...dateInvites.map(invite => ({
      kind: 'invite' as const,
      id: `invite-${invite.id}`,
      created_at: invite.created_at,
      invite,
    })),
  ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  if (loading) {
    return <ChatThreadSkeleton />;
  }

  if (error && !person) {
    return (
      <div className="member-shell">
        <MemberNav />
        <main className="page-main page-main-narrow">
          <div className="empty-state">
            <h2>Conversation unavailable</h2>
            <p>{error}</p>
            <Link className="btn-primary" href="/matches">
              Back to matches
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const isPartnerRealtimeOnline = Boolean(person?.id && onlineUsers.has(person.id));
  const partnerLastActiveIso = (() => {
    const baseIso = person?.last_active_at ?? null;
    if (!baseIso) return partnerLiveIso && isPartnerRealtimeOnline ? partnerLiveIso : null;
    if (!partnerLiveIso) return baseIso;
    return new Date(partnerLiveIso).getTime() > new Date(baseIso).getTime()
      ? partnerLiveIso
      : baseIso;
  })();
  const partnerPresence = formatPresenceStatus(
    partnerLastActiveIso,
    isPartnerRealtimeOnline || partnerTyping,
    nowMs
  );
  const headerMetaTail = [person?.city, person?.is_verified ? 'Verified' : null]
    .filter(Boolean)
    .join(' · ');
  const headerSubtitle = partnerTyping
    ? 'Typing…'
    : isMuted
      ? partnerPresence.isOnline
        ? 'Online · Muted'
        : 'Muted'
      : partnerPresence.label
        ? [partnerPresence.label, person?.city].filter(Boolean).join(' · ')
        : headerMetaTail || 'View profile';

  const lastThreadMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const quietHours = lastThreadMessage
    ? (nowMs - new Date(lastThreadMessage.created_at).getTime()) / (60 * 60 * 1000)
    : 0;
  const isQuiet48h = Boolean(lastThreadMessage && quietHours >= 48);
  const showIcebreakerBanner =
    Boolean(person) && !icebreakerDismissed && (isQuiet48h || openIcebreakerFromUrl);
  const smartIcebreaker = person
    ? generateQuietThreadIcebreaker({
        firstName,
        city: person.city,
        interests: person.interests,
        relationshipGoal: personLookingFor || null,
        lastMessageBody: lastThreadMessage?.body ?? null,
      })
    : '';
  const curatedCitySpots = person ? getCuratedSpotsForCity(person.city) : null;

  return (
    <div
      className="dm-screen dm-v6"
      style={dmViewportHeight ? ({ '--dm-vh': dmViewportHeight } as React.CSSProperties) : undefined}
    >
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      <header className="dm-header">
        <Link href="/matches" className="dm-back-btn" aria-label="Back to messages">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </Link>

        {person && (
          <button
            type="button"
            className="dm-person-btn"
            onClick={() => setDetailOpen(true)}
            aria-label={`View ${person.display_name}'s full profile`}
          >
            <span className="dm-header-avatar-wrap">
              <span className="dm-header-avatar">
                {person.avatar_url && !avatarBroken ? (
                  <Image
                    unoptimized={!isOptimizableImageUrl(person.avatar_url)}
                    width={120}
                    height={120}
                    src={person.avatar_url}
                    alt={person.display_name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarBroken(true)}
                  />
                ) : (
                  <span>{firstName.slice(0, 1).toUpperCase()}</span>
                )}
              </span>
              {partnerPresence.isOnline && (
                <span className="dm-avatar-presence-dot" aria-label="Online now" title="Online now" />
              )}
            </span>
            <span className="dm-header-copy">
              <span className="dm-header-name">{firstName}</span>
              <span
                className={`dm-header-sub${
                  partnerTyping ? ' is-typing' : partnerPresence.isOnline ? ' is-online' : ''
                }`}
              >
                {partnerTyping ? (
                  'Typing…'
                ) : partnerPresence.isOnline ? (
                  <>
                    <span className="dm-online-word">Online</span>
                    {isMuted ? ' · Muted' : person.city ? ` · ${person.city}` : ''}
                  </>
                ) : (
                  headerSubtitle
                )}
              </span>
            </span>
          </button>
        )}

        {person && (
          <div className="dm-header-actions">
            <button
              type="button"
              className="dm-call-btn"
              disabled={callState !== 'idle'}
              onClick={() => void startVibeCall('audio')}
              aria-label={`Start 5-minute audio Vibe Check with ${firstName}`}
              title={
                callAccess.hasUnlimitedCalls
                  ? '5-min audio Vibe Check · Included'
                  : callAccess.callCredits > 0
                    ? `5-min audio Vibe Check · Uses 1 credit (${callAccess.callCredits} left)`
                    : '5-min audio Vibe Check · From KES 20'
              }
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
            </button>

            <button
              type="button"
              className="dm-call-btn"
              disabled={callState !== 'idle'}
              onClick={() => void startVibeCall('video')}
              aria-label={`Start 5-minute video Vibe Check with ${firstName}`}
              title={
                callAccess.hasUnlimitedCalls
                  ? '5-min video Vibe Check · Included'
                  : callAccess.callCredits > 0
                    ? `5-min video Vibe Check · Uses 1 credit (${callAccess.callCredits} left)`
                    : '5-min video Vibe Check · From KES 20'
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="23 7 16 12 23 17 23 7" />
                <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
              </svg>
            </button>

            <div className="inbox-menu-wrap dm-menu-wrap">
              <button
                type="button"
                className="dm-dots-btn"
                aria-label={`Chat actions for ${person.display_name}`}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(open => !open)}
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.9" />
                  <circle cx="12" cy="12" r="1.9" />
                  <circle cx="19" cy="12" r="1.9" />
                </svg>
              </button>
              {menuOpen && (
                <div className="inbox-popover" role="menu" aria-label="Chat safety options">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setDetailOpen(true);
                    }}
                  >
                    View profile
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setDateSheetOpen(true);
                    }}
                  >
                    Plan a date
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      toggleMute();
                    }}
                  >
                    {isMuted ? 'Unmute' : 'Mute'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setUnmatchOpen(true);
                    }}
                  >
                    Unmatch
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setBlockOpen(true);
                    }}
                  >
                    Block
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                  >
                    Report
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {incomingCall && callState === 'ringing-in' && person && (
        <div className="dm-call-ring-bar" role="status" aria-live="assertive">
          <div className="dm-call-ring-info">
            <strong>
              Incoming {incomingCall.callType === 'video' ? 'video' : 'audio'} Vibe Check from {firstName}
            </strong>
            <span>5-minute timer · Stay inside VELO without sharing your phone number</span>
          </div>
          <div className="dm-call-ring-actions">
            <button type="button" className="dm-call-decline-btn" onClick={declineIncomingCall}>
              Decline
            </button>
            <button type="button" className="dm-call-accept-btn" onClick={() => void acceptIncomingCall()}>
              Accept
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p className="banner-notice dm-notice-banner" role="status">
          {notice}
        </p>
      )}

      {person && (
        <main
          ref={canvasRef}
          className="dm-canvas"
          aria-live="polite"
          onScroll={handleCanvasScroll}
        >
          <div className="dm-canvas-inner">
            <p className="dm-matched-caption">
              Matched with {firstName}
              {matchedDateStr ? ` · ${matchedDateStr}` : ''}
            </p>

            {(personZodiac || personLookingFor || personInterests.length > 0 || person.city) && (
              <button
                type="button"
                className="dm-compat-card"
                onClick={() => setDetailOpen(true)}
              >
                <div className="dm-compat-head">
                  <strong>
                    {personZodiac
                      ? `${personZodiac}${ZODIAC_GLYPHS[personZodiac] ? ` ${ZODIAC_GLYPHS[personZodiac]}` : ''}`
                      : person.city || 'Mutual match'}
                  </strong>
                  <span className="dm-compat-link">View profile ›</span>
                </div>
                <p className="dm-compat-body">
                  {personInterests.length > 0 ? (
                    <>
                      Into {personInterests.join(', ')}
                      {personLookingFor ? ` · Looking for ${personLookingFor}` : ''}
                    </>
                  ) : personLookingFor ? (
                    <>Looking for {personLookingFor}</>
                  ) : (
                    <>Based in {person.city || 'your area'} · Tap to view full profile</>
                  )}
                </p>
              </button>
            )}

            {timelineItems.length ? (
              <div className="dm-thread-list">
                {timelineItems.map((item, index) => {
                  const prevItem = index > 0 ? timelineItems[index - 1] : null;
                  const currDayKey = getDayKey(item.created_at);
                  const prevDayKey = prevItem ? getDayKey(prevItem.created_at) : '';
                  const showDayChip = Boolean(currDayKey) && (index === 0 || currDayKey !== prevDayKey);

                  if (item.kind === 'invite') {
                    const invite = item.invite;
                    const isSender = invite.sender_id === userId;
                    const canRespond = !isSender && invite.status === 'pending';
                    const canCancel = isSender && invite.status === 'pending';
                    const isClosedInvite =
                      invite.status === 'cancelled' || invite.status === 'declined';
                    const isExpanded = Boolean(expandedInvites[invite.id]);
                    const statusLabel =
                      invite.status.charAt(0).toUpperCase() + invite.status.slice(1);
                    const compactTime = formatDateInviteTime(invite.proposed_at);

                    return (
                      <Fragment key={item.id}>
                        {showDayChip && (
                          <div className="dm-day-chip-wrap">
                            <span className="dm-day-chip">{formatDayChip(item.created_at)}</span>
                          </div>
                        )}
                        {isClosedInvite && !isExpanded ? (
                          <div className="dm-date-compact-wrap">
                            <button
                              type="button"
                              className={`dm-date-compact-row is-${invite.status}`}
                              onClick={() =>
                                setExpandedInvites(curr => ({ ...curr, [invite.id]: true }))
                              }
                              aria-expanded={false}
                              aria-label={`${invite.activity} invite ${invite.status}. Tap to expand details.`}
                            >
                              <svg
                                width="13"
                                height="13"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                                <line x1="16" y1="2" x2="16" y2="6" />
                                <line x1="8" y1="2" x2="8" y2="6" />
                                <line x1="3" y1="10" x2="21" y2="10" />
                              </svg>
                              <span className="dm-date-compact-text">
                                {invite.activity} ·{' '}
                                <span className={`dm-date-status-text is-${invite.status}`}>
                                  {statusLabel}
                                </span>{' '}
                                · {compactTime}
                              </span>
                              <span className="dm-date-compact-chev" aria-hidden="true">
                                ▾
                              </span>
                            </button>
                          </div>
                        ) : (
                          <div
                            className={`dm-date-card is-compact is-${invite.status}`}
                            aria-label={`Date invite: ${invite.activity} at ${invite.place}`}
                          >
                            <div className="dm-date-card-head">
                              <span className="dm-date-kicker">
                                {invite.activity}
                                <span aria-hidden="true"> · </span>
                                <span className={`dm-date-status-text is-${invite.status}`}>
                                  {statusLabel}
                                </span>
                              </span>
                              {isClosedInvite && (
                                <button
                                  type="button"
                                  className="dm-date-collapse-btn"
                                  onClick={() =>
                                    setExpandedInvites(curr => ({ ...curr, [invite.id]: false }))
                                  }
                                  aria-label="Collapse invite details"
                                >
                                  Hide ▴
                                </button>
                              )}
                            </div>
                            <p className="dm-date-place">{invite.place}</p>
                            <p className="dm-date-when tabular-nums">{compactTime}</p>
                            {invite.note && <p className="dm-date-note">{invite.note}</p>}
                            {invite.venue_perk && <p className="date-perk-note">{invite.venue_perk}</p>}

                        {(canRespond || canCancel) && (
                          <div className="dm-date-actions">
                            {canRespond && (
                              <>
                                <button
                                  type="button"
                                  className="dm-date-btn is-accept"
                                  disabled={busyInviteId === invite.id}
                                  onClick={() => void respondToDateInvite(invite.id, 'accepted')}
                                >
                                  {busyInviteId === invite.id ? 'Saving…' : 'Accept'}
                                </button>
                                <button
                                  type="button"
                                  className="dm-date-btn"
                                  disabled={busyInviteId === invite.id}
                                  onClick={() => void respondToDateInvite(invite.id, 'declined')}
                                >
                                  Decline
                                </button>
                              </>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                className="dm-date-btn"
                                disabled={busyInviteId === invite.id}
                                onClick={() => void respondToDateInvite(invite.id, 'cancelled')}
                              >
                                {busyInviteId === invite.id ? 'Cancelling…' : 'Cancel invite'}
                              </button>
                            )}
                          </div>
                        )}

                        {invite.status === 'accepted' && (() => {
                          const checkin = dateCheckinsByInvite[invite.id];
                          const feedback = dateFeedbackByInvite[invite.id];
                          const isPast = new Date(invite.proposed_at).getTime() < nowMs;
                          const origin = typeof window !== 'undefined' ? window.location.origin : '';
                          const checkinUrl = checkin ? `${origin}/checkin/${checkin.token}` : '';
                          const trustedName = settings.trustedContactName || checkin?.contact_label || 'trusted contact';
                          const checkInText = checkin
                            ? `VELO Safe Date Check-In: Meeting ${firstName} for ${invite.activity} at ${invite.place} (${formatDateInviteTime(invite.proposed_at)}). Live status: ${checkinUrl}`
                            : '';
                          return (
                            <>
                              <div className="dm-checkin-bar">
                                <button
                                  type="button"
                                  className="dm-checkin-btn"
                                  disabled={busySafetyId === invite.id}
                                  onClick={() => void shareDateCheckin(invite.id)}
                                >
                                  {busySafetyId === invite.id
                                    ? 'Preparing…'
                                    : checkin
                                      ? 'Copy check-in link'
                                      : settings.trustedContactName
                                        ? `Prepare check-in (${settings.trustedContactName})`
                                        : 'Prepare safe check-in'}
                                </button>
                                {checkin && (
                                  <>
                                    <a
                                      href={buildWhatsAppShareUrl(checkInText, settings.trustedContactPhone)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="dm-checkin-btn v4-whatsapp-link"
                                    >
                                      WhatsApp {trustedName} ↗
                                    </a>
                                    <a
                                      href={buildSmsShareUrl(checkInText, settings.trustedContactPhone)}
                                      className="dm-checkin-btn"
                                    >
                                      SMS ↗
                                    </a>
                                  </>
                                )}
                                {checkin && !checkin.safe_confirmed_at && (
                                  <button
                                    type="button"
                                    className="dm-checkin-btn is-safe"
                                    disabled={busySafetyId === invite.id}
                                    onClick={() => void markDateSafe(invite.id)}
                                  >
                                    I&apos;m home safe ✓
                                  </button>
                                )}
                                {checkin?.safe_confirmed_at && (
                                  <span className="dm-checkin-confirmed">Safe check-in confirmed ✓</span>
                                )}
                              </div>
                              {checkin && (settings.trustedContactName || settings.trustedContactPhone) && (
                                <p className="v4-trusted-checkin-note">
                                  Auto-armed for {settings.trustedContactName || 'Trusted contact'}
                                  {settings.trustedContactPhone ? ` (${settings.trustedContactPhone})` : ''} · 1-tap WhatsApp or SMS above
                                </p>
                              )}

                              {isPast &&
                                (feedback ? (
                                  <p className="dm-feedback-done">Private date feedback recorded ✓</p>
                                ) : (
                                  <div className="dm-feedback-box">
                                    <strong>Private check-in: did you meet {firstName}?</strong>
                                    <div className="dm-feedback-actions">
                                      <button
                                        type="button"
                                        disabled={busyFeedbackId === invite.id}
                                        onClick={() => void submitPostDateFeedback(invite.id, true, true, false)}
                                      >
                                        Yes — see again!
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyFeedbackId === invite.id}
                                        onClick={() => void submitPostDateFeedback(invite.id, true, false, false)}
                                      >
                                        Yes — not a match
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busyFeedbackId === invite.id}
                                        onClick={() => void submitPostDateFeedback(invite.id, false, null, true)}
                                      >
                                        Didn&apos;t happen
                                      </button>
                                    </div>
                                  </div>
                                ))}
                            </>
                          );
                        })()}
                          </div>
                        )}
                      </Fragment>
                    );
                  }

                  const message = item.message;
                  const isOwn = message.sender_id === userId;
                  const prevMsg = prevItem?.kind === 'message' ? prevItem.message : null;
                  const currTs = new Date(message.created_at).getTime();
                  const prevTs = prevItem ? new Date(prevItem.created_at).getTime() : 0;

                  const showUnreadDivider = unreadDivider?.firstMessageId === message.id;
                  const isGroupStart =
                    !prevMsg ||
                    prevMsg.sender_id !== message.sender_id ||
                    currTs - prevTs > 5 * 60 * 1000 ||
                    showDayChip ||
                    showUnreadDivider;
                  const isGroupGap = index > 0 && isGroupStart && !showDayChip && !showUnreadDivider;

                  const msgTime = formatMessageTime(message.created_at);
                  const isLiked = Boolean(likedIds[message.id]);
                  const likedByThem = Boolean(likedByThemIds[message.id]);
                  const quotedMsg = message.reply_to_id ? messagesById.get(message.reply_to_id) : undefined;
                  const isPending = message.id.startsWith('temp-');
                  const canUseTools = !isPending;
                  const isRead = isOwn && !isPending && partnerReadMs > 0 && currTs <= partnerReadMs;

                  const activeSwipe = swipeReply?.id === message.id ? swipeReply : null;
                  const dragDx = activeSwipe ? activeSwipe.dx : 0;
                  const isDraggingThis = dragDx > 0;
                  const iconProgress = Math.min(1, dragDx / SWIPE_REPLY_TRIGGER_PX);

                  return (
                    <Fragment key={message.id}>
                      {showDayChip && (
                        <div className="dm-day-chip-wrap">
                          <span className="dm-day-chip">{formatDayChip(message.created_at)}</span>
                        </div>
                      )}

                      {showUnreadDivider && unreadDivider && (
                        <div className="dm-unread-divider" role="separator" aria-label="Unread messages">
                          <span>
                            {unreadDivider.count === 1
                              ? '1 unread message'
                              : `${unreadDivider.count} unread messages`}
                          </span>
                        </div>
                      )}

                      <div
                        id={`dm-msg-${message.id}`}
                        className={`dm-msg-block${isGroupGap ? ' is-group-gap' : ''}${
                          highlightedMsgId === message.id ? ' is-highlighted' : ''
                        }`}
                      >
                        <div
                          className="dm-swipe-track"
                          onTouchStart={event => handleSwipeTouchStart(event, message)}
                          onTouchMove={event => handleSwipeTouchMove(event, message)}
                          onTouchEnd={event => handleSwipeTouchEnd(event, message)}
                          onTouchCancel={() => handleSwipeTouchCancel(message.id)}
                        >
                          <span
                            className={`dm-swipe-reply-icon${activeSwipe?.armed ? ' is-armed' : ''}`}
                            aria-hidden="true"
                            style={
                              isDraggingThis
                                ? {
                                    opacity: Math.min(1, iconProgress * 1.18),
                                    transform: `translate3d(${Math.round(Math.min(12, dragDx * 0.22))}px, -50%, 0) scale(${(
                                      0.58 +
                                      iconProgress * 0.46
                                    ).toFixed(3)})`,
                                  }
                                : undefined
                            }
                          >
                            <svg
                              width="15"
                              height="15"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.3"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <polyline points="9 14 4 9 9 4" />
                              <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                            </svg>
                          </span>

                          <div
                            className={`dm-row ${isOwn ? 'is-own' : 'is-them'}`}
                            style={{
                              transform: isDraggingThis
                                ? `translate3d(${dragDx.toFixed(1)}px, 0, 0)`
                                : 'translate3d(0, 0, 0)',
                              transition: isDraggingThis
                                ? 'none'
                                : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          >
                            {isOwn && canUseTools && (
                              <div className="dm-msg-tools">
                                <button
                                  type="button"
                                  className="dm-tool-btn"
                                  aria-label="Reply to message"
                                  title="Reply"
                                  onClick={() => {
                                    setReplyingTo(message);
                                    composerRef.current?.focus();
                                  }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="9 14 4 9 9 4" />
                                    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                                  </svg>
                                </button>
                                <button
                                  type="button"
                                  className="dm-tool-btn is-unsend"
                                  aria-label="Unsend message"
                                  title="Unsend"
                                  disabled={unsendingId === message.id}
                                  onClick={() => void unsendMessage(message.id)}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                                    <path d="M18 6 6 18M6 6l12 12" />
                                  </svg>
                                </button>
                              </div>
                            )}

                            <div className={`dm-bubble-wrap ${isOwn ? 'is-own' : 'is-them'}`}>
                              <div
                                className={`dm-bubble ${isOwn ? 'is-own' : 'is-them'}${
                                  isGroupStart ? ' is-group-start' : ''
                                }`}
                                onDoubleClick={event => {
                                  if (isOwn) return;
                                  const target = event.target as HTMLElement | null;
                                  if (target?.closest('.dm-reply-quote')) return;
                                  triggerDoubleLike(message);
                                }}
                              >
                                {quotedMsg && (
                                  <button
                                    type="button"
                                    className={`dm-reply-quote is-jumpable ${isOwn ? 'is-own' : 'is-them'}`}
                                    onClick={() => jumpToMessage(quotedMsg.id)}
                                    aria-label={`Jump to message from ${
                                      quotedMsg.sender_id === userId ? 'you' : firstName
                                    }`}
                                  >
                                    <small>{quotedMsg.sender_id === userId ? 'You' : firstName}</small>
                                    <span>{quotedMsg.body}</span>
                                  </button>
                                )}
                                <div className="dm-bubble-body-flow">
                                  <span className="dm-bubble-text">{message.body}</span>
                                  <span className="dm-bubble-meta tabular-nums">
                                    {msgTime}
                                    {isOwn && <MessageTickIcon pending={isPending} read={isRead} />}
                                  </span>
                                </div>
                              </div>

                              {!isOwn && isLiked && (
                                <button
                                  type="button"
                                  className="dm-react-pill is-them"
                                  onClick={() => void toggleMessageLike(message.id)}
                                  aria-label="Remove heart reaction"
                                  title="Tap to remove heart"
                                >
                                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                                  </svg>
                                </button>
                              )}

                              {isOwn && likedByThem && (
                                <span
                                  className="dm-react-pill is-own"
                                  aria-label={`${firstName} liked your message`}
                                  title={`${firstName} liked this`}
                                >
                                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                                  </svg>
                                </span>
                              )}
                            </div>

                            {!isOwn && canUseTools && (
                              <div className="dm-msg-tools">
                                <button
                                  type="button"
                                  className="dm-tool-btn"
                                  onClick={() => void toggleMessageLike(message.id)}
                                  aria-label={isLiked ? 'Unlike message' : 'Like message'}
                                  aria-pressed={isLiked}
                                  title={isLiked ? 'Unlike' : 'Heart'}
                                >
                                  {isLiked ? (
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="#e11d48" aria-hidden="true">
                                      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                                    </svg>
                                  ) : (
                                    <svg
                                      width="14"
                                      height="14"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      aria-hidden="true"
                                    >
                                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                                    </svg>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="dm-tool-btn"
                                  aria-label="Reply to message"
                                  title="Reply"
                                  onClick={() => {
                                    setReplyingTo(message);
                                    composerRef.current?.focus();
                                  }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="9 14 4 9 9 4" />
                                    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                                  </svg>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            ) : (
              <div className="dm-empty-state">
                <h2>Break the ice with {firstName}</h2>
                <p>Pick a quick opener below or write your own first note.</p>
                <div className="dm-icebreakers">
                  {starters.map(starter => (
                    <button
                      key={starter}
                      type="button"
                      className="dm-icebreaker-btn"
                      onClick={() => {
                        setDraft(starter);
                        composerRef.current?.focus();
                      }}
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showIcebreakerBanner && smartIcebreaker && (
              <div className="v4-icebreaker-banner" role="region" aria-label="Revive quiet thread">
                <div className="v4-icebreaker-head">
                  <strong>
                    {isQuiet48h
                      ? `Thread quiet ${Math.max(48, Math.floor(quietHours))}h — spark a real plan`
                      : `Smart opener for ${firstName}`}
                  </strong>
                  <button
                    type="button"
                    className="v4-icebreaker-close"
                    onClick={() => setIcebreakerDismissed(true)}
                    aria-label="Dismiss smart icebreaker"
                  >
                    ×
                  </button>
                </div>
                <p className="v4-icebreaker-quote">“{smartIcebreaker}”</p>
                <div className="v4-icebreaker-actions">
                  <button
                    type="button"
                    className="dm-date-btn is-accept"
                    onClick={() => {
                      setDraft(smartIcebreaker);
                      setIcebreakerDismissed(true);
                      composerRef.current?.focus();
                    }}
                  >
                    Use in reply
                  </button>
                  <button
                    type="button"
                    className="dm-date-btn"
                    onClick={() => {
                      setIcebreakerDismissed(true);
                      void deliverMessage(smartIcebreaker, false);
                    }}
                  >
                    Send now
                  </button>
                  <button
                    type="button"
                    className="dm-date-btn"
                    onClick={() => setDateSheetOpen(true)}
                  >
                    Pick city date spot
                  </button>
                </div>
              </div>
            )}

            {messages.length >= 8 && dateInvites.length === 0 && !nudgeDismissed && (
              <div className="dm-nudge-card" role="region" aria-label="Meet up suggestion">
                <strong>You and {firstName} have great momentum.</strong>
                <p>Move beyond texting — hop on a 5-min Vibe Check call or send a low-pressure coffee invite.</p>
                <div className="dm-nudge-actions">
                  <button
                    type="button"
                    className="is-primary"
                    disabled={callState !== 'idle'}
                    onClick={() => void startVibeCall('audio')}
                  >
                    {callAccess.hasUnlimitedCalls || callAccess.callCredits > 0
                      ? '5-min Vibe Call'
                      : '5-min Vibe Call · KES 20'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDateActivity('Coffee');
                      setDateSheetOpen(true);
                    }}
                  >
                    Suggest Coffee
                  </button>
                  <button type="button" onClick={() => setNudgeDismissed(true)}>
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {partnerTyping && (
              <div className="dm-row is-them dm-typing-row" aria-live="polite" aria-label={`${firstName} is typing`}>
                <div className="dm-typing-bubble">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </main>
      )}

      {showJumpToLatest && (
        <button
          type="button"
          className="dm-jump-latest-btn"
          onClick={scrollToLatest}
          aria-label="Scroll to latest message"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12l7 7 7-7" />
          </svg>
        </button>
      )}

      {error && person && (
        <p className="banner-error dm-error-banner" role="alert">
          {error}
        </p>
      )}

      {activeSafetyTip && person && (
        <div className="v5-safety-tip-banner" role="note" aria-label="Safety reminder">
          <div className="v5-safety-tip-copy">
            <strong>🛡 {activeSafetyTip.title}</strong>
            <span>{activeSafetyTip.body}</span>
          </div>
          <div className="v5-safety-tip-actions">
            <button type="button" onClick={() => setReportOpen(true)}>
              Report
            </button>
            <button
              type="button"
              className="is-muted"
              onClick={() =>
                setDismissedSafetyCodes(curr =>
                  curr.includes(activeSafetyTip.code) ? curr : [...curr, activeSafetyTip.code]
                )
              }
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {queuedMessages.length > 0 && person && (
        <div className="v5-queued-bar" role="status" aria-live="polite">
          <span>
            {queuedMessages.length === 1
              ? '1 message waiting for signal'
              : `${queuedMessages.length} messages waiting for signal`}
          </span>
          <div className="v5-queued-actions">
            <button
              type="button"
              disabled={flushingQueue}
              onClick={() => void flushQueuedMessages()}
            >
              {flushingQueue ? 'Sending…' : 'Retry now'}
            </button>
            <button
              type="button"
              className="is-muted"
              disabled={flushingQueue}
              onClick={() => setQueuedMessages([])}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {person && messages.length === 0 && dateInvites.length === 0 && quickDateSpots.length > 0 && !draft.trim() && (
        <div className="v5-quick-date-strip" role="group" aria-label="One-tap micro-date ideas">
          {quickDateSpots.map(spot => (
            <button
              key={spot.id}
              type="button"
              className="v5-opener-chip is-date"
              onClick={() => {
                setDraft(`Hey ${firstName}! Up for a quick ${spot.activity.toLowerCase()} at ${spot.name} (${spot.neighborhood}) this week?`);
                composerRef.current?.focus();
                void Promise.resolve(
                  createClient().rpc('log_funnel_event', {
                    p_event_type: 'micro_date_chip_used',
                    p_meta: { spot: spot.name, city: person.city ?? null },
                  })
                ).catch(() => undefined);
              }}
            >
              📍 {spot.activity} · {spot.name}
            </button>
          ))}
        </div>
      )}

      {replyingTo && (
        <div className="dm-pending-bar">
          <span className="dm-pending-icon" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 14 4 9 9 4" />
              <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
            </svg>
          </span>
          <div className="dm-pending-copy">
            <small>Replying to {replyingTo.sender_id === userId ? 'yourself' : firstName}</small>
            <span>{replyingTo.body}</span>
          </div>
          <button
            type="button"
            className="dm-pending-close"
            onClick={() => setReplyingTo(null)}
            aria-label="Cancel reply"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {emojiOpen && person && (
        <div className="dm-emoji-tray" role="group" aria-label="Quick emojis">
          {QUICK_EMOJIS.map(emoji => (
            <button
              key={emoji}
              type="button"
              onClick={() => insertQuickEmoji(emoji)}
              aria-label={`Insert ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form className="dm-composer-bar" onSubmit={sendMessage}>
        <div className="dm-input-pill">
          <button
            type="button"
            className={`dm-pill-icon-btn${emojiOpen ? ' is-active' : ''}`}
            onClick={() => setEmojiOpen(curr => !curr)}
            aria-label={emojiOpen ? 'Close quick emojis' : 'Open quick emojis'}
            aria-expanded={emojiOpen}
            title="Quick emojis"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 14s1.5 2 4 2 4-2 4-2" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
          </button>

          <textarea
            ref={composerRef}
            value={draft}
            onChange={event => {
              const value = event.target.value;
              setDraft(value);
              broadcastTyping(value.trim().length > 0);
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                setEmojiOpen(false);
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={person ? `Message ${firstName}…` : 'Message…'}
            maxLength={2000}
            rows={1}
            aria-label="Message. Press Enter to send, Shift plus Enter for a new line."
          />

          {person && (
            <button
              type="button"
              className="dm-pill-icon-btn"
              onClick={() => {
                setEmojiOpen(false);
                setDateSheetOpen(true);
              }}
              aria-label={`Plan a date with ${firstName}`}
              title="Plan a date"
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </button>
          )}
        </div>

        <button
          className={`dm-send-fab${draft.trim() ? ' is-ready' : ''}`}
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message"
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 2 11 13" />
            <path d="M22 2 15 22 11 13 2 9 22 2Z" />
          </svg>
        </button>
      </form>

      {callState !== 'idle' && callState !== 'ringing-in' && person && (
        <div className="dm-call-overlay" role="dialog" aria-modal="true" aria-label="Vibe Check call">
          <div className="dm-call-topbar">
            <div>
              <strong>
                {callType === 'video' ? 'Video Vibe Check' : 'Audio Vibe Check'} · {firstName}
              </strong>
              <span>
                {callState === 'ringing-out'
                  ? `Ringing ${firstName}…`
                  : callState === 'connecting'
                    ? 'Connecting encrypted media…'
                    : 'Connected · Protected inside VELO'}
              </span>
            </div>
            <span className={`dm-call-timer${callSecondsLeft <= 45 ? ' is-ending' : ''}`}>
              {formatCallTimer(callSecondsLeft)}
            </span>
          </div>

          <div className="dm-call-stage">
            {callType === 'video' && (
              <video
                ref={remoteVideoRef}
                className="dm-remote-video"
                autoPlay
                playsInline
                style={{ opacity: hasRemoteVideo ? 1 : 0 }}
              />
            )}

            {(callType === 'audio' || !hasRemoteVideo) && (
              <div className="dm-call-waiting-card">
                <div className={`dm-call-avatar-lg${callState === 'connected' ? ' is-live' : ''}`}>
                  {person.avatar_url && !avatarBroken ? (
                    <Image
                      unoptimized={!isOptimizableImageUrl(person.avatar_url)}
                      width={160}
                      height={160}
                      src={person.avatar_url}
                      alt={person.display_name}
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span>{firstName.slice(0, 1).toUpperCase()}</span>
                  )}
                </div>
                <h2>{person.display_name}</h2>
                <p>
                  {callState === 'ringing-out'
                    ? 'Waiting for answer (auto-ends after 5 min max)'
                    : callState === 'connecting'
                      ? 'Securing peer connection…'
                      : 'Voice connected — see if the vibe clicks.'}
                </p>
              </div>
            )}

            {callType === 'video' && (
              <video ref={localVideoRef} className="dm-local-video" autoPlay muted playsInline />
            )}
          </div>

          <div className="dm-call-controls">
            <button
              type="button"
              className={`dm-call-ctrl-btn${callMuted ? ' is-off' : ''}`}
              onClick={toggleCallMute}
            >
              {callMuted ? 'Unmute' : 'Mute'}
            </button>
            {callType === 'video' && (
              <button
                type="button"
                className={`dm-call-ctrl-btn${callCameraOff ? ' is-off' : ''}`}
                onClick={toggleCallCamera}
              >
                {callCameraOff ? 'Cam on' : 'Cam off'}
              </button>
            )}
            <button
              type="button"
              className="dm-call-ctrl-btn is-end"
              onClick={() => endCall('Vibe Check call ended.')}
            >
              End call
            </button>
          </div>
        </div>
      )}

      {dateSheetOpen && person && (
        <div
          className="report-backdrop is-sheet"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busyDate) setDateSheetOpen(false);
          }}
        >
          <section className="report-dialog is-sheet" role="dialog" aria-modal="true" aria-labelledby="chat-date-title">
            <span className="settings-modal-handle" aria-hidden="true" />
            <div className="settings-modal-head">
              <h2 id="chat-date-title">Plan a date with {firstName}</h2>
              <button
                className="report-close"
                type="button"
                onClick={() => setDateSheetOpen(false)}
                disabled={busyDate}
                aria-label="Close date planner"
              >
                ×
              </button>
            </div>
            <p className="report-lead">
              Send a low-pressure invite right inside your thread so both of you can confirm the plan.
            </p>
            <form className="dm-date-form" onSubmit={proposeDateInvite}>
              {curatedCitySpots && (
                <div className="v4-spots-section">
                  <div className="v4-spots-header">
                    <strong>1-Tap Curated Spots · {curatedCitySpots.cityLabel}</strong>
                    <span>{curatedCitySpots.spots.length > 1 ? 'Swipe spots →' : 'Vetted spot'}</span>
                  </div>
                  <div className="quick-date-time-row" role="group" aria-label="1-tap date time presets">
                    {(
                      [
                        { id: 'tonight', label: 'Tonight 7 PM' },
                        { id: 'tomorrow', label: 'Tomorrow 6 PM' },
                        { id: 'saturday', label: 'Sat 3 PM' },
                      ] as const
                    ).map(item => (
                      <button
                        key={item.id}
                        type="button"
                        className={`quick-date-time-btn${quickDatePreset === item.id ? ' active' : ''}`}
                        onClick={() => {
                          setQuickDatePreset(item.id);
                          setDateWhen(resolveQuickDateValue(item.id));
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="v4-spots-grid" aria-label="Curated first-date spots">
                    {curatedCitySpots.spots.map(spot => (
                      <div key={spot.id} className="v4-spot-card">
                        <div className="v4-spot-top">
                          <div>
                            <strong>{spot.name}</strong>
                            <span>{spot.neighborhood} · {spot.activity}</span>
                          </div>
                          <span className="v4-spot-price">{spot.priceTier}</span>
                        </div>
                        <p className="v4-spot-vibe">{spot.vibe}</p>
                        {spot.perk && <p className="date-perk-note">{spot.perk}</p>}
                        <div className="v4-spot-actions">
                          <button
                            type="button"
                            className="dm-date-btn is-accept"
                            disabled={busyDate}
                            onClick={() => void sendCuratedSpotInvite(spot)}
                          >
                            {busyDate ? 'Sending…' : '1-Tap Invite'}
                          </button>
                          <button
                            type="button"
                            className="dm-date-btn"
                            onClick={() => {
                              setDateActivity(mapSpotActivityToForm(spot.activity));
                              setDatePlace(`${spot.name}, ${spot.neighborhood}`);
                              setDateNote(spot.suggestedNote);
                              setDateVenuePerk(spot.perk);
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="dm-date-activity-row" role="group" aria-label="Activity">
                {DATE_ACTIVITIES.map(act => (
                  <button
                    key={act}
                    type="button"
                    className={`dm-date-activity-btn${dateActivity === act ? ' active' : ''}`}
                    onClick={() => setDateActivity(act)}
                  >
                    {act}
                  </button>
                ))}
              </div>
              <div className="velo-field">
                <label className="velo-field-label" htmlFor="dm-date-place">
                  <span>Spot or neighborhood</span>
                </label>
                <input
                  id="dm-date-place"
                  className="velo-field-input"
                  type="text"
                  value={datePlace}
                  onChange={e => setDatePlace(e.target.value)}
                  placeholder={`e.g. Spring Valley Coffee, ${person.city}`}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </div>
              <div className="velo-field">
                <label className="velo-field-label" htmlFor="dm-date-when">
                  <span>When</span>
                </label>
                <input
                  id="dm-date-when"
                  className="velo-field-input"
                  type="datetime-local"
                  value={dateWhen}
                  onChange={e => setDateWhen(e.target.value)}
                  required
                />
              </div>
              <div className="velo-field">
                <label className="velo-field-label" htmlFor="dm-date-note">
                  <span>Note (optional)</span>
                  <span className="velo-field-hint tabular-nums">{dateNote.length} / 240</span>
                </label>
                <input
                  id="dm-date-note"
                  className="velo-field-input"
                  type="text"
                  value={dateNote}
                  onChange={e => setDateNote(e.target.value)}
                  placeholder="First round is on me"
                  maxLength={240}
                />
              </div>
              <div className="report-dialog-buttons is-full">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setDateSheetOpen(false)}
                  disabled={busyDate}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-dark-pill" disabled={busyDate}>
                  {busyDate ? 'Sending…' : 'Send invite'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {detailOpen && person && (
        <MemberProfileModal
          member={person}
          onClose={() => setDetailOpen(false)}
          onUnmatch={() => {
            setDetailOpen(false);
            setUnmatchOpen(true);
          }}
          onReport={() => {
            setDetailOpen(false);
            setReportOpen(true);
          }}
          onBlock={() => {
            setDetailOpen(false);
            setBlockOpen(true);
          }}
        />
      )}

      {reportOpen && person && (
        <ReportDialog
          personName={person.display_name}
          onClose={() => setReportOpen(false)}
          onSubmit={submitReport}
        />
      )}

      {unmatchOpen && person && (
        <div
          className="report-backdrop is-sheet"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busyUnmatch) setUnmatchOpen(false);
          }}
        >
          <section className="report-dialog is-sheet" role="dialog" aria-modal="true" aria-labelledby="chat-unmatch-title">
            <span className="settings-modal-handle" aria-hidden="true" />
            <div className="settings-modal-head">
              <h2 id="chat-unmatch-title">Unmatch {firstName}?</h2>
              <button
                className="report-close"
                type="button"
                onClick={() => setUnmatchOpen(false)}
                disabled={busyUnmatch}
                aria-label="Close unmatch confirmation"
              >
                ×
              </button>
            </div>
            <p className="report-lead">
              This will permanently remove your match and conversation history with {firstName}. They will not be blocked.
            </p>
            <div className="report-dialog-foot">
              <div className="report-dialog-buttons is-full">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setUnmatchOpen(false)}
                  disabled={busyUnmatch}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => void confirmUnmatch()}
                  disabled={busyUnmatch}
                >
                  {busyUnmatch ? 'Unmatching…' : `Unmatch ${firstName}`}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {blockOpen && person && (
        <div
          className="report-backdrop is-sheet"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !busyBlock) setBlockOpen(false);
          }}
        >
          <section className="report-dialog is-sheet" role="dialog" aria-modal="true" aria-labelledby="chat-block-title">
            <span className="settings-modal-handle" aria-hidden="true" />
            <div className="settings-modal-head">
              <h2 id="chat-block-title">Block {person.display_name}?</h2>
              <button
                className="report-close"
                type="button"
                onClick={() => setBlockOpen(false)}
                disabled={busyBlock}
                aria-label="Close block confirmation"
              >
                ×
              </button>
            </div>
            <p className="report-lead">
              This will remove your match and prevent further messages between both accounts.
            </p>
            <div className="report-dialog-foot">
              <div className="report-dialog-buttons is-full">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setBlockOpen(false)}
                  disabled={busyBlock}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => void confirmBlock()}
                  disabled={busyBlock}
                >
                  {busyBlock ? 'Blocking…' : 'Block member'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {callCreditsOpen && person && (
        <CallCreditsSheet
          callMode={callCreditsOpen}
          partnerName={firstName}
          onPurchased={newRemaining => {
            const pendingType = pendingCallAfterBuyRef.current ?? callCreditsOpen;
            pendingCallAfterBuyRef.current = null;
            setCallAccess(curr => ({ ...curr, callCredits: newRemaining }));
            setCallCreditsOpen(null);
            void refreshCallAccess();
            if (pendingType) {
              void startVibeCall(pendingType);
            }
          }}
          onOpenPlus={() => {
            setCallCreditsOpen(null);
            setTierUpgradeOpen(true);
          }}
          onClose={() => {
            pendingCallAfterBuyRef.current = null;
            setCallCreditsOpen(null);
          }}
        />
      )}

      {tierUpgradeOpen && (
        <TierPerksSheet
          initialTier="plus"
          initialDuration={1}
          promptReason="Include Unlimited Voice & Video Calls plus Unlimited Likes."
          onPurchaseSuccess={() => {
            setTierUpgradeOpen(false);
            const pendingType = pendingCallAfterBuyRef.current;
            pendingCallAfterBuyRef.current = null;
            void refreshCallAccess().then(() => {
              if (pendingType) {
                void startVibeCall(pendingType);
              }
            });
          }}
          onClose={() => {
            setTierUpgradeOpen(false);
          }}
        />
      )}
    </div>
  );
}
