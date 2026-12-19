import crypto from 'crypto';
import firebaseConfig from '../firebase-applet-config.json';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

const g = globalThis as typeof globalThis & {
  __chakMeyGoogleCertsCache?: CertCache;
};

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (g.__chakMeyGoogleCertsCache && g.__chakMeyGoogleCertsCache.expiresAt > now) {
    return g.__chakMeyGoogleCertsCache.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Failed to fetch Google public certificates');
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(Math.max(Number(maxAgeMatch[1]), 300), 86400) : 3600;

  g.__chakMeyGoogleCertsCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

export interface VerifiedGoogleOwnerToken {
  uid: string;
  email: string;
  name?: string;
}

/**
 * Verifies a Firebase Auth ID Token on the server using Google's official x509 certs.
 * Zero IAM or service account key required.
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedGoogleOwnerToken | null> {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    if (!encodedHeader || !encodedPayload || !encodedSig) return null;

    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const certs = await fetchGooglePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();
    const sigBuf = Buffer.from(encodedSig, 'base64url');
    const isValidSig = verifier.verify(certPem, sigBuf);
    if (!isValidSig) return null;

    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      aud?: unknown;
      iss?: unknown;
      sub?: unknown;
      exp?: unknown;
      iat?: unknown;
      email?: unknown;
      email_verified?: unknown;
      name?: unknown;
    };

    const projectId = firebaseConfig.projectId;
    const nowSec = Math.floor(Date.now() / 1000);

    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
      return null;
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;
    if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;
    if (payload.email_verified !== true) return null;

    return {
      uid: payload.sub,
      email: payload.email.trim().toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : undefined,
    };
  } catch {
    return null;
  }
}
