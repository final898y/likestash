import type { FirebaseOptions } from 'firebase/app';
import { LoginForm } from '@/components/LoginForm';
import { getPublicFirebaseConfigRaw } from '@/lib/auth';

export const dynamic = 'force-dynamic';

function parseRuntimeFirebaseConfig(): FirebaseOptions | null {
  const raw = getPublicFirebaseConfigRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FirebaseOptions;
    return parsed.apiKey ? parsed : null;
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const firebaseConfig = parseRuntimeFirebaseConfig();
  return <LoginForm firebaseConfig={firebaseConfig} />;
}
