'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RewardMilestoneStatus } from '@/lib/velo-local';

type RewardStatusPayload = {
  super_likes_balance: number;
  boost_credits: number;
  milestones: RewardMilestoneStatus[];
};

export default function CommunityPerksCard({
  compact = false,
  onClaimed,
}: {
  compact?: boolean;
  onClaimed?: (balances: { superLikes: number; boostCredits: number }) => void;
}) {
  const [status, setStatus] = useState<RewardStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadRewards = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error: rpcError } = await createClient().rpc('get_my_reward_status');
      if (rpcError) throw rpcError;
      if (data && typeof data === 'object') {
        setStatus(data as RewardStatusPayload);
      }
    } catch {
      // Quietly omit when unauthenticated or loading
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRewards();
  }, [loadRewards]);

  async function handleClaim(key: RewardMilestoneStatus['key']) {
    if (claimingKey) return;
    setClaimingKey(key);
    setError('');
    setNotice('');
    try {
      const { data, error: rpcError } = await createClient().rpc('claim_community_reward', {
        p_reward_key: key,
      });
      if (rpcError) throw rpcError;
      const res = (data ?? {}) as {
        reward_type?: 'super_like' | 'boost';
        amount?: number;
        super_likes_balance?: number;
        boost_credits?: number;
      };
      setNotice(
        res.reward_type === 'boost'
          ? `+${res.amount ?? 1} free Boost added to your wallet.`
          : `+${res.amount ?? 1} free Super Like added to your wallet.`
      );
      await loadRewards();
      if (typeof res.super_likes_balance === 'number' && typeof res.boost_credits === 'number') {
        onClaimed?.({ superLikes: res.super_likes_balance, boostCredits: res.boost_credits });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not claim perk right now.');
    } finally {
      setClaimingKey(null);
    }
  }

  if (loading || !status) return null;

  const unclaimedCount = status.milestones.filter(m => m.eligible && !m.claimed).length;

  return (
    <section
      className={`velo-perks-card${compact ? ' is-compact' : ''}`}
      aria-label="Earn free credits"
    >
      <div className="velo-perks-head">
        <div>
          <strong>Earn free Super Likes &amp; Boosts</strong>
          <span>
            {unclaimedCount > 0
              ? `${unclaimedCount} reward${unclaimedCount === 1 ? '' : 's'} ready to claim`
              : 'Complete trusted profile steps — zero payment needed.'}
          </span>
        </div>
      </div>

      {error && (
        <p className="banner-error" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      {notice && (
        <p className="banner-notice" role="status" style={{ margin: 0 }}>
          {notice}
        </p>
      )}

      <div className="velo-perks-list">
        {status.milestones.map(item => {
          const rewardLabel = item.reward_type === 'boost' ? `+${item.amount} Boost` : `+${item.amount} Super Like`;
          return (
            <div key={item.key} className="velo-perk-row">
              <div className="velo-perk-copy">
                <strong>{item.title}</strong>
                <span>{compact ? rewardLabel : `${item.description} · ${rewardLabel}`}</span>
              </div>
              {item.claimed ? (
                <span className="velo-perk-done">Claimed ✓</span>
              ) : item.eligible ? (
                <button
                  type="button"
                  className="velo-perk-claim-btn"
                  disabled={claimingKey === item.key}
                  onClick={() => void handleClaim(item.key)}
                >
                  {claimingKey === item.key ? 'Claiming…' : `Claim ${rewardLabel}`}
                </button>
              ) : (
                <span className="velo-perk-locked">{rewardLabel}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
