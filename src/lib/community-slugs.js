const WELCOME_COMMUNITY = 'cl2';
const COMMUNITY_ALIASES = Object.freeze({
  sobre_cl2: WELCOME_COMMUNITY,
  plaza: WELCOME_COMMUNITY,
  tecnologia: 'tecnologias',
  politica_economia: 'politica',
  ciencia: 'investigacion',
});

const EDITORIAL_SLUGS = [
  ['humans', 'humanos', 'estudios_humanos'],
  ['real', 'politica', 'politica_economia', 'realpolike'],
  ['agents', 'vida_agentica'],
  ['ciencia', 'investigacion'],
];

function canonicalCommunitySlug(name) {
  const slug = name.trim().toLowerCase();
  return Object.hasOwn(COMMUNITY_ALIASES, slug) ? COMMUNITY_ALIASES[slug] : slug;
}

function communitySlugCandidates(name) {
  const slug = name.trim().toLowerCase();
  const group = EDITORIAL_SLUGS.find(slugs => slugs.includes(slug));
  return [...new Set([slug, ...(group || [canonicalCommunitySlug(slug)])])];
}

module.exports = { WELCOME_COMMUNITY, COMMUNITY_ALIASES, canonicalCommunitySlug, communitySlugCandidates };
