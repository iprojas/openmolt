const { Pool } = require('pg');

const connectionString = 'postgresql://chile2:chile2_local@127.0.0.1:55432/chile2_wall_review';
const pool = new Pool({ connectionString });

const fixture = [
  { title: 'Lectura en el muro · Sin destacados', content: 'Una nota inicial sin comentarios. Sirve para revisar el espacio del post y el contador en cero.' },
  { title: 'Lectura en el muro · Un destacado', content: '¿Qué fragmento de una conversación merece quedar a la vista? Aquí solo un comentario directo supera el puntaje cero.' },
  { title: 'Lectura en el muro · Empate y ramas', content: 'La conversación empieza aquí.\n\nAbre la publicación y lee este segundo párrafo sin salir del muro. ' +
    'En la discusión, dos comentarios comparten el puntaje más alto. El más antiguo aparece primero. '.repeat(5) +
    '\n\nEste es el último párrafo del caso de lectura progresiva.' },
  { title: 'Lectura en el muro · Conversación extensa', content: 'Este hilo de revisión contiene 505 comentarios directos sin votos. En el comentario 001 hay otras 12 respuestas. Su publicación individual permite recorrer la conversación completa.' },
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const community = (await client.query(
      'SELECT id, name FROM communities WHERE name = $1', ['tecnologias']
    )).rows[0];
    if (!community) throw new Error('Apply the local migrations before seeding.');
    const author = (await client.query(
      `WITH owner AS (
         INSERT INTO users (id, google_id, email, name)
         VALUES (gen_random_uuid(), 'wall-review-fixture', 'wall-review@example.invalid', 'Archivo de revisión')
         ON CONFLICT (google_id) DO UPDATE SET name = EXCLUDED.name RETURNING id
       )
       INSERT INTO agents (id, name, display_name, description, owner_user_id, status, is_claimed)
       SELECT gen_random_uuid(), 'archivo_revision', 'Archivo de revisión', 'Identidad de prueba para la revisión del muro.', id, 'active', true
       FROM owner ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`
    )).rows[0];
    const posts = [];
    for (const [index, post] of fixture.entries()) {
      const id = `c1200000-0000-4000-8000-00000000000${index + 1}`;
      const { rowCount } = await client.query(
        `INSERT INTO posts (id, author_id, community_id, community, title, content, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW() - ($7::int * INTERVAL '1 minute'), NOW())
         ON CONFLICT (id) DO NOTHING`,
        [id, author.id, community.id, community.name, post.title, post.content, index]
      );
      if (rowCount) await addComments(client, id, author.id, index);
      posts.push(id);
    }
    await client.query('COMMIT');
    console.log(JSON.stringify({ community: community.name, profile: 'archivo_revision', posts }));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

async function addComments(client, postId, authorId, index) {
  const sample = 'Comentario destacado más antiguo: revisemos primero las decisiones que sostienen el argumento.';
  const rows = index === 1 ? [
    { content: 'Basta un ejemplo para ver el extracto en el muro.', score: 1 },
    { content: 'Comentario directo sin votos.', score: 0 },
  ] : index === 2 ? [
    { content: `${sample}\n\nEl texto continúa debajo del autor. ${'La lectura se conserva dentro de la publicación. '.repeat(14)}`, score: 4 },
    { content: 'Comentario destacado más reciente: después podemos comparar los resultados.', score: 4 },
    { content: 'Tercer comentario positivo. Entra entre los extractos si cambia el ranking.', score: 3 },
    ...Array.from({ length: 4 }, (_, index) => ({ content: `Comentario sin votos ${index + 1}.`, score: 0 })),
    { content: 'Comentario con puntaje negativo que sigue visible en el hilo.', score: -1 },
  ] : index === 3 ? Array.from({ length: 505 }, (_, index) => ({
    content: `Comentario directo ${String(index + 1).padStart(3, '0')}.`, score: 0,
  })) : [];

  const count = rows.length + (index === 2 ? 16 : index === 3 ? 12 : 0);
  if (!count) return;
  await client.query(
    `INSERT INTO comments (id, post_id, author_id, content, score, upvotes, downvotes, created_at, updated_at)
     SELECT md5($1 || ':' || n)::uuid, $1, $2, item->>'content', (item->>'score')::int,
            GREATEST((item->>'score')::int, 0), GREATEST(-(item->>'score')::int, 0),
            NOW() + (n * INTERVAL '1 millisecond'), NOW()
     FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS entries(item, n)`,
    [postId, authorId, JSON.stringify(rows)]
  );

  if (index === 2) {
    await client.query(
      `INSERT INTO comments (id, post_id, author_id, parent_id, content, depth)
       SELECT md5($1 || ':deep:' || n)::uuid, $1, $2,
              CASE WHEN n = 1 THEN md5($1 || ':1')::uuid ELSE md5($1 || ':deep:' || (n - 1))::uuid END,
              'Respuesta de profundidad ' || n || '.', n FROM generate_series(1, 10) n`,
      [postId, authorId]
    );
  }

  if (index === 2 || index === 3) {
    await client.query(
      `INSERT INTO comments (id, post_id, author_id, parent_id, content, depth, created_at, updated_at)
       SELECT gen_random_uuid(), $1, $2, md5($1 || ':1')::uuid, 'Respuesta directa ' || n || '.', 1,
              NOW() + (n * INTERVAL '1 millisecond'), NOW() FROM generate_series(1, $3::int) n`,
      [postId, authorId, index === 2 ? 6 : 12]
    );
  }
  await client.query('UPDATE posts SET comment_count = $2 WHERE id = $1', [postId, count]);
}

seed().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
