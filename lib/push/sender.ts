import { sendNotification } from 'web-push';
import {
  PushError,
  PushPayload,
  StoredSubscription,
  getVapidConfig,
} from '@/lib/push/config';
import { deleteSubscriptionById } from '@/lib/push/supabase-store';

export interface SendBatchResult {
  sent: number;
  removed: number;
  failed: number;
  lastStatusCode: number | null;
}

const BATCH_SIZE = 10;

async function deliverToOne(
  sub: StoredSubscription,
  payloadJson: string,
  vapidDetails: { subject: string; publicKey: string; privateKey: string }
): Promise<{ outcome: 'sent' | 'removed' | 'failed'; statusCode: number | null }> {
  try {
    await sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      },
      payloadJson,
      { TTL: 3600, vapidDetails }
    );
    return { outcome: 'sent', statusCode: 201 };
  } catch (err) {
    const statusCode =
      err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : null;

    if (statusCode === 404 || statusCode === 410) {
      await deleteSubscriptionById(sub.id).catch(() => {});
      return { outcome: 'removed', statusCode };
    }

    return { outcome: 'failed', statusCode };
  }
}

export async function sendPushBatch(
  subscriptions: StoredSubscription[],
  payload: PushPayload
): Promise<SendBatchResult> {
  if (subscriptions.length === 0) {
    return { sent: 0, removed: 0, failed: 0, lastStatusCode: null };
  }

  const vapid = getVapidConfig();
  if (!vapid) {
    throw new PushError(
      'VAPID түлхүүрүүд тохируулаагүй эсвэл буруу форматтай байна. VAPID_PUBLIC_KEY болон VAPID_PRIVATE_KEY-ийг шалгана уу.',
      503,
      'VAPID_NOT_CONFIGURED'
    );
  }

  const payloadJson = JSON.stringify(payload);

  let sent = 0;
  let removed = 0;
  let failed = 0;
  let lastStatusCode: number | null = null;

  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const chunk = subscriptions.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      chunk.map((sub) => deliverToOne(sub, payloadJson, vapid))
    );
    for (const item of results) {
      if (item.outcome === 'sent') sent += 1;
      else if (item.outcome === 'removed') {
        removed += 1;
        lastStatusCode = item.statusCode;
      } else {
        failed += 1;
        lastStatusCode = item.statusCode;
      }
    }
  }

  return { sent, removed, failed, lastStatusCode };
}
