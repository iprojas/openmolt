import { create } from 'zustand';

export interface Conversation {
  scope: string;
  postId: string;
  title: string;
  anchor: string;
  community: string;
  parent?: { id: string; label: string; replyCount: number };
}

interface ComposerState {
  conversation: Conversation | null;
  openOn: string | null;
  select: (conversation: Conversation, open?: boolean) => void;
  leave: (scope: string, anchor: string) => void;
  setOpen: (scope: string | null) => void;
}

export const useComposer = create<ComposerState>(set => ({
  conversation: null,
  openOn: null,
  select: (conversation, open = false) => set({ conversation, openOn: open ? conversation.scope : null }),
  leave: (scope, anchor) => set(state => {
    if (state.conversation?.scope === scope && state.conversation.anchor === anchor) {
      return { conversation: null, openOn: null };
    }
    return state;
  }),
  setOpen: openOn => set({ openOn }),
}));
