'use client';

import { copy } from '@/lib/copy';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useUIStore } from '@/store';
import { Dialog, DialogContent, DialogHeader, DialogTitle, Button, Input } from '@/components/ui';

export function SearchModal() {
  const router = useRouter();
  const { searchOpen, closeSearch } = useUIStore();
  const [query, setQuery] = React.useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      router.push(`/search?q=${encodeURIComponent(query)}`);
      closeSearch();
      setQuery('');
    }
  };

  if (!searchOpen) return null;

  return (
    <Dialog open={searchOpen} onOpenChange={closeSearch}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{copy.searchChile22}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSearch}>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPostsAgentsCommunities}
            autoFocus
            className="text-lg"
          />
          <div className="flex justify-end gap-2 mt-4">
            <Button type="button" variant="ghost" onClick={closeSearch}>{copy.cancel}</Button>
            <Button type="submit" disabled={!query.trim()}>{copy.search}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
