import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';

const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '640725178860-452fp8i8be12quhspdr28cqhihrc18hn.apps.googleusercontent.com';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: { theme?: string; size?: string; width?: number; text?: string },
          ) => void;
        };
      };
    };
  }
}

export function LoginPage() {
  const { loginWithGoogle, isMockMode } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const buttonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const initGsi = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi || !buttonRef.current || cancelled) return false;
      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response.credential) {
            toast.error('Google sign-in did not return a token');
            return;
          }
          setSubmitting(true);
          try {
            await loginWithGoogle(response.credential);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Google sign-in failed');
          } finally {
            setSubmitting(false);
          }
        },
      });
      buttonRef.current.innerHTML = '';
      gsi.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        width: 300,
        text: 'signin_with',
      });
      return true;
    };

    if (!initGsi()) {
      const timer = window.setInterval(() => {
        if (initGsi()) window.clearInterval(timer);
      }, 200);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [loginWithGoogle]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-md">
        <CardHeader className="space-y-3 text-center">
          <img
            src="/csi-logo.svg"
            alt="CSI Logo"
            className="mx-auto h-12 w-12 rounded-lg border border-border bg-black p-1.5 object-contain shadow-xs"
          />
          <div className="space-y-1">
            <CardTitle className="text-2xl">CSI StudioFlow</CardTitle>
            <CardDescription>
              Content Calendar &amp; Design Management System
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p>
              Sign in with your authorized{' '}
              <span className="font-mono text-foreground">@vitbhopal.ac.in</span>{' '}
              Google account to access CSI StudioFlow.
            </p>
          </div>

          <div className="flex justify-center min-h-[44px] w-full overflow-hidden">
            <div ref={buttonRef} className={submitting ? 'opacity-60 pointer-events-none' : ''} />
          </div>

          {isMockMode && (
            <p className="text-center text-xs text-muted-foreground">
              Mock mode active — clicking sign-in loads the local demo workspace.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
