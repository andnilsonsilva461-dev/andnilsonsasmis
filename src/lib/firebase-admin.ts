import { cert, initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const resolvedProjectId =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
  firebaseConfig.projectId;

const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();

if (!getApps().length) {
  if (serviceAccountRaw) {
    try {
      const parsed = JSON.parse(serviceAccountRaw) as Record<string, unknown>;
      initializeApp({
        credential: cert(parsed as Parameters<typeof cert>[0]),
        projectId: resolvedProjectId,
      });
    } catch (err) {
      console.warn('Invalid FIREBASE_SERVICE_ACCOUNT_JSON; falling back to projectId only:', err);
      initializeApp({ projectId: resolvedProjectId });
    }
  } else {
    initializeApp({
      projectId: resolvedProjectId,
    });
  }
}

export const adminAuth = getAuth();


