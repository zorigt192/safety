import { sendNotification, setVapidDetails } from 'web-push';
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
}

const BATCH_SIZE = 10;

function configureVapid() {
  const vapid = getVapidConfig();
  if (!vapid) {
    throw new PushError(
      'VAPID түлхүүрүүд тохируулаагүй байна. VAPID_PUBLIC_KEY болон VAPID_PRIVATE_KEY нэмнэ үү.',
      503,
      'VAPID_NOT_CONFIGURED'
    );
  }
  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
}

async function deliverToOne(
  sub: StoredSubscription,
  payloadJson: string
): Promise<'sent' | 'removed' | 'failed'> {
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
      { TTL: 3600 }
    );
    return 'sent';
  } catch (err) {
    const statusCode =
      err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 0;

    if (statusCode === 404 || statusCode === 410) {
      await deleteSubscriptionById(sub.id).catch(() => {});
      return 'removed';
    }

    return 'failed';
  }
}

export async function sendPushBatch(
  subscriptions: StoredSubscription[],
  payload: PushPayload
): Promise<SendBatchResult> {
  if (subscriptions.length === 0) {
    return { sent: 0, removed: 0, failed: 0 };
  }

  configureVapid();
  const payloadJson = JSON.stringify(payload);

  let sent = 0;
  let removed = 0;
  let failed = 0;

  for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
    const chunk = subscriptions.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      chunk.map((sub) => deliverToOne(sub, payloadJson))
    );
    for (const outcome of results) {
      if (outcome === 'sent') sent += 1;
      else if (outcome === 'removed') removed += 1;
      else failed += 1;
    }
  }

  return { sent, removed, failed };
}
