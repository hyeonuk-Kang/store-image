const AUTH_STORAGE_KEY = 'grandma_80th_album_auth_v1';

export const DEMO_ACCOUNTS = [
  {
    id: 'demo-granddaughter',
    name: '김손녀 (나)',
    ownerTag: 'demo-tag-granddaughter',
    picture: '',
    isAdmin: false,
    description: '내가 올린 사진·영상만 삭제할 수 있는 일반 가족 계정',
  },
  {
    id: 'demo-uncle',
    name: '이삼촌 (다른 가족)',
    ownerTag: 'demo-tag-uncle',
    picture: '',
    isAdmin: false,
    description: '다른 사람이 올린 사진·영상을 삭제할 수 없는지 테스트',
  },
  {
    id: 'demo-admin',
    name: '행사 관리자',
    ownerTag: 'demo-tag-admin',
    picture: '',
    isAdmin: true,
    description: '모든 사진·영상을 정리할 수 있는 관리자 계정',
  },
];

let currentAuthState = null;
let authChangeListeners = [];
let gisInitializedClientId = '';
let pendingCredentialCallback = null;

function notifyAuthListeners() {
  for (const listener of authChangeListeners) {
    try {
      listener(getAuthState());
    } catch {
      // listener failure should not break auth flow
    }
  }
}

export function onAuthChange(listener) {
  authChangeListeners.push(listener);
  return () => {
    authChangeListeners = authChangeListeners.filter((fn) => fn !== listener);
  };
}

/**
 * JWT ID Token의 Payload를 디코딩한다 (서명 검증은 백엔드 GAS가 수행).
 */
export function decodeJwtPayload(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function isTokenExpired(expSeconds) {
  if (!expSeconds) return false;
  return Date.now() >= Number(expSeconds) * 1000 - 30_000;
}

export function getAuthState() {
  if (!currentAuthState) return null;
  if (currentAuthState.mode === 'google' && isTokenExpired(currentAuthState.exp)) {
    clearAuthState();
    return null;
  }
  return { ...currentAuthState };
}

export function saveAuthState(state) {
  currentAuthState = state ? { ...state } : null;
  try {
    if (currentAuthState) {
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(currentAuthState));
    } else {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    }
  } catch {
    // ignore storage restriction
  }
  notifyAuthListeners();
  return getAuthState();
}

export function restoreAuthState(isDemoMode) {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;
    if (isDemoMode && parsed.mode !== 'demo') return null;
    if (!isDemoMode && parsed.mode !== 'google') return null;
    if (parsed.mode === 'google' && isTokenExpired(parsed.exp)) {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    currentAuthState = parsed;
    return getAuthState();
  } catch {
    return null;
  }
}

export function clearAuthState() {
  currentAuthState = null;
  try {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (window.google?.accounts?.id) {
    try {
      window.google.accounts.id.disableAutoSelect();
    } catch {
      // ignore
    }
  }
  notifyAuthListeners();
}

export function signInDemoAccount(accountId) {
  const account =
    DEMO_ACCOUNTS.find((a) => a.id === accountId) || DEMO_ACCOUNTS[0];
  return saveAuthState({
    mode: 'demo',
    idToken: `demo-token-${account.id}`,
    name: account.name,
    picture: account.picture,
    ownerTag: account.ownerTag,
    isAdmin: account.isAdmin,
  });
}

/**
 * Google Identity Services 버튼을 지정한 컨테이너에 렌더링한다.
 */
export function renderGoogleSignInButton(containerEl, clientId, onCredential) {
  if (!containerEl) return false;
  pendingCredentialCallback = onCredential;

  if (!clientId || !window.google?.accounts?.id) {
    return false;
  }

  if (gisInitializedClientId !== clientId) {
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response?.credential && pendingCredentialCallback) {
          pendingCredentialCallback(response.credential);
        }
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    gisInitializedClientId = clientId;
  }

  containerEl.innerHTML = '';
  const width = Math.min(340, Math.max(240, containerEl.clientWidth || 300));
  window.google.accounts.id.renderButton(containerEl, {
    theme: 'outline',
    size: 'large',
    type: 'standard',
    shape: 'pill',
    text: 'signin_with',
    locale: 'ko',
    width,
  });
  return true;
}
