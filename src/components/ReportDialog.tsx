'use client';

import { FormEvent, useState } from 'react';

const reasons = [
  ['fake_profile', 'Fake or misleading profile'],
  ['harassment', 'Harassment or bullying'],
  ['inappropriate_content', 'Inappropriate content'],
  ['spam', 'Spam or scam'],
  ['underage', 'Someone appears under 18'],
  ['other', 'Something else'],
];

type Props = {
  personName: string;
  onClose: () => void;
  onSubmit: (reason: string, details: string) => Promise<void>;
};

export default function ReportDialog({ personName, onClose, onSubmit }: Props) {
  const [reason, setReason] = useState('fake_profile');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      await onSubmit(reason, details.trim());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your report could not be submitted.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="report-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !sending) onClose(); }}>
      <section className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <button className="report-close" type="button" onClick={onClose} disabled={sending} aria-label="Close report">×</button>
        <span className="eyebrow"><i /> HELP KEEP VELO SAFE</span>
        <h2 id="report-title">Report {personName}</h2>
        <p>Choose the reason that best describes your concern. Reports are reviewed privately.</p>
        <form onSubmit={submit}>
          <label htmlFor="report-reason">Reason for report</label>
          <select id="report-reason" value={reason} onChange={event => setReason(event.target.value)}>
            {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label htmlFor="report-details">Additional details <span>(optional)</span></label>
          <textarea id="report-details" value={details} onChange={event => setDetails(event.target.value)} maxLength={2000} rows={4} placeholder="Share anything that may help our review…" />
          <div className="report-dialog-foot"><span>{details.length}/2000</span><button className="button button-primary" type="submit" disabled={sending}>{sending ? 'Submitting…' : 'Submit report ↗'}</button></div>
          {error && <p className="discover-error" role="alert">{error}</p>}
        </form>
      </section>
    </div>
  );
}
