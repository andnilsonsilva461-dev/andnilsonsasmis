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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url) || !API_BASE_URL) {
    return url;
  }
  return `${API_BASE_URL}${url.startsWith('/') ? url : `/${url}`}`;
}

const DEFAULT_FETCH_TIMEOUT_MS = 45000;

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
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_FETCH_TIMEOUT_MS);
  try {
    return await fetch(resolveApiUrl(url), {
      ...options,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (
      (err instanceof DOMException || err instanceof Error) &&
      err.name === 'AbortError' &&
      !externalSignal?.aborted
    ) {
      throw new ApiError(
        'A solicitação excedeu o tempo limite (45s). Verifique a conexão WhatsApp e tente novamente.',
        408
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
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
    const fallbackMessage =
      res.status === 404
        ? `Rota da API não encontrada (${url} · HTTP 404). Verifique se o backend da Vercel (/api) está publicado com este código atualizado ou configure VITE_API_BASE_URL.`
        : `Erro na requisição (HTTP ${res.status}).`;
    throw new ApiError(
      data.error || fallbackMessage,
      res.status,
      Boolean(data.quotaExceeded),
      isAuthExpired
    );
  }

  return data;
}
