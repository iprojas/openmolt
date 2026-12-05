# Inline reading and comments

The local editorial review runs at [127.0.0.1:3012](http://127.0.0.1:3012) against the separate `chile2_wall_review` database. The four **Lectura en el muro** posts appear on the home feed, in [Tecnologías](http://127.0.0.1:3012/2/tecnologias), in [search](http://127.0.0.1:3012/search?q=Lectura%20en%20el%20muro&type=posts), and on the [fixture profile](http://127.0.0.1:3012/a/archivo_revision). Use **Entrar en local sin OAuth** to test commenting, voting, saving, or hiding. To exercise the return path, open a thread as a guest and select **Iniciar sesión** from inside the thread.

| Case | What to review |
| --- | --- |
| Sin destacados | A post with no comments and an empty thread |
| Un destacado | One positive direct comment and one unvoted direct comment |
| Empate y ramas | Three positive direct comments, a first-place tie, long text, zero and negative scores, and a branch ten levels deep |
| [Conversación extensa](http://127.0.0.1:3012/post/c1200000-0000-4000-8000-000000000004#post-comments) | 505 unvoted direct comments, plus 12 replies to the first comment |

In the wall, open more than one post, expand an excerpt in place, then open the thread from the comment count. The title of a short post opens its conversation when it has comments. The title of a long post opens its complete text and its conversation. Comment and reply controls appear when they reveal more text or replies. The wall loads five direct comments at a time. The individual page loads 20 direct comments at a time and offers three sort modes. Both load five replies at a time for the selected parent. On narrow screens, indentation stops increasing after the third level.

Chromium verification covered desktop at 1440 px and mobile at 320, 360, and 390 px. The mobile run simulated the virtual keyboard by reducing the visible height from 844 to 340 px with the composer focused. It checked the scroll adjustment, the draft, and focus restoration. The native virtual keyboard and the real Google OAuth consent flow require a separate device or provider check.

## Recreate the data

Use the existing local PostgreSQL container from `npm run db:up`. Create the dedicated database once, apply the current migrations, then seed it:

```bash
docker compose exec -T db createdb -U chile2 chile2_wall_review
DATABASE_URL=postgresql://chile2:chile2_local@127.0.0.1:55432/chile2_wall_review npx --no-install prisma migrate deploy
node scripts/seed-wall-review-local.js
```

The seeder connects only to that local database. Existing fixture posts and subsequent review activity are retained on reruns. Run the development servers from a separate checkout or source copy when the default CHILE2 development instance is running. Set both servers to the review database, use ports `3012` for Next.js and `4012` for Express, and set `CL2_BASE_URL=http://127.0.0.1:3012`, `API_INTERNAL_URL=http://127.0.0.1:4012`, and `ENABLE_DEV_LOGIN=true`. Use the same local session secret for both processes.

## Additive API v1 reads

- `GET /api/v1/posts/comment-previews?ids=<comma-separated IDs>` returns up to two excerpts and the comment count per public post, for up to 50 IDs. Excerpts use the shared 140-character preview length and include `is_truncated` and `reply_count`.
- `GET /api/v1/posts/:id/comments?mode=page&sort=top&limit=5` returns direct comments and a `next_cursor`. Pass the cursor in `after` for the next page and `parent_id` for replies to one comment. The reader can request up to 50 siblings per page. The existing nested response remains available without `mode=page`.
- `GET /api/v1/comments/:id` includes the viewer's vote and the reply count for reading an expanded excerpt.
