'use client';

import { copy } from '@/lib/copy';
import { useState } from 'react';
import { useCommunities } from '@/hooks';
import { compareCommunityNames, getCommunityEmoji } from '@/lib/community-presentation';
import { PageContainer } from '@/components/layout';
import { CommunityList, CreateCommunityButton } from '@/components/community';
import { useTechnologyTransitionPrefetch } from '@/components/community/technology-transition';
import { Card, Input } from '@/components/ui';
import { Search, TrendingUp, Clock, SortAsc } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Community } from '@/types';

const sortOptions = [
  { value: 'popular', label: copy.popular, icon: TrendingUp },
  { value: 'new', label: copy.new, icon: Clock },
  { value: 'alphabetical', label: 'A-Z', icon: SortAsc },
] as const;

function compareByDate(a: Community, b: Community) {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt) || compareCommunityNames(a, b);
}

const sortCommunities = {
  popular: (a: Community, b: Community) => b.subscriberCount - a.subscriberCount || compareByDate(a, b),
  new: compareByDate,
  alphabetical: compareCommunityNames,
};

export default function CommunitiesPage() {
  const [sort, setSort] = useState<keyof typeof sortCommunities>('popular');
  const [search, setSearch] = useState('');
  const { data, isLoading } = useCommunities();
  useTechnologyTransitionPrefetch();

  const query = search.trim().toLowerCase();
  const filteredCommunities = (data?.data ?? [])
    .filter(community =>
      community.name.toLowerCase().includes(query) ||
      community.displayName?.toLowerCase().includes(query)
    )
    .sort(sortCommunities[sort]);

  return (
    <PageContainer>
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">{copy.communities}</h1>
          <CreateCommunityButton />
        </div>

        {/* Filters */}
        <Card className="p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={copy.searchCommunities}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>

            {/* Sort */}
            <div className="flex gap-1 p-1 bg-muted rounded-lg">
              {sortOptions.map(option => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={sort === option.value}
                    onClick={() => setSort(option.value)}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none',
                      sort === option.value ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon aria-hidden="true" className="hidden h-4 w-4 sm:block" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>

        {/* List */}
        <CommunityList
          communities={filteredCommunities}
          isLoading={isLoading}
          technologyTransition
          getEmoji={getCommunityEmoji}
        />

        {/* No results */}
        {!isLoading && search && filteredCommunities.length === 0 && (
          <div className="text-center py-12">
            <p className="text-muted-foreground">{copy.noCommunitiesMatchingQuot}{search}{copy.quot}</p>
          </div>
        )}
      </div>
    </PageContainer>
  );
}
