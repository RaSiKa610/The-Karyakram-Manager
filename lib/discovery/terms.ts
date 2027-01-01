import { Prisma } from '@prisma/client';

// Spelling variants first, then culturally related terms. The original stays strongest.
const groups = [
  ['sangeet', 'sangit', 'संगीत', 'music', 'concerts', 'concert', 'मैफल', 'maifil'],
  ['natak', 'नाटक', 'theatre', 'theater', 'drama', 'रंगभूमी'],
  ['utsav', 'उत्सव', 'mahotsav', 'महोत्सव', 'festival', 'fest', 'festivals'],
  ['ganesh', 'गणेश', 'ganesha', 'ganpati', 'गणपती'],
  ['classical', 'shastriya', 'शास्त्रीय'],
  ['dance', 'nritya', 'नृत्य'],
  ['kathak', 'कथक'],
  ['play', 'drama', 'नाटक'],
  ['poetry', 'kavita', 'कविता'],
  ['workshop', 'workshops', 'कार्यशाळा', 'कार्यशाला'],
  ['exhibition', 'exhibitions', 'प्रदर्शन', 'प्रदर्शनी'],
  ['sports', 'खेळ', 'खेल', 'krida', 'क्रीडा'],
  ['conferences', 'conference', 'परिषद', 'सम्मेलन'],
  ['college', 'महाविद्यालय'],
  ['art', 'कला', 'kala'],
  ['community', 'समुदाय'],
  ['pune', 'पुणे', 'poona'],
  ['mumbai', 'मुंबई', 'बंबई', 'bombay'],
  ['delhi', 'दिल्ली', 'dilli'],
  ['bengaluru', 'bangalore', 'बेंगलुरु', 'बंगळुरू'],
  ['jaipur', 'जयपुर', 'जयपूर'],
  ['kolkata', 'कोलकाता'],
  ['hyderabad', 'हैदराबाद'],
  ['chennai', 'चेन्नई'],
  ['nashik', 'नाशिक', 'nasik'],
  ['nagpur', 'नागपुर', 'नागपूर'],
];
export function terms(query: string) {
  const words =
    query
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const useful = words.filter(
    (w) => !['in', 'at', 'the', 'for', 'events', 'event', 'में', 'मधील', 'कार्यक्रम'].includes(w),
  );
  return [...new Set(useful.length ? useful : words)].map((word) => ({
    word,
    alternatives: groups.find((g) => g.includes(word))?.filter((v) => v !== word) ?? [],
  }));
}
const doc = Prisma.sql`discovery_text(e.event_name,e.event_description,e.event_category,e.venue_name,e.venue_address,e.city)`;
export function searchSql(query: string) {
  const tokens = terms(query);
  if (!tokens.length)
    return { predicate: Prisma.sql`TRUE`, quality: Prisma.sql`0`, intent: Prisma.sql`FALSE` };
  const where: Prisma.Sql[] = [],
    scores: Prisma.Sql[] = [],
    cities: Prisma.Sql[] = [];
  for (const { word, alternatives } of tokens) {
    const key = Prisma.sql`discovery_fold(${word})`;
    const text = Prisma.sql`(${doc}||' '||discovery_fold(CASE WHEN o.status='ACTIVE' THEN o.name ELSE '' END))`;
    const synonym = alternatives.length
      ? Prisma.sql`EXISTS(SELECT 1 FROM unnest(${alternatives}::text[]) s WHERE strpos(${text},discovery_fold(s))>0)`
      : Prisma.sql`FALSE`;
    const exact = Prisma.sql`to_tsvector('simple',${doc}) @@ plainto_tsquery('simple',${key})`;
    const fuzzy =
      word.length >= 4
        ? Prisma.sql`(${doc} %> ${key} OR word_similarity(${key},${text})>=0.45)`
        : Prisma.sql`FALSE`;
    where.push(Prisma.sql`(${exact} OR strpos(${text},${key})>0 OR ${synonym} OR ${fuzzy})`);
    scores.push(Prisma.sql`CASE WHEN strpos(lower(e.event_name),${word})>0 THEN 1.0
    WHEN strpos(discovery_fold(e.event_name),${key})>0 THEN 0.94
    WHEN ${exact} OR strpos(${text},${key})>0 THEN 0.85
    WHEN ${synonym} THEN 0.64 ELSE 0.5*word_similarity(${key},${text}) END`);
    cities.push(
      Prisma.sql`discovery_fold(coalesce(nullif(e.city,''),split_part(e.venue_address,',',1)))=ANY(${[word, ...alternatives]}::text[]) OR discovery_fold(e.city)=${key}`,
    );
  }
  return {
    predicate: Prisma.join(where, ' AND '),
    quality: Prisma.sql`(${Prisma.join(scores, ' + ')})::float8 / ${tokens.length}`,
    intent: Prisma.sql`(${Prisma.join(cities, ' OR ')})`,
  };
}
