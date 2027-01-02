# The industry map

Goal: one queryable graph of who and what makes up the entertainment industry —
people, companies, titles and IP, places, and the relationships between them,
all from real sources.

## The graph we are building

| Kind | `entities.entity_type` | Examples | Where it comes from today |
|---|---|---|---|
| People | `person`, `artist` | writers, directors, actors, musicians, executives, agents, managers, attorneys | WGA (writers + reps), TMDB, Spotify, Wikidata, RSS extraction |
| Companies | `company` (`company_type`) | studios, production companies, networks, streamers, labels, agencies, management companies, law firms | TMDB (production), Spotify (labels), WGA (agencies, managers, law firms) |
| Titles and IP | `title` (`title_type`) | films, series, albums, tours, books, franchises, formats, scripts | TMDB (film/TV), Spotify (albums), WGA (credited titles) |
| Places | `venue` (planned: `place`) | venues, cities, production hubs | Spotify/Wikidata (thin) |
| Work in progress | `submissions`, `deals` | submissions, deals | extraction pipeline |

Edges: `credits` (person → title, role), `title_companies` (title → company,
`production` / `label`), `representation` (client → rep, agency, phone),
`article_entities` (article → entity), plus planned ownership and
affiliation edges.

## What a complete map needs

1. **Breadth of sources, ingested whole.**
   - WGA directory: every member, every credit, every representation entry
     (the crawl works; it needs to run over all prefixes).
   - TMDB: full film/TV detail with credits, companies, budget/revenue.
   - Wikidata as the backbone for companies (studios, networks, agencies,
     law firms), people identifiers, places and franchises — the current
     adapter only samples a few occupations.
   - Music: Spotify releases and labels; add tours and venues.
   - Trade press (Variety, Deadline, THR, The Wrap) for deals, attachments
     and articles.
2. **Identity resolution.** The same person or company arrives from several
   sources under different ids. Merge on external ids (TMDB, IMDb, Wikidata
   QID, Spotify) and name/alias matching into one canonical entity with
   aliases, keeping the per-source facts.
3. **Richer entity kinds.** Places (venues, cities, countries) and IP
   (franchises, books, formats, rights) as first-class kinds with their own
   metadata and edges (who owns what, who made what, where it is staged or
   shot).
4. **Relationship depth.** Ownership and parent companies, agency
   affiliations beyond WGA-listed writers, collaborators, deal history.
5. **A query surface fit for executives.** Search and the MCP tools over the
   merged graph: "who represents X", "everything studio Y has in
   development", "which writers on franchise Z are unrepresented".

## Order of work

| Step | Outcome |
|---|---|
| 1 | WGA: full-directory ingest with credits and representation (done per profile; needs a full run) |
| 2 | Wikidata backbone: companies, people, places, franchises in bulk |
| 3 | Identity resolution across sources |
| 4 | TMDB full credits + companies; music venues and tours |
| 5 | Executive queries over the merged graph (MCP + assistant) |
