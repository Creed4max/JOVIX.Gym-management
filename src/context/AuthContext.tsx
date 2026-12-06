import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  auth,
  connectGmailForSending,
  getGmailAccountEmail,
  getGmailAccessToken,
  googleAuthProvider,
  setGmailAccessToken,
} from '../lib/firebase';
import { api, setLocalAuthToken } from '../services/api';
import type { AuthUser, GymSettings } from '../types/gym';

interface AuthContextValue {
  user: AuthUser | null;
  settings: GymSettings | null;
  loading: boolean;
  gmailConnected: boolean;
  gmailEmail: string | null;
  connectGmail: () => Promise<string | null>;
  clearGmailConnection: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  setupLocalAdmin: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSettings: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<GymSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [gmailConnected, setGmailConnected] = useState(() => Boolean(getGmailAccessToken()));
  const [gmailEmail, setGmailEmail] = useState<string | null>(() => getGmailAccountEmail());

  const loadSessionProfile = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me.user);
      setSettings(me.settings);
    } catch {
      setUser(null);
      setSettings(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;
      if (firebaseUser) {
        setLocalAuthToken(null);
        await loadSessionProfile();
        if (active) {
          setGmailConnected(Boolean(getGmailAccessToken()));
          setGmailEmail(getGmailAccountEmail());
        }
      } else {
        setGmailAccessToken(null);
        setGmailConnected(false);
        setGmailEmail(null);
      }
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadSessionProfile]);

  const signInWithGoogle = useCallback(async () => {
    setLocalAuthToken(null);
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setGmailAccessToken(credential.accessToken, result.user.email ?? null);
      setGmailConnected(true);
      setGmailEmail(result.user.email ?? null);
    }
    await loadSessionProfile();
  }, [loadSessionProfile]);

  const connectGmail = useCallback(async () => {
    const { email } = await connectGmailForSending();
    setGmailConnected(true);
    setGmailEmail(email);
    return email;
  }, []);

  const clearGmailConnection = useCallback(() => {
    setGmailAccessToken(null);
    setGmailConnected(false);
    setGmailEmail(null);
  }, []);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      const res = await api.loginLocalAdmin({ email, password });
      setLocalAuthToken(res.token);
      setUser(res.user);
      try {
        const s = await api.getSettings();
        setSettings(s);
      } catch {
        // fallback if settings not yet persisted
      }
    },
    []
  );

  const setupLocalAdmin = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await api.setupLocalAdmin({ name, email, password });
      setLocalAuthToken(res.token);
      setUser(res.user);
      try {
        const s = await api.getSettings();
        setSettings(s);
      } catch {
        // ignore
      }
    },
    []
  );

  const logout = useCallback(async () => {
    setLocalAuthToken(null);
    setGmailAccessToken(null);
    setGmailConnected(false);
    setGmailEmail(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
    setUser(null);
    setSettings(null);
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s);
    } catch {
      // ignore
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        loading,
        gmailConnected,
        gmailEmail,
        connectGmail,
        clearGmailConnection,
        signInWithGoogle,
        signInWithPassword,
        setupLocalAdmin,
        logout,
        refreshSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
