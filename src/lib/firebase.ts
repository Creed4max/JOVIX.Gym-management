import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/gmail.send'] as const;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleAuthProvider.addScope(scope);
}

// In-memory only OAuth access token cache (never stored in localStorage/sessionStorage).
let cachedGmailAccessToken: string | null = null;
let cachedGmailAccountEmail: string | null = null;

export function setGmailAccessToken(token: string | null, email?: string | null) {
  cachedGmailAccessToken = token;
  cachedGmailAccountEmail = token ? (email ?? cachedGmailAccountEmail) : null;
}

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function getGmailAccountEmail(): string | null {
  return cachedGmailAccountEmail;
}

export async function connectGmailForSending(): Promise<{
  accessToken: string;
  email: string | null;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent' });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Gmail send permission from Google. Please try again.');
  }

  cachedGmailAccessToken = credential.accessToken;
  cachedGmailAccountEmail = result.user.email ?? null;
  return {
    accessToken: cachedGmailAccessToken,
    email: cachedGmailAccountEmail,
  };
}
