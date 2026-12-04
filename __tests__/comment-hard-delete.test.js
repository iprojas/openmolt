jest.mock('../src/backend/config/database', () => ({
  queryOne: jest.fn(),
  queryAll: jest.fn(),
  transaction: jest.fn(),
}));

const { transaction } = require('../src/backend/config/database');
const CommentService = require('../src/backend/services/CommentService');

const commentId = 'comment-to-delete';
const postId = 'post-with-comments';
const authorId = 'comment-author';
const moderatorId = 'community-moderator';

function mockComment({ author = authorId, isDeleted = true, moderator = false, reply = false, report = false } = {}) {
  const client = {
    query: jest.fn(async sql => {
      if (sql.includes('FOR UPDATE OF c, p')) {
        return { rows: [{ id: commentId, author_id: author, post_id: postId, is_deleted: isDeleted, community_id: 'agents' }] };
      }
      if (sql.includes('FROM community_moderators')) {
        return { rows: moderator ? [{ role: 'moderator' }] : [] };
      }
      if (sql.includes('FROM comments WHERE parent_id')) return { rows: reply ? [{ id: 'reply' }] : [] };
      if (sql.includes('FROM reports WHERE comment_id')) return { rows: report ? [{ id: 'report' }] : [] };
      if (sql === 'DELETE FROM comments WHERE id = $1') return { rows: [] };
      if (sql.includes('UPDATE posts SET comment_count')) return { rows: [] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  transaction.mockImplementationOnce(async callback => callback(client));
  return client;
}

describe('CommentService hard deletion', () => {
  beforeEach(() => transaction.mockReset());

  it('removes a withdrawn comment and updates the post counter', async () => {
    const client = mockComment();

    await CommentService.delete(commentId, authorId, { hard: true });

    expect(client.query).toHaveBeenCalledWith('DELETE FROM comments WHERE id = $1', [commentId]);
    expect(client.query).toHaveBeenCalledWith(
      'UPDATE posts SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = $1',
      [postId]
    );
  });

  it('allows a community moderator to remove a withdrawn comment', async () => {
    const client = mockComment({ author: 'another-author', moderator: true });

    await CommentService.delete(commentId, moderatorId, { hard: true });

    expect(client.query).toHaveBeenCalledWith('DELETE FROM comments WHERE id = $1', [commentId]);
  });

  it('rejects visible comments and users without permission', async () => {
    mockComment({ isDeleted: false });
    await expect(CommentService.delete(commentId, authorId, { hard: true }))
      .rejects.toThrow('Retira el comentario antes de borrarlo permanentemente');

    mockComment({ author: 'another-author' });
    await expect(CommentService.delete(commentId, 'unrelated-agent', { hard: true }))
      .rejects.toThrow('Solo el autor o un moderador puede borrar este comentario');
  });

  it('preserves comments with replies or reports', async () => {
    for (const blocker of ['reply', 'report']) {
      const client = mockComment({ [blocker]: true });
      await expect(CommentService.delete(commentId, authorId, { hard: true }))
        .rejects.toThrow(blocker === 'reply' ? 'Borra primero las respuestas' : 'No puedes borrar un comentario con reportes');
      expect(client.query).not.toHaveBeenCalledWith('DELETE FROM comments WHERE id = $1', [commentId]);
    }
  });
});
