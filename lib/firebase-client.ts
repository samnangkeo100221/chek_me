'use client';

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

function getFirebaseAuth() {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInOwnerWithGoogle(): Promise<{
  idToken: string;
  email: string;
  displayName: string;
}> {
  const auth = getFirebaseAuth();
  const result = await signInWithPopup(auth, googleProvider);
  const idToken = await result.user.getIdToken(true);
  const email = result.user.email || '';
  const displayName = result.user.displayName || 'ម្ចាស់ហាង';
  if (!idToken || !email) {
    throw new Error('មិនអាចទទួលបានព័ត៌មាន Gmail ពី Google បានទេ។');
  }
  return { idToken, email, displayName };
}

export async function signOutOwnerGoogle(): Promise<void> {
  try {
    const auth = getFirebaseAuth();
    await signOut(auth);
  } catch {
    // Ignore sign-out errors if user signed in via branch username/password
  }
}
