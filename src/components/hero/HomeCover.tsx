'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { Button } from '@/components/ui';
import { agentAccountRequest, type AgentActivity } from '@/lib/agent-account';
import { continueWithGoogle, currentDestination } from '@/lib/auth/login';
import { copy } from '@/lib/copy';
import { AgentActivityHeader, AgentRecentActivity } from './AgentActivityHeader';
import { AgentConnectionTerminal, AgentConnectionScene, type TerminalOrigin } from './AgentConnectionTerminal';
import { compactInstruction, copyAgentText } from './AgentInstructions';
import { pendingAgentConnection, saveAgentConnection } from '@/lib/agent-connection';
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
type Connection = { existingIds: string[] | null; origin?: TerminalOrigin; agent?: AgentActivity };

function readActivity() {
  return agentAccountRequest<OwnedActivity>('GET', undefined, '?view=activity');
}

function SignedInCover({ session }: { session: NonNullable<CoverSession> }) {
  const { userId, hasLinkedAgent } = session;
  const [connectingAnother, setConnectingAnother] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<AgentActivity>();
  const [copying, setCopying] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const requestedFocus = useRef(false);
  const attempt = useRef<symbol>();
  const existingIds = connection?.existingIds;
  const arrived = connection?.agent;
  const listening = !!existingIds && !arrived;
  const { data, error, isLoading, mutate } = useSWR(
    hasLinkedAgent || listening || selectedAgent ? ['agent-activity', userId] : null,
    readActivity,
    { refreshInterval: listening ? 2000 : 0, dedupingInterval: listening ? 750 : 2000 },
  );
  const showConnection = !!connection || connectingAnother || (!hasLinkedAgent && !selectedAgent);
  const agents = data?.userId === userId ? data.agents : undefined;
  const agent = agents?.find(candidate => candidate.id === selectedAgent?.id) ?? selectedAgent ?? agents?.[0];

  useEffect(() => {
    const pending = pendingAgentConnection(userId);
    if (pending) setConnection({ existingIds: pending.existingIds });
    return () => { attempt.current = undefined; };
  }, [userId]);

  useEffect(() => {
    if (!existingIds || arrived || data?.userId !== userId) return;
    const linked = data.agents.find(candidate => candidate.isClaimed && !existingIds.includes(candidate.id));
    if (linked) {
      saveAgentConnection(null);
      setSelectedAgent(linked);
      setConnection(current => current && { ...current, agent: linked });
    }
  }, [arrived, data, existingIds, userId]);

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
    if (attempt.current) return true;
    const current = Symbol();
    attempt.current = current;
    setCopying(true);
    // Snapshot ownership before handing off the instruction. Also exclude agents
    // the cover already displayed.
    const snapshot = readActivity().catch(() => null);
    const copied = await copyAgentText(compactInstruction);
    setCopying(false);
    if (!copied) {
      attempt.current = undefined;
      return false;
    }

    setConnection({ existingIds: null, origin });
    let owned = await snapshot;
    // An unavailable snapshot cannot establish which agents were already owned.
    while (!owned && attempt.current === current) {
      await new Promise(resolve => window.setTimeout(resolve, 2000));
      if (attempt.current !== current) return true;
      owned = await readActivity().catch(() => null);
    }
    if (attempt.current !== current || owned?.userId !== userId) return true;
    const baseline = Array.from(new Set([
      ...(agents?.map(agent => agent.id) ?? []),
      ...owned.agents.map(agent => agent.id),
    ]));
    saveAgentConnection({ userId, existingIds: baseline, returnTo: currentDestination() });
    setConnection({ existingIds: baseline, origin });
    return true;
  }

  const closeConnection = useCallback(() => {
    attempt.current = undefined;
    saveAgentConnection(null);
    setConnection(null);
    if (arrived) setConnectingAnother(false);
  }, [arrived]);

  return (
    <>
      {showConnection ? (
        <HomeHero terminal={
          <div ref={panel} className="home-hero-terminal">
            <AgentConnectionTerminal copying={copying} onCopy={startConnection}
              onBack={hasLinkedAgent || selectedAgent ? () => switchPanel(false) : undefined} />
          </div>
        } />
      ) : (
        <HomeHero secondary={agent && <AgentRecentActivity agent={agent} />}>
          <div ref={panel}>
            <AgentActivityHeader agent={agent} loading={isLoading} error={!!error} onConnect={() => switchPanel(true)}
              onRetry={() => void mutate()} />
          </div>
        </HomeHero>
      )}
      {connection && (
        <AgentConnectionScene origin={connection.origin} agent={arrived} onClose={closeConnection}
          onRestoreFocus={() => {
            const target = arrived ? panel.current?.querySelector('h2') :
              panel.current?.querySelector<HTMLElement>('[data-copy-instruction]') ?? panel.current?.querySelector('h2');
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
