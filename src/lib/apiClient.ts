import type { User } from 'firebase/auth';
import { auth } from './firebase';

export class ApiError extends Error {
  public readonly status: number;
  public readonly quotaExceeded: boolean;
  public readonly authExpired: boolean;

  constructor(
    message: string,
    status = 500,
    quotaExceeded = false,
    authExpired = false
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.quotaExceeded = quotaExceeded;
    this.authExpired = authExpired;
  }
}

let pendingForceRefresh: Promise<string> | null = null;

async function forceRefreshUserToken(user: User): Promise<string> {
  if (!pendingForceRefresh) {
    pendingForceRefresh = user.getIdToken(true).finally(() => {
      pendingForceRefresh = null;
    });
  }
  return pendingForceRefresh;
}

async function performAuthorizedFetch(
  url: string,
  options: RequestInit,
  token: string
): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, {
    ...options,
    headers,
  });
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }

  const user = auth.currentUser;
  if (!user) {
    throw new ApiError(
      'Sessão expirada. Clique em "Renovar login" para entrar novamente.',
      401,
      false,
      true
    );
  }

  let token: string;
  try {
    token = await user.getIdToken();
  } catch {
    throw new ApiError(
      'Não foi possível validar sua sessão. Clique em "Renovar login".',
      401,
      false,
      true
    );
  }

  let res = await performAuthorizedFetch(url, options, token);

  // If the backend rejected the cached ID token (e.g. 1h expiry or clock skew),
  // force-refresh the Firebase ID token once and transparently retry the request.
  if (res.status === 401) {
    try {
      const freshToken = await forceRefreshUserToken(user);
      if (freshToken) {
        res = await performAuthorizedFetch(url, options, freshToken);
      }
    } catch {
      throw new ApiError(
        'Sua sessão expirou. Clique em "Renovar login" para continuar.',
        401,
        false,
        true
      );
    }
  }

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    code?: string;
    quotaExceeded?: boolean;
  } & T;

  if (!res.ok || data.ok === false) {
    const isAuthExpired =
      res.status === 401 ||
      data.code === 'AUTH_EXPIRED' ||
      data.code === 'AUTH_MISSING';
    throw new ApiError(
      data.error || `Erro na requisição (HTTP ${res.status}).`,
      res.status,
      Boolean(data.quotaExceeded),
      isAuthExpired
    );
  }

  return data;
}
