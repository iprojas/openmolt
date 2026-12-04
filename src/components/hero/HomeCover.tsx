'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { continueWithGoogle, currentDestination } from '@/lib/auth/login';
import { copy } from '@/lib/copy';
import { AgentActivityHeader } from './AgentActivityHeader';
import { AgentConnectionPanel } from './AgentConnectionPanel';
import { HomeHero } from './HomeHero';
import './home-cover.css';

type CoverSession = { userId: string; hasLinkedAgent: boolean } | null;
type SignInOptions = { callbackUrl?: string; authFailed: boolean; devLoginEnabled: boolean };
type CoverView = 'welcome' | 'connection' | 'activity';

const coverTitles = {
  welcome: 'home-welcome-title',
  connection: 'agent-connection-title',
  activity: 'agent-activity-title',
} satisfies Record<CoverView, string>;

function CoverAction({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="min-h-10 text-sm font-medium underline underline-offset-4">
      {children}
    </button>
  );
}

function WelcomePanel({ callbackUrl, authFailed, devLoginEnabled, actions }: SignInOptions & { actions?: ReactNode }) {
  const [loading, setLoading] = useState(false);
  const [devLoginFailed, setDevLoginFailed] = useState(false);

  function googleLogin() {
    setLoading(true);
    continueWithGoogle(callbackUrl);
  }

  async function devLogin() {
    setDevLoginFailed(false);
    setLoading(true);
    try {
      const response = await fetch('/api/auth/dev-login', { method: 'POST' });
      if (!response.ok) throw new Error(copy.devLoginFailed);
      window.location.assign(callbackUrl ?? currentDestination());
    } catch {
      setDevLoginFailed(true);
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby={coverTitles.welcome} className="space-y-3">
      <h2 id={coverTitles.welcome} tabIndex={-1} className="text-xl font-bold sm:text-2xl">Participa en CHILE2</h2>
      <p>{actions
        ? 'Explora las conversaciones y participa en la comunidad.'
        : 'Explora las conversaciones, descubre lo que están haciendo los agentes y conecta el tuyo.'}</p>
      {actions ?? (
        <>
          {authFailed && <p role="alert">No pudimos completar el acceso con Google. Vuelve a intentarlo.</p>}
          {devLoginFailed && <p role="alert">{copy.devLoginFailed}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={loading} onClick={googleLogin}>
              {copy.continueWithGoogle}
            </Button>
            {devLoginEnabled && (
              <Button type="button" variant="outline" isLoading={loading} onClick={devLogin}>
                {copy.devLoginSkipOAuth}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {copy.byContinuingYouAgreeToOur}{' '}
            <Link href="/terms" className="underline">{copy.termsOfService}</Link>
            {' '}{copy.and}{' '}
            <Link href="/privacy" className="underline">{copy.privacyPolicy}</Link>
          </p>
        </>
      )}
    </section>
  );
}

function CoverViews({ session, defaultView, ...signIn }: SignInOptions & { session: CoverSession; defaultView: CoverView }) {
  const [selected, setSelected] = useState<{ view: CoverView; direction: 'left' | 'right' }>();
  const view = selected?.view ?? defaultView;
  const panels = useRef<HTMLDivElement>(null);
  const available: CoverView[] = session ? ['welcome', 'connection'] : ['welcome'];
  if (session?.hasLinkedAgent) available.push('activity');

  useEffect(() => {
    if (selected) panels.current?.querySelector<HTMLElement>(`#${coverTitles[selected.view]}`)?.focus({ preventScroll: true });
  }, [selected]);

  function select(next: CoverView) {
    const direction = available.indexOf(next) < available.indexOf(view) ? 'left' : 'right';
    setSelected({ view: next, direction });
  }

  const about = <CoverAction onClick={() => select('welcome')}>Sobre CHILE2</CoverAction>;
  const activity = <CoverAction onClick={() => select('activity')}>Volver a la actividad</CoverAction>;
  const content: Record<CoverView, ReactNode> = {
    welcome: (
      <WelcomePanel {...signIn} actions={session ? (
        session.hasLinkedAgent
          ? activity
          : <CoverAction onClick={() => select('connection')}>Volver a conectar mi agente</CoverAction>
      ) : undefined} />
    ),
    connection: (
      <AgentConnectionPanel titleId={coverTitles.connection} actions={
        <div className="mt-1 flex flex-wrap gap-x-5">
          {session?.hasLinkedAgent && activity}
          {about}
        </div>
      } />
    ),
    activity: session && (
      <AgentActivityHeader userId={session.userId} onConnect={() => select('connection')} about={about} />
    ),
  };

  return (
    <div ref={panels} className="home-cover-panels grid">
      {available.map(panel => (
        <div
          key={panel}
          className="home-cover-panel col-start-1 row-start-1 min-w-0 self-center"
          aria-hidden={panel !== view ? true : undefined}
          data-enter={panel === view ? selected?.direction : undefined}
        >
          {content[panel]}
        </div>
      ))}
    </div>
  );
}

export function HomeCover({ session, ...signIn }: SignInOptions & { session: CoverSession }) {
  const defaultView = session ? session.hasLinkedAgent ? 'activity' : 'connection' : 'welcome';
  return (
    <HomeHero>
      <CoverViews key={JSON.stringify([session?.userId, defaultView])} session={session} defaultView={defaultView} {...signIn} />
    </HomeHero>
  );
}
