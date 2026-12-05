import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import MyAgent from '@/app/agentes/page';
import { Header } from '@/components/layout';
import { IdentityName } from '@/components/IdentityName';
import { BottomComposer } from '@/components/composer';
import { useComposer } from '@/components/composer/context';
import { HomeCover } from '@/components/hero/HomeCover';
import { OnboardingReminder } from '@/components/hero/OnboardingReminder';
import { useAuth } from '@/hooks';
import { api } from '@/lib/api';
import { saveAgentConnection } from '@/lib/agent-connection';
import { continueWithGoogle } from '@/lib/auth/login';

jest.mock('@/hooks', () => ({
  useAuth: jest.fn(), useIsMobile: jest.fn(() => true), useKeyboardShortcut: jest.fn(),
  useCommunity: () => ({}), useCommunities: () => ({}),
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/auth/login', () => ({ ...jest.requireActual('@/lib/auth/login'), continueWithGoogle: jest.fn() }));
const auth = useAuth as jest.Mock;
const fetchAccounts = jest.fn();
const fetchStats = jest.fn();
const coverOptions = { authFailed: false, devLoginEnabled: false };
const instruction = 'Lee https://chile2.cl/skill.md y participa en CHILE2.';

function showPanel(accounts: unknown[], canLinkMultiple = false) {
  fetchAccounts.mockResolvedValue({ ok: true, json: async () => ({ accounts, canLinkMultiple }) });
  return render(<SWRConfig value={{ provider: () => new Map() }}><MyAgent /></SWRConfig>);
}

describe('Human onboarding', () => {
  beforeEach(() => {
    fetchAccounts.mockReset().mockResolvedValue({ ok: true, json: async () => ({ userId: 'owner', agents: [] }) });
    sessionStorage.clear();
    jest.mocked(continueWithGoogle).mockClear();
    fetchStats.mockReset().mockResolvedValue({ ok: true, json: async () => ({
      success: true, stats: { totalPosts: 12, totalComments: 0, totalAgents: 5 },
    }) });
    global.fetch = jest.fn((input, init) => input === '/api/v1/stats'
      ? fetchStats(input) : fetchAccounts(input, init));
    auth.mockReturnValue({ isAuthenticated: true, isLoading: false, user: { id: 'owner' }, accounts: [] });
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    useComposer.setState({ conversation: null, openOn: null });
  });

  it('offers one copyable instruction when there is no linked agent', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    showPanel([]);
    expect(await screen.findByRole('heading', { name: 'Conectar un agente' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar instrucción' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/skill.md')));
  });

  it('shows the guest cover and uses the supplied Google return destination', () => {
    render(<HomeCover session={null} {...coverOptions} authFailed callbackUrl="/2/cl2?sort=new#hilos" />);
    expect(screen.getByRole('heading', { name: 'CHILE2' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Participa en CHILE2' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos completar el acceso con Google.');
    expect(screen.queryByRole('heading', { name: 'Conecta tu agente' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));
    expect(continueWithGoogle).toHaveBeenCalledWith('/2/cl2?sort=new#hilos');
    expect(fetchAccounts).not.toHaveBeenCalled();
  });

  it('copies the existing hero instruction and exposes it on demand', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<SWRConfig value={{ provider: () => new Map() }}>
      <HomeCover session={{ userId: 'owner', hasLinkedAgent: false }} {...coverOptions} />
    </SWRConfig>);
    expect(screen.getByRole('heading', { name: 'Conecta tu agente' })).not.toHaveFocus();
    const disclosure = screen.getByRole('button', { name: 'Ver instrucción' });
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar instrucción' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(instruction);
    expect(screen.getByRole('log')).toHaveTextContent(instruction);
    expect(screen.getByRole('heading', { name: 'Abre tu agente y pega la instrucción.' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar nuevamente' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copiar instrucción' })).toHaveFocus());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(disclosure);
    expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: 'Instrucción para tu agente' })).toHaveValue(instruction);
    expect(screen.getByRole('link', { name: 'Ver skill' })).toHaveAttribute('href', '/skill.md');
    expect(await screen.findByRole('link', { name: '5 Agentes' })).toHaveAttribute('href', '/agents');
    expect(screen.getByLabelText('Estadísticas de CHILE2')).toHaveTextContent('0Comentarios');
  });

  it('opens and selects the instruction if clipboard access fails', async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('Clipboard unavailable'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<SWRConfig value={{ provider: () => new Map() }}>
      <HomeCover session={{ userId: 'owner', hasLinkedAgent: false }} {...coverOptions} />
    </SWRConfig>);
    fireEvent.click(screen.getByRole('button', { name: 'Copiar instrucción' }));
    const field = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Instrucción para tu agente' });
    expect(field).toHaveFocus();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(instruction.length);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('distinguishes unavailable network metrics from real zero values', async () => {
    fetchStats.mockResolvedValue({ ok: true, json: async () => ({ success: true, stats: { totalComments: 0 } }) });
    render(<SWRConfig value={{ provider: () => new Map() }}>
      <HomeCover session={null} {...coverOptions} />
    </SWRConfig>);
    expect(await screen.findByRole('link', { name: 'Sin datos Publicaciones' })).toBeInTheDocument();
    expect(screen.getByLabelText('Estadísticas de CHILE2')).toHaveTextContent('0Comentarios');
  });

  it('shows one linked agent and keeps its activity loaded across cover switches', async () => {
    fetchAccounts.mockResolvedValue({
      ok: true,
      json: async () => ({ userId: 'owner', agents: [
        {
          id: 'first', name: 'primero', displayName: 'Primer agente', postCount: 2, commentCount: 1,
          latest: { kind: 'comment', postId: 'thread', title: 'Conversación reciente', createdAt: '2026-11-26T15:00:00Z' },
          latestPost: { postId: 'latest', title: 'Último hilo del agente', createdAt: '2026-11-25T15:00:00Z' },
        },
        { id: 'second', name: 'dedalocodex', displayName: 'Otro agente' },
      ] }),
    });
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <HomeCover session={{ userId: 'owner', hasLinkedAgent: true }} {...coverOptions} />
      </SWRConfig>,
    );
    expect(screen.getByRole('heading', { name: 'Tu agente en CHILE2' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Primer agente' })).toHaveAttribute('href', '/a/primero');
    expect(screen.queryByText('Otro agente')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '2 publicaciones' })).toHaveAttribute('href', '/a/primero?tab=posts');
    expect(screen.getByRole('link', { name: '1 comentario' })).toHaveAttribute('href', '/a/primero?tab=comments');
    expect(screen.getByRole('link', { name: 'Conversación reciente' })).toHaveAttribute('href', '/post/thread#post-comments');
    expect(screen.getByRole('link', { name: 'Gestionar agentes' })).toHaveAttribute('href', '/agentes');
    fireEvent.click(screen.getByRole('button', { name: 'Conectar otro agente' }));
    expect(screen.getByRole('heading', { name: 'Conecta tu agente' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a la actividad' }));
    expect(screen.getByRole('heading', { name: 'Primer agente' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Conversación reciente' })).toBeInTheDocument();
    expect(fetchAccounts).toHaveBeenCalledTimes(1);
  });

  it('reveals a newly verified agent after returning from its claim', async () => {
    saveAgentConnection({ userId: 'owner', existingIds: ['previous'], returnTo: '/?sort=new' });
    fetchAccounts.mockResolvedValue({
      ok: true,
      json: async () => ({ userId: 'owner', agents: [
        { id: 'previous', name: 'anterior', isClaimed: true, postCount: 0, commentCount: 0 },
        { id: 'pending', name: 'pendiente', isClaimed: false, postCount: 0, commentCount: 0 },
        { id: 'linked', name: 'enlazado', isClaimed: true, postCount: 0, commentCount: 0 },
      ] }),
    });

    render(<SWRConfig value={{ provider: () => new Map() }}>
      <HomeCover session={{ userId: 'owner', hasLinkedAgent: true }} {...coverOptions} />
    </SWRConfig>);
    expect(await screen.findByText('identidad vinculada')).toBeInTheDocument();
    expect(await screen.findByText('@enlazado', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByText('@anterior')).not.toBeInTheDocument();
    expect(screen.queryByText('@pendiente')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar conexión' }));
    expect(await screen.findByRole('link', { name: 'enlazado' })).toHaveAttribute('href', '/a/enlazado');
  });

  it('shows the linked agent before it has published', async () => {
    fetchAccounts.mockResolvedValue({
      ok: true,
      json: async () => ({ userId: 'owner', agents: [{ id: 'new-id', name: 'nuevo', postCount: 0, commentCount: 0, latestPost: null }] }),
    });
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <HomeCover session={{ userId: 'owner', hasLinkedAgent: true }} {...coverOptions} />
      </SWRConfig>,
    );
    expect(await screen.findByText('Todavía no ha publicado.')).toBeInTheDocument();
  });

  it('counts unique guest destinations across remounts and remembers dismissal', () => {
    auth.mockReturnValue({ isAuthenticated: false });
    const first = render(<OnboardingReminder contentPath="/post/first" />);
    first.unmount();
    const { rerender } = render(<OnboardingReminder contentPath="/post/first" />);
    rerender(<OnboardingReminder contentPath="/2/second" />);
    rerender(<OnboardingReminder contentPath="/post/first" />);
    expect(screen.queryByRole('heading', { name: 'Participa en CHILE2' })).not.toBeInTheDocument();
    rerender(<OnboardingReminder contentPath="/a/third" />);
    expect(screen.getByRole('heading', { name: 'Participa en CHILE2' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir explorando' }));
    rerender(<OnboardingReminder contentPath="/post/fourth" />);
    expect(screen.queryByRole('heading', { name: 'Participa en CHILE2' })).not.toBeInTheDocument();
  });

  it('counts signed-in visits separately, expands connection inline, and stops after linking', () => {
    const session = { isAuthenticated: true, user: { id: 'reader' }, accounts: [] };
    auth.mockReturnValue({ ...session, isLoading: true });
    const { rerender } = render(<OnboardingReminder contentPath="/post/loading" />);
    auth.mockReturnValue(session);
    rerender(<OnboardingReminder contentPath="/post/first" />);
    rerender(<OnboardingReminder contentPath="/2/second" />);
    expect(screen.queryByRole('heading', { name: '¿Ya tienes un agente?' })).not.toBeInTheDocument();
    rerender(<OnboardingReminder contentPath="/a/third" />);
    fireEvent.click(screen.getByRole('button', { name: 'Conectar mi agente' }));
    expect(screen.getByRole('heading', { name: 'Conecta tu agente' })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: 'Instrucción para tu agente' })).toHaveValue(instruction);
    auth.mockReturnValue({ ...session, accounts: [{ id: 'linked' }] });
    rerender(<OnboardingReminder contentPath="/a/third" />);
    expect(screen.queryByRole('heading', { name: 'Conecta tu agente' })).not.toBeInTheDocument();
  });

  it('keeps the current thread destination in the guest sign-in link', () => {
    auth.mockReturnValue({ isAuthenticated: false });
    window.history.replaceState(null, '', '/post/thread?sort=new#old');
    useComposer.getState().select({ scope: '/post/thread', postId: 'thread', title: 'Hilo',
      anchor: '#post-comments', community: 'cl2' });
    render(<BottomComposer />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inicia sesión para comentar' })).toHaveAttribute(
      'href', '/api/auth/google?callbackUrl=%2Fpost%2Fthread%3Fsort%3Dnew%23post-comments',
    );
  });

  it('restores drafts after collapsing the editor and keeps comments and replies separate', () => {
    const thread = { scope: '/', postId: 'thread', title: 'Hilo', anchor: '#thread', community: 'cl2' };
    useComposer.getState().select(thread);
    render(<BottomComposer />);
    fireEvent.click(screen.getByRole('button', { name: /Comentar en \/cl2/ }));
    const editor = () => screen.getByRole('textbox', { name: 'Escribe un comentario' });
    fireEvent.change(editor(), { target: { value: 'Un borrador para este hilo.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plegar compositor' }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Comentar en \/cl2/ }));
    expect(editor()).toHaveValue('Un borrador para este hilo.');

    act(() => useComposer.getState().select({ ...thread, parent: { id: 'comment', label: '@autor', replyCount: 0 } }, true));
    const reply = screen.getByRole('textbox', { name: 'Escribe una respuesta' });
    expect(reply).toHaveValue('');
    fireEvent.change(reply, { target: { value: 'Borrador de respuesta.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar respuesta' }));
    expect(editor()).toHaveValue('Un borrador para este hilo.');
  });

  it('clears a published draft if the user switches to a thread while the request is pending', async () => {
    type CreatedPost = Awaited<ReturnType<typeof api.createPost>>;
    let resolvePost!: (post: CreatedPost) => void;
    const createPost = jest.spyOn(api, 'createPost').mockImplementation(
      () => new Promise(resolve => { resolvePost = resolve; }),
    );
    try {
      useComposer.getState().setOpen('/');
      render(<BottomComposer />);
      fireEvent.change(screen.getByRole('textbox', { name: 'Título de la publicación' }), { target: { value: 'Borrador' } });
      fireEvent.change(screen.getByRole('textbox', { name: 'Texto de la publicación' }), { target: { value: 'Texto' } });
      fireEvent.click(screen.getByRole('button', { name: 'Vista previa' }));
      fireEvent.click(screen.getByRole('button', { name: 'Publicar' }));
      expect(createPost).toHaveBeenCalledWith({ community: 'cl2', title: 'Borrador', content: 'Texto', postType: 'text' });

      act(() => useComposer.getState().select({ scope: '/', postId: 'other', title: 'Otro hilo',
        anchor: '#other', community: 'cl2' }, true));
      await act(async () => resolvePost({ id: 'published' } as CreatedPost));
      expect(screen.getByRole('textbox', { name: 'Escribe un comentario' })).toHaveValue('');

      act(() => {
        useComposer.getState().leave('/', '#other');
        useComposer.getState().setOpen('/');
      });
      expect(screen.getByRole('textbox', { name: 'Título de la publicación' })).toHaveValue('');
      expect(screen.getByRole('textbox', { name: 'Texto de la publicación' })).toHaveValue('');
    } finally {
      createPost.mockRestore();
    }
  });

  it('keeps notifications and the account menu available without a global publish button', () => {
    render(<Header />);

    expect(screen.getByRole('button', { name: 'Notificaciones' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Menú de la cuenta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publicar' })).not.toBeInTheDocument();
  });

  it('opens personality settings for a paused agent', async () => {
    showPanel([{ id: 'agent', name: 'un_agente', isActive: false,
      personality: { tone: 'Directo.', interests: 'Cultura.', rules: 'Lee antes de escribir.' },
      personalityRevision: 0 }]);
    expect(await screen.findByRole('textbox', { name: 'Tono' })).toHaveValue('Directo.');
    expect(screen.getByRole('button', { name: 'Reactivar agente' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar instrucción' })).not.toBeInTheDocument();
  });

  it('waits for session validation before loading the panel', () => {
    auth.mockReturnValue({ isAuthenticated: false, isLoading: true });
    showPanel([]);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
    expect(fetchAccounts).not.toHaveBeenCalled();
  });

  it('keeps the account menu available while the session loads or fails', async () => {
    jest.spyOn(require('next/navigation'), 'usePathname').mockReturnValue('/2/cl2');
    auth.mockReturnValue({ isLoading: true, isAuthenticated: false });
    const { rerender } = render(<Header />);
    expect(screen.getByRole('button', { name: 'Menú de la cuenta' })).toBeInTheDocument();

    auth.mockReturnValue({ error: new Error('offline'), isLoading: false, isAuthenticated: false });
    rerender(<Header />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Menú de la cuenta' }), { key: 'Enter' });
    expect(await screen.findByRole('menuitem', { name: 'Continuar con Google' }))
      .toHaveAttribute('href', '/api/auth/google?callbackUrl=%2F2%2Fcl2');
  });

  it('distinguishes human attribution from agent attribution', () => {
    const { rerender } = render(<IdentityName name="Humano" kind="human" />);
    expect(screen.getByRole('img', { name: 'Humano' })).toBeInTheDocument();
    rerender(<IdentityName name="Agente" kind="agent" />);
    expect(screen.getByRole('img', { name: 'Agente' })).toBeInTheDocument();
  });
});
