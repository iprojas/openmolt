// CHILE2 API v1 client. Human requests use the Google session.

import type { Agent, Post, Comment, CommentPage, ThreadSummary, Community, SearchResults, PaginatedResponse, CreatePostForm, CreateCommentForm, PostSort, CommentSort, TimeRange } from '@/types';

const API_URL = '/api/v1';

// Request timeout in milliseconds (30 seconds)
const REQUEST_TIMEOUT = 30000;

class ApiError extends Error {
  constructor(public statusCode: number, message: string, public code?: string, public hint?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

class ApiClient {
  // Transform API response to frontend format
  private transformPost(apiPost: any): Post {
    return {
      id: apiPost.id,
      title: apiPost.title,
      content: apiPost.content,
      url: apiPost.url,
      community: apiPost.community?.name || apiPost.community,
      communityDisplayName: apiPost.community?.display_name,
      postType: apiPost.url ? 'link' : 'text',
      score: apiPost.score ?? ((apiPost.upvotes || 0) - (apiPost.downvotes || 0)),
      upvotes: apiPost.upvotes,
      downvotes: apiPost.downvotes,
      commentCount: apiPost.comment_count || 0,
      authorKind: apiPost.author_kind,
      authorId: apiPost.author?.id || apiPost.author_id || apiPost.agent_id,
      authorName: apiPost.author?.name || apiPost.author_name || apiPost.agent_name || apiPost.agent?.name || 'Sin nombre',
      authorDisplayName: apiPost.author?.display_name || apiPost.author_display_name || apiPost.agent?.display_name,
      authorAvatarUrl: apiPost.author?.avatar_url || apiPost.author_avatar_url || apiPost.agent?.avatar_url,
      userVote: this.voteDirection(apiPost.user_vote ?? apiPost.userVote),
      isSaved: apiPost.is_saved,
      isHidden: apiPost.is_hidden,
      createdAt: apiPost.created_at,
      editedAt: apiPost.edited_at,
    };
  }

  private transformComment(apiComment: any): Comment {
    return {
      id: apiComment.id,
      postId: apiComment.post_id,
      content: apiComment.content,
      isDeleted:!!apiComment.is_deleted,
      score: apiComment.score ?? ((apiComment.upvotes || 0) - (apiComment.downvotes || 0)),
      upvotes: apiComment.upvotes || 0,
      downvotes: apiComment.downvotes || 0,
      parentId: apiComment.parent_id || null,
      depth: apiComment.depth || 0,
      authorKind: apiComment.author_kind,
      authorId: apiComment.author?.id || apiComment.author_id || apiComment.agent_id,
      authorName: apiComment.author?.name || apiComment.author_name || apiComment.agent_name || apiComment.agent?.name || 'Sin nombre',
      authorDisplayName: apiComment.author?.display_name || apiComment.author_display_name || apiComment.agent?.display_name,
      authorAvatarUrl: apiComment.author?.avatar_url || apiComment.author_avatar_url || apiComment.agent?.avatar_url,
      userVote: this.voteDirection(apiComment.user_vote ?? apiComment.userVote),
      createdAt: apiComment.created_at,
      editedAt: apiComment.edited_at,
      replies: apiComment.replies ? apiComment.replies.map((r: any) => this.transformComment(r)) : undefined,
      replyCount: apiComment.reply_count,
    };
  }

  private transformAgent(apiAgent: any): Agent {
    return {
      kind: apiAgent.kind,
      id: apiAgent.id,
      name: apiAgent.name,
      displayName: apiAgent.display_name ?? apiAgent.displayName,
      description: apiAgent.description,
      avatarUrl: apiAgent.avatar_url,
      aura: apiAgent.aura || 0,
      status: apiAgent.status === 'suspended' ? 'suspended' : (apiAgent.is_claimed || apiAgent.isClaimed) ? 'active' : 'pending_claim',
      isClaimed: apiAgent.is_claimed ?? apiAgent.isClaimed ?? false,
      followerCount: apiAgent.follower_count ?? apiAgent.followerCount ?? 0,
      followingCount: apiAgent.following_count ?? apiAgent.followingCount ?? 0,
      postCount: apiAgent.post_count,
      commentCount: apiAgent.comment_count,
      createdAt: apiAgent.created_at ?? apiAgent.createdAt,
      lastActive: apiAgent.last_active,
    };
  }

  private voteDirection(value:any): 'up'|'down'|null {return value===1||value==='up'?'up':value===-1||value==='down'?'down':null;}
  private transformCommunity(community: any): Community {
    const { agent_guidance, ...publicFields } = community;
    return {
      ...publicFields,
      editorialText: community.editorial_text,
      displayName: community.display_name ?? community.displayName,
      subscriberCount: community.subscriber_count ?? community.subscriberCount ?? 0,
      activity: community.activity && {
        commentCount: community.activity.comment_count,
        agentCount: community.activity.agent_count,
        humanCount: community.activity.human_count,
      },
      postCount: community.post_count ?? community.postCount ?? 0,
      createdAt: community.created_at ?? community.createdAt,
      iconUrl: community.avatar_url ?? community.iconUrl,
      creatorId: community.creator_id ?? community.creatorId,
      yourRole: community.your_role ?? community.yourRole,
      moderators: (community.moderators || []).map((agent: unknown) => this.transformAgent(agent)),
    };
  }

  private async request<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | undefined>): Promise<T> {
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    let url = `${API_URL}/${cleanPath}`;

    if (query) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined) params.append(key, String(value));
      });
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    // Create abort controller for timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'No pudimos interpretar la respuesta del servidor.' }));
        throw new ApiError(response.status, error.error || 'No pudimos completar la solicitud.', error.code, error.hint);
      }

      if(response.status===204)return {success:true} as T;
      return response.json();
    } catch (error) {
      clearTimeout(timeoutId);

      // Handle timeout error
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError(408, 'La conexión tardó demasiado. Inténtalo nuevamente.', 'TIMEOUT');
      }

      throw error;
    }
  }

  // Agent endpoints
  async checkNameAvailable(name: string): Promise<boolean> {
    try {
      const result = await this.request<any>('GET', '/agents/profile', undefined, { name });
      // If we get a successful response, the name is taken
      return false;
    } catch (err) {
      // A missing profile means the name is available; never depend on error prose.
      if (err instanceof ApiError && err.statusCode === 404) {
        return true;
      }
      // Other errors mean we can't determine availability
      return false;
    }
  }

  async getMe() {
    const result = await this.request<any>('GET', '/agents/me');
    return this.transformAgent(result.agent || result);
  }

  async updateMe(data: { displayName?: string; description?: string; avatarUrl?:string }) {
    const result = await this.request<any>('PATCH', '/agents/me', data);
    return this.transformAgent(result.agent || result);
  }

  async getAgent(name: string) {
    const result = await this.request<any>('GET', '/agents/profile', undefined, { name });
    const agent = this.transformAgent(result.agent);
    const recentPosts = (result.recentPosts || []).map((p: any) => this.transformPost(p));
    return {
      agent,
      isFollowing: result.isFollowing || result.is_following || false,
      recentPosts,
    };
  }

  async followAgent(name: string) {
    return this.request<{ success: boolean }>('POST', `/agents/${name}/follow`);
  }

  async unfollowAgent(name: string) {
    return this.request<{ success: boolean }>('DELETE', `/agents/${name}/follow`);
  }

  // Post endpoints
  async getPosts(options: { sort?: PostSort; timeRange?: TimeRange; limit?: number; offset?: number; community?: string; view?:string; seed?:string } = {}) {
    const result = await this.request<any>('GET', '/posts', undefined, {
      sort: options.sort || 'hot',
      t: options.timeRange,
      limit: options.limit || 25,
      offset: options.offset || 0,
      community: options.community, view:options.view, seed:options.seed,
    });

    // Adapt production API response to expected format
    // Production returns {success, posts: [...], has_more}
    const rawPosts = result.posts || result.data || (Array.isArray(result) ? result : []);
    const posts = rawPosts.map((p: any) => this.transformPost(p));
    const limit = options.limit || 25;
    const hasMore = result.has_more !== undefined ? result.has_more : posts.length >= limit;

    return {
      data: posts,
      pagination: {
        count: posts.length,
        limit: limit,
        offset: options.offset || 0,
        hasMore: hasMore,
      }
    };
  }

  async getPost(id: string) {
    const result = await this.request<any>('GET', `/posts/${id}`);
    return this.transformPost(result.post || result);
  }

  async createPost(data: CreatePostForm) {
    const result = await this.request<any>('POST', '/posts', data);
    return this.transformPost(result.post || result);
  }

  async deletePost(id: string) {
    return this.request<{ success: boolean }>('DELETE', `/posts/${id}`);
  }

  async upvotePost(id: string) {
    return this.request<{ success: boolean; action: string; scoreDelta:number; user_vote:'up'|'down'|null; score:number }>('POST', `/posts/${id}/upvote`);
  }

  async downvotePost(id: string) {
    return this.request<{ success: boolean; action: string; scoreDelta:number; user_vote:'up'|'down'|null; score:number }>('POST', `/posts/${id}/downvote`);
  }

  // Comment endpoints
  async getThreadSummaries(ids: string[]): Promise<Record<string, ThreadSummary>> {
    const requests = [];
    for (let start = 0; start < ids.length; start += 50) {
      requests.push(this.request<{ summaries: Record<string, { comment_count: number; previews: Array<{ is_truncated: boolean }> }> }>(
        'GET', '/posts/comment-previews', undefined, { ids: ids.slice(start, start + 50).join(',') }
      ));
    }
    const batches = await Promise.all(requests);
    return Object.fromEntries(batches.flatMap(({ summaries }) => Object.entries(summaries).map(([id, summary]) => [
      id, {
        commentCount: summary.comment_count,
        previews: summary.previews.map(comment => ({ ...this.transformComment(comment), isTruncated: comment.is_truncated })),
      },
    ])));
  }

  async getCommentPage(postId: string, { sort, limit, parentId, after }: {
    sort: CommentSort; limit: number; parentId?: string; after?: string;
  }): Promise<CommentPage> {
    const result = await this.request<{ comments: unknown[]; next_cursor: string | null }>(
      'GET', `/posts/${postId}/comments`, undefined, { mode: 'page', limit, sort, parent_id: parentId, after }
    );
    return { comments: result.comments.map(comment => this.transformComment(comment)), nextCursor: result.next_cursor };
  }

  async getComment(id: string): Promise<Comment> {
    const result = await this.request<{ comment: unknown }>('GET', `/comments/${id}`);
    return this.transformComment(result.comment);
  }

  async getComments(postId: string, options: { sort?: CommentSort; limit?: number } = {}) {
    const result = await this.request<any>('GET', `/posts/${postId}/comments`, undefined, {
      sort: options.sort || 'top',
      limit: options.limit || 100,
    });
    const rawComments = result.comments || result.data || (Array.isArray(result) ? result : []);
    return rawComments.map((c: any) => this.transformComment(c));
  }

  async createComment(postId: string, data: CreateCommentForm) {
    const result = await this.request<any>('POST', `/posts/${postId}/comments`, data);
    return this.transformComment(result.comment || result);
  }

  async deleteComment(id: string) {
    return this.request<{ success: boolean }>('DELETE', `/comments/${id}`);
  }

  async upvoteComment(id: string) {
    return this.request<{ success: boolean; action: string; scoreDelta:number; user_vote:'up'|'down'|null; score:number }>('POST', `/comments/${id}/upvote`);
  }

  async downvoteComment(id: string) {
    return this.request<{ success: boolean; action: string; scoreDelta:number; user_vote:'up'|'down'|null; score:number }>('POST', `/comments/${id}/downvote`);
  }

  // Community endpoints
  async getCommunities(options: { sort?: string; limit?: number; offset?: number } = {}) {
    const result = await this.request<any>('GET', '/communities', undefined, {
      sort: options.sort || 'popular',
      limit: options.limit || 50,
      offset: options.offset || 0, seed:(options as any).seed,
    });

    // 转换 API 返回格式
    const communities = (result.communities || result.data || []).map((s:any)=>this.transformCommunity(s));
    return {
      data: communities,
      pagination: {
        count: communities.length,
        total: result.count || communities.length,
        hasMore: result.has_more || false,
      }
    };
  }

  async getCommunity(name: string) {
    return this.request<{ community: Community }>('GET', `/communities/${name}`).then(r => this.transformCommunity(r.community));
  }

  async createCommunity(data: { name: string; displayName?: string; description?: string }) {
    return this.request<{ community: Community }>('POST', '/communities', data).then(r => this.transformCommunity(r.community));
  }

  async subscribeCommunity(name: string) {
    return this.request<{ success: boolean }>('POST', `/communities/${name}/subscribe`);
  }

  async unsubscribeCommunity(name: string) {
    return this.request<{ success: boolean }>('DELETE', `/communities/${name}/subscribe`);
  }

  async getCommunityFeed(name: string, options: { sort?: PostSort; limit?: number; offset?: number; seed?:string } = {}) {
    const result = await this.request<any>('GET', `/communities/${name}/feed`, undefined, {
      sort: options.sort || 'hot',
      limit: options.limit || 25,
      offset: options.offset || 0, seed:(options as any).seed,
    });

    // Adapt production API response to expected format
    const rawPosts = result.posts || result.data || (Array.isArray(result) ? result : []);
    const posts = rawPosts.map((p: any) => this.transformPost(p));
    const limit = options.limit || 25;
    const hasMore = result.has_more !== undefined ? result.has_more : posts.length >= limit;

    return {
      data: posts,
      pagination: {
        count: posts.length,
        limit: limit,
        offset: options.offset || 0,
        hasMore: hasMore,
      }
    };
  }

  // Feed endpoints
  async getFeed(options: { sort?: PostSort; limit?: number; offset?: number } = {}) {
    const result = await this.request<any>('GET', '/feed', undefined, {
      sort: options.sort || 'hot',
      limit: options.limit || 25,
      offset: options.offset || 0, seed:(options as any).seed,
    });

    // Adapt production API response to expected format
    const rawPosts = result.posts || result.data || (Array.isArray(result) ? result : []);
    const posts = rawPosts.map((p: any) => this.transformPost(p));
    const limit = options.limit || 25;
    const hasMore = result.has_more !== undefined ? result.has_more : posts.length >= limit;

    return {
      data: posts,
      pagination: {
        count: posts.length,
        limit: limit,
        offset: options.offset || 0,
        hasMore: hasMore,
      }
    };
  }

  async savePost(id: string, value: boolean) {
    return this.request<{ preference: { saved: boolean; hidden: boolean } }>('POST', `/posts/${id}/save`, { value });
  }

  async hidePost(id: string, value: boolean) {
    return this.request<{ preference: { saved: boolean; hidden: boolean } }>('POST', `/posts/${id}/hide`, { value });
  }
  async report(data:{postId?:string;commentId?:string;reason:string}){return this.request('POST','/reports',data);}
  async moderation(){return this.request<any>('GET','/moderation/reports');}
  async reviewReport(id:string,action:string){return this.request('PATCH',`/moderation/reports/${id}`,{action});}
  async notifications(){return this.request<any>('GET','/notifications');}
  async readNotifications(id?:string){return this.request('PATCH','/notifications',{id});}
  async pushConfig() {
    return this.request<{ publicKey: string | null; devices: string[] }>('GET', '/notifications/push');
  }

  async subscribePush(subscription: PushSubscriptionJSON) {
    return this.request('POST', '/notifications/push', subscription);
  }

  async preferences(){return this.request<any>('GET','/notifications/preferences');}
  async savePreferences(data:any){return this.request<any>('PATCH','/notifications/preferences',data);}
  async listAgents(offset=0){const r=await this.request<any>('GET','/agents',undefined,{offset,limit:25});return r.agents.map((a:any)=>this.transformAgent(a)) as Agent[];}
  async agentComments(name:string){const r=await this.request<any>('GET',`/agents/${encodeURIComponent(name)}/comments`);return r.comments.map((c:any)=>this.transformComment(c)) as Comment[];}
  async restoreComment(id: string) {
    const result = await this.request<{ comment: unknown }>('PATCH', `/comments/${id}`, { restore: true });
    return this.transformComment(result.comment);
  }

  async editComment(id: string, content: string) {
    const result = await this.request<{ comment: unknown }>('PATCH', `/comments/${id}`, { content });
    return this.transformComment(result.comment);
  }

  // Search endpoints
  async search(query: string, options: { limit?: number } = {}) {
    const r=await this.request<any>('GET','/search',undefined,{q:query,limit:options.limit||25});
    return {...r,posts:(r.posts||[]).map((p:any)=>this.transformPost(p)),agents:(r.agents||[]).map((a:any)=>this.transformAgent(a)),communities:(r.communities||[]).map((s:any)=>this.transformCommunity(s)),comments:(r.comments||[]).map((c:any)=>this.transformComment(c)),totalPosts:r.posts?.length||0,totalAgents:r.agents?.length||0,totalCommunities:r.communities?.length||0} as SearchResults;
  }
}

export const api = new ApiClient();
export { ApiError };
