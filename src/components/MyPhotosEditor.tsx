'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { isSafeImageUrl } from '@/lib/velo-local';

export type MyPhotosEditorProps = {
  open: boolean;
  onClose: () => void;
  photos: string[];
  captions?: Record<string, string>;
  uploading?: boolean;
  statusMessage?: string;
  onAddPhoto: (file: File) => void | Promise<void>;
  onReplacePhoto?: (index: number, file: File) => void | Promise<void>;
  onRemovePhoto: (index: number) => void | Promise<void>;
  onReorderPhotos?: (fromIndex: number, toIndex: number) => void | Promise<void>;
  onSaveCaption?: (photoUrl: string, caption: string) => void | Promise<void>;
};

const TOTAL_SLOTS = 9;
const RECOMMENDED_COUNT = 6;

const QUICK_CAPTIONS = [
  'Taken on a recent hike',
  'Sunday morning coffee run',
  'Favorite golden hour spot',
  'Unforgettable trip highlight',
  'Me 80% of the time',
];

const PHOTO_TIPS = [
  {
    title: 'Lead with a clear face photo',
    body: 'Choose a well-lit portrait without sunglasses so people can recognize your smile right away.',
  },
  {
    title: 'Add an outdoor or travel moment',
    body: 'Hiking, coastal walks, or weekend trips spark easy conversation starters.',
  },
  {
    title: 'Show natural variety',
    body: 'Aim for at least 6 photos mixing close-ups, full-length shots, and everyday hobbies.',
  },
  {
    title: 'Use daylight over heavy filters',
    body: 'Soft natural window or afternoon light feels authentic and matches your video check.',
  },
  {
    title: 'Add a short quote to a photo',
    body: 'Tap the quote button on any photo to add context and make it effortless to reply to.',
  },
];

function QuotePlusIcon({ hasCaption }: { hasCaption: boolean }) {
  return (
    <span className="my-photos-quote-glyph" aria-hidden="true">
      <svg width="16" height="14" viewBox="0 0 22 18" fill="none">
        <path
          d="M9.2 9.6c0 3.1-1.9 5.2-4.6 5.2-2.2 0-3.7-1.6-3.7-4C.9 6.3 3.7 3 7.8 2.2l.6 1.7C6 4.7 4.7 6.3 4.5 8.1c.5-.2 1-.3 1.4-.3 1.9 0 3.3 1.3 3.3 1.8Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M19.8 9.6c0 3.1-1.9 5.2-4.6 5.2-2.2 0-3.7-1.6-3.7-4 0-4.5 2.8-7.8 6.9-8.6l.6 1.7c-2.4.8-3.7 2.4-3.9 4.2.5-.2 1-.3 1.4-.3 1.9 0 3.3 1.3 3.3 1.8Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
      {hasCaption ? (
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3.2 8.4 3.1 3.1 6.5-6.8" />
        </svg>
      ) : (
        <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 1.5v9M1.5 6h9" />
        </svg>
      )}
    </span>
  );
}

