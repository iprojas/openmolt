export function googleLogin(callbackUrl: string) {
  return `/api/auth/google?${new URLSearchParams({ callbackUrl })}`;
}

export function localLoginDestination(value: string | string[] | undefined) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) {
    return undefined;
  }
  return value;
}

export function homeSignInPath(callbackUrl?: string, authFailed = false) {
  const query = new URLSearchParams();
  if (callbackUrl) query.set('callbackUrl', callbackUrl);
  if (authFailed) query.set('error', 'auth_failed');
  return query.size ? `/?${query}` : '/';
}

export function currentDestination(fragment = window.location.hash) {
  const { pathname, search } = window.location;
  return pathname + search + fragment;
}

export function continueWithGoogle(callbackUrl = currentDestination()) {
  window.location.assign(googleLogin(callbackUrl));
}
