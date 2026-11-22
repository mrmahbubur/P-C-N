// Authenticated API client helper attaching Bearer session token automatically

export function getStoredSessionToken(): string | null {
  try {
    return localStorage.getItem('mrs_session_token') || sessionStorage.getItem('mrs_session_token');
  } catch {
    return null;
  }
}

export async function apiFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const token = getStoredSessionToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(input, {
    ...init,
    headers,
  });

  if (response.status === 401 && token && !input.startsWith('/api/auth/login') && !input.startsWith('/api/auth/change-password') && !input.startsWith('/api/auth/delete-account')) {
    window.dispatchEvent(new CustomEvent('mrs_session_expired'));
  }

  return response;
}

export interface ActiveSessionInfo {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastActiveAt: string;
  isCurrent: boolean;
}
