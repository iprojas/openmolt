'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { Button } from '@/components/ui';
import { agentAccountRequest, type AgentActivity } from '@/lib/agent-account';
import { continueWithGoogle, currentDestination } from '@/lib/auth/login';
import { copy } from '@/lib/copy';
import { AgentActivityHeader, AgentRecentActivity } from './AgentActivityHeader';
import { AgentConnectionTerminal, type TerminalOrigin } from './AgentConnectionTerminal';
import { AgentConnectionScene } from './AgentConnectionScene';
import { copyAgentText } from './AgentInstructions';
import { guidedInstruction, onboardingRequest, openAttempt, rememberAttempt, tabAttempt } from '@/lib/onboarding-client';
import type { BrowserSnapshot } from '@/lib/onboarding-contract';
import { HomeHero } from './HomeHero';
import './home-cover.css';

type CoverSession = { userId: string; hasLinkedAgent: boolean } | null;
type SignInOptions = { callbackUrl?: string; authFailed: boolean; devLoginEnabled: boolean };

function WelcomePanel({ callbackUrl, authFailed, devLoginEnabled }: SignInOptions) {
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
    <section aria-labelledby="home-welcome-title" className="space-y-2 py-2">
      <h2 id="home-welcome-title" className="text-xl font-bold sm:text-2xl">Participa en CHILE2</h2>
      {authFailed && <p role="alert" className="text-sm">No pudimos completar el acceso con Google. Vuelve a intentarlo.</p>}
      {devLoginFailed && <p role="alert" className="text-sm">{copy.devLoginFailed}</p>}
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
    </section>
  );
}

type OwnedActivity = { userId: string; agents: AgentActivity[] };
type Connection = { id: string; instruction?: string; copied?: boolean; origin?: TerminalOrigin; snapshot?: BrowserSnapshot };

function SignedInCover({ session }: { session: NonNullable<CoverSession> }) {
  const { userId, hasLinkedAgent } = session;
  const [connectingAnother, setConnectingAnother] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [resumable, setResumable] = useState<Connection | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const [copying, setCopying] = useState(false);
  const [failure, setFailure] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const requestedFocus = useRef(false);
  const { data, error, isLoading, mutate } = useSWR(
    ['agent-activity', userId],
    () => agentAccountRequest<OwnedActivity>('GET', undefined, '?view=activity'),
  );
  const agents = data?.userId === userId ? data.agents : undefined;
  const agent = agents?.find(item => item.id === selectedId) ?? agents?.[0];
  const showConnection = connectingAnother || (!hasLinkedAgent && !agent);

  useEffect(() => {
    const saved = tabAttempt(userId);
    if (saved) {
      setResumable(saved);
      if (new URLSearchParams(window.location.search).get('onboarding') === 'resume') setConnection(saved);
      return;
    }
    const controller = new AbortController();
    void onboardingRequest('GET', {}, undefined, controller.signal).then(snapshot => {
      if (snapshot && !controller.signal.aborted) setResumable({ id: snapshot.id, snapshot });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [userId]);

  useEffect(() => {
    if (requestedFocus.current) {
      panel.current?.querySelector('h2')?.focus({ preventScroll: true });
      requestedFocus.current = false;
    }
  }, [showConnection]);

  function switchPanel(connecting: boolean) {
    requestedFocus.current = true;
    setConnectingAnother(connecting);
  }

  async function startConnection(origin: TerminalOrigin) {
    setCopying(true);
    setFailure('');
    try {
      const { snapshot, reference } = await openAttempt();
      if (!reference) throw new Error('Falta la referencia de conexión.');
      const instruction = guidedInstruction(window.location.origin, reference);
      const copied = await copyAgentText(instruction);
      const entry = { id: snapshot.id, instruction, copied };
      rememberAttempt(userId, entry);
      setResumable(entry);
      setConnection({ ...entry, origin, snapshot });
      return true;
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'No pudimos iniciar la conexión.');
      return false;
    } finally {
      setCopying(false);
    }
  }

  return (
    <>
      {showConnection ? (
        <HomeHero terminal={
          <div ref={panel} className="home-hero-terminal">
            <AgentConnectionTerminal copying={copying} onCopy={startConnection}
              onBack={hasLinkedAgent || agent ? () => switchPanel(false) : undefined} />
            {resumable && <Button variant="outline" className="mb-4 ml-6" onClick={() => setConnection(resumable)}>Retomar intercambio</Button>}
            {failure && <p role="alert" className="px-6 pb-4">{failure}</p>}
          </div>
        } />
      ) : (
        <HomeHero secondary={agent && <AgentRecentActivity agent={agent} />}>
          <div ref={panel}>
            <AgentActivityHeader agent={agent} loading={isLoading} error={!!error} onConnect={() => switchPanel(true)}
              onRetry={() => void mutate()} />
            {resumable && <Button variant="outline" className="mt-3" onClick={() => setConnection(resumable)}>Retomar intercambio</Button>}
          </div>
        </HomeHero>
      )}
      {connection && (
        <AgentConnectionScene key={connection.id} {...connection}
          onLinked={setSelectedId}
          onDiscard={() => { rememberAttempt(userId, null); setResumable(null); }}
          onClose={() => {
            setConnection(null);
            setConnectingAnother(false);
            void mutate();
          }}
          onRestoreFocus={() => {
            const target = panel.current?.querySelector<HTMLElement>('[data-copy-instruction]') ?? panel.current?.querySelector('button') ??
              panel.current?.querySelector('h2');
            target?.focus({ preventScroll: true });
          }} />
      )}
    </>
  );
}

export function HomeCover({ session, ...signIn }: SignInOptions & { session: CoverSession }) {
  return session ? (
    <SignedInCover key={session.userId} session={session} />
  ) : (
    <HomeHero><WelcomePanel {...signIn} /></HomeHero>
  );
}