export default function MyPhotosEditor({
  open,
  onClose,
  photos,
  captions = {},
  uploading = false,
  statusMessage = '',
  onAddPhoto,
  onReplacePhoto,
  onRemovePhoto,
  onReorderPhotos,
  onSaveCaption,
}: MyPhotosEditorProps) {
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [captionTarget, setCaptionTarget] = useState<{ url: string; index: number } | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [tipsOpen, setTipsOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [savingCaption, setSavingCaption] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (captionTarget) {
        setCaptionTarget(null);
      } else if (tipsOpen) {
        setTipsOpen(false);
      } else {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [open, onClose, captionTarget, tipsOpen]);

  if (!open || typeof document === 'undefined') return null;

  const filledCount = photos.length;
  const neededForSix = Math.max(0, RECOMMENDED_COUNT - filledCount);
  const remainingTotal = Math.max(0, TOTAL_SLOTS - filledCount);

  let tipTitle = 'All 9 photos added. Looking sharp.';
  let tipLead = 'Tap any quote icon to add a short caption, or drag photos to reorder.';
  let tipHighlight = '';
  let tipTail = '';

  if (filledCount === 0) {
    tipTitle = "Let's add 6 photos, including a photo of you on a hike.";
    tipLead = 'Add a ';
    tipHighlight = 'photo of you on a hike';
    tipTail = ' from a recent trip, if you have one.';
  } else if (neededForSix > 0) {
    tipTitle = `Let's add ${neededForSix} more photo${neededForSix === 1 ? '' : 's'}, including a photo of you on a hike.`;
    tipLead = 'Add a ';
    tipHighlight = 'photo of you on a hike';
    tipTail = ' from a recent trip, if you have one.';
  } else if (remainingTotal > 0) {
    tipTitle = `Add up to ${remainingTotal} more photo${remainingTotal === 1 ? '' : 's'} to round out your profile.`;
    tipLead = 'Mix in a ';
    tipHighlight = 'candid outdoor moment';
    tipTail = ' from a recent trip, if you have one.';
  }

  function openCaptionModal(url: string, index: number) {
    setCaptionTarget({ url, index });
    setCaptionDraft(captions[url] ?? '');
  }

  async function commitCaption(nextValue: string) {
    if (!captionTarget || !onSaveCaption) {
      setCaptionTarget(null);
      return;
    }
    setSavingCaption(true);
    try {
      await onSaveCaption(captionTarget.url, nextValue.trim().slice(0, 120));
      setCaptionTarget(null);
    } finally {
      setSavingCaption(false);
    }
  }

  return createPortal(
    <div
      className="my-photos-screen"
      role="dialog"
      aria-modal="true"
      aria-label="My Photos"
    >
      <div className="my-photos-inner">
        <header className="my-photos-header">
          <button
            type="button"
            className="my-photos-back-btn"
            onClick={onClose}
            aria-label="Back to profile"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 12H5" />
              <path d="m12 19-7-7 7-7" />
            </svg>
          </button>
          <h1>My Photos</h1>
        </header>

        <input
          ref={addInputRef}
          type="file"
          className="sr-only"
          accept="image/jpeg,image/png,image/webp"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void onAddPhoto(file);
          }}
        />

        <input
          ref={replaceInputRef}
          type="file"
          className="sr-only"
          accept="image/jpeg,image/png,image/webp"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            const targetIdx = replaceIndex;
            setReplaceIndex(null);
            if (file && targetIdx !== null && onReplacePhoto) {
              void onReplacePhoto(targetIdx, file);
            }
          }}
        />

        {!bannerDismissed && (
          <section className="my-photos-tip-card" aria-label="Photo recommendation">
            <span className="my-photos-tip-info" aria-hidden="true">
              i
            </span>
            <div className="my-photos-tip-copy">
              <strong>{tipTitle}</strong>
              <p>
                {tipLead}
                {tipHighlight && <b>{tipHighlight}</b>}
                {tipTail}
              </p>
            </div>
            <button
              type="button"
              className="my-photos-tip-close"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss tip"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M2.5 2.5 11.5 11.5M11.5 2.5 2.5 11.5" />
              </svg>
            </button>
          </section>
        )}

        <div className="my-photos-grid" role="list" aria-label="Profile photos">
          {Array.from({ length: TOTAL_SLOTS }, (_, index) => {
            const url = photos[index];
            const validPhoto = Boolean(url && isSafeImageUrl(url));
            const isBroken = Boolean(url && brokenUrls[url]);
            const hasCaption = Boolean(url && captions[url]?.trim());
            const isDragging = dragIndex === index;
            const isDragOver = dragOverIndex === index && dragIndex !== null && dragIndex !== index;

            if (validPhoto && url) {
              return (
                <div
                  key={`${url}-${index}`}
                  role="listitem"
                  className={`my-photos-slot is-filled${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
                  draggable={Boolean(onReorderPhotos) && photos.length > 1}
                  onDragStart={() => setDragIndex(index)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragOver={event => {
                    if (!onReorderPhotos || dragIndex === null) return;
                    event.preventDefault();
                    setDragOverIndex(index);
                  }}
                  onDrop={event => {
                    event.preventDefault();
                    if (onReorderPhotos && dragIndex !== null && dragIndex !== index) {
                      void onReorderPhotos(dragIndex, index);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                >
                  <div
                    className="my-photos-slot-frame"
                    onClick={() => {
                      if (!onReplacePhoto) return;
                      setReplaceIndex(index);
                      replaceInputRef.current?.click();
                    }}
                  >
                    {!isBroken ? (
                      <Image
                        src={url}
                        alt={`Profile photo ${index + 1}`}
                        fill
                        sizes="(max-width: 600px) 32vw, 170px"
                        unoptimized
                        referrerPolicy="no-referrer"
                        style={{ objectFit: 'cover', objectPosition: 'center 20%' }}
                        onError={() => setBrokenUrls(curr => ({ ...curr, [url]: true }))}
                      />
                    ) : (
                      <span className="my-photos-broken">Unavailable</span>
                    )}

                    {onSaveCaption && (
                      <button
                        type="button"
                        className={`my-photos-quote-btn${hasCaption ? ' has-caption' : ''}`}
                        aria-label={hasCaption ? `Edit caption for photo ${index + 1}` : `Add caption to photo ${index + 1}`}
                        onClick={event => {
                          event.stopPropagation();
                          openCaptionModal(url, index);
                        }}
                      >
                        <QuotePlusIcon hasCaption={hasCaption} />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className="my-photos-corner-btn is-remove"
                    aria-label={`Remove photo ${index + 1}`}
                    disabled={uploading}
                    onClick={event => {
                      event.stopPropagation();
                      void onRemovePhoto(index);
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 14 14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M2.5 2.5 11.5 11.5M11.5 2.5 2.5 11.5" />
                    </svg>
                  </button>
                </div>
              );
            }

            return (
              <div key={`empty-${index}`} role="listitem" className="my-photos-slot is-empty">
                <button
                  type="button"
                  className="my-photos-slot-frame is-empty-btn"
                  aria-label={`Add photo ${index + 1}`}
                  disabled={uploading}
                  onClick={() => addInputRef.current?.click()}
                />
                <button
                  type="button"
                  className="my-photos-corner-btn is-add"
                  aria-label={`Add photo to slot ${index + 1}`}
                  disabled={uploading}
                  onClick={() => addInputRef.current?.click()}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M8 2.5v11M2.5 8h11" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>

        {(uploading || statusMessage) && (
          <p className="my-photos-status" role="status">
            {uploading ? 'Updating photos…' : statusMessage}
          </p>
        )}

        <div className="my-photos-footer-link-wrap">
          <button
            type="button"
            className="my-photos-tips-link"
            onClick={() => setTipsOpen(true)}
          >
            Stand out with our photo tips
          </button>
        </div>
      </div>

      {/* Caption sub-sheet */}
      {captionTarget && (
        <div
          className="my-photos-subsheet-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setCaptionTarget(null);
          }}
        >
          <section
            className="my-photos-subsheet"
            role="dialog"
            aria-modal="true"
            aria-label="Photo caption"
          >
            <div className="my-photos-subsheet-head">
              <h2>Photo quote</h2>
              <button
                type="button"
                className="my-photos-tip-close"
                aria-label="Close caption editor"
                onClick={() => setCaptionTarget(null)}
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M2.5 2.5 11.5 11.5M11.5 2.5 2.5 11.5" />
                </svg>
              </button>
            </div>
            <p className="my-photos-subsheet-sub">
              Add a short line about this moment to give matches an easy way to start a chat.
            </p>
            <textarea
              className="my-photos-caption-input"
              rows={2}
              maxLength={120}
              placeholder="Write a short caption…"
              value={captionDraft}
              onChange={event => setCaptionDraft(event.target.value)}
            />
            <div className="my-photos-quick-prompts">
              {QUICK_CAPTIONS.map(sample => (
                <button
                  key={sample}
                  type="button"
                  className="my-photos-quick-chip"
                  onClick={() => setCaptionDraft(sample)}
                >
                  {sample}
                </button>
              ))}
            </div>
            <div className="my-photos-subsheet-actions">
              {captions[captionTarget.url] ? (
                <button
                  type="button"
                  className="my-photos-btn-ghost"
                  disabled={savingCaption}
                  onClick={() => void commitCaption('')}
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  className="my-photos-btn-ghost"
                  disabled={savingCaption}
                  onClick={() => setCaptionTarget(null)}
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                className="my-photos-btn-dark"
                disabled={savingCaption}
                onClick={() => void commitCaption(captionDraft)}
              >
                {savingCaption ? 'Saving…' : 'Save quote'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Photo tips sub-sheet */}
      {tipsOpen && (
        <div
          className="my-photos-subsheet-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setTipsOpen(false);
          }}
        >
          <section
            className="my-photos-subsheet"
            role="dialog"
            aria-modal="true"
            aria-label="Photo tips"
          >
            <div className="my-photos-subsheet-head">
              <h2>Stand out with our photo tips</h2>
              <button
                type="button"
                className="my-photos-tip-close"
                aria-label="Close photo tips"
                onClick={() => setTipsOpen(false)}
              >
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M2.5 2.5 11.5 11.5M11.5 2.5 2.5 11.5" />
                </svg>
              </button>
            </div>
            <ul className="my-photos-tips-list">
              {PHOTO_TIPS.map((tip, i) => (
                <li key={tip.title}>
                  <span className="my-photos-tip-num tabular-nums">{i + 1}</span>
                  <div>
                    <strong>{tip.title}</strong>
                    <p>{tip.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="my-photos-btn-dark is-full"
              onClick={() => setTipsOpen(false)}
            >
              Got it
            </button>
          </section>
        </div>
      )}
    </div>,
    document.body
  );
}
