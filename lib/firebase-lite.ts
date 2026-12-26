import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  doc as liteDoc,
  getDoc as liteGetDoc,
  getFirestore as getLiteFirestore,
} from 'firebase/firestore/lite';
import firebaseConfig from '@/firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

export const serverDb = getLiteFirestore(app, firebaseConfig.firestoreDatabaseId);
export { app, firebaseConfig };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      providerInfo: [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (connectionTested) return;
  connectionTested = true;
  try {
    await liteGetDoc(liteDoc(serverDb, 'cache', 'latest'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.warn(
        'Firestore түр холбогдож чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.'
      );
    }
  }
}
