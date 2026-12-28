ALTER TABLE content_translations DROP CONSTRAINT content_translations_kind_check;
ALTER TABLE content_translations ADD CHECK (kind IN ('article','page','site','navigation','categories','tags'));
ALTER TABLE content_publications DROP CONSTRAINT content_publications_kind_check;
ALTER TABLE content_publications ADD CHECK (kind IN ('article','page','site','navigation','categories','tags'));

CREATE TABLE content_labels (
    organization_id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('site','navigation','categories','tags')),
    resource_id text NOT NULL,
    title text NOT NULL,
    source_locale text NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    active boolean NOT NULL,
    PRIMARY KEY (kind, resource_id)
);
CREATE TABLE content_term_uses (
    organization_id text NOT NULL,
    article_id text NOT NULL,
    kind text NOT NULL,
    slug text NOT NULL,
    PRIMARY KEY (article_id, kind, slug)
);
CREATE INDEX content_term_lookup ON content_term_uses(kind, slug, organization_id);
INSERT INTO content_term_uses
SELECT CAST(a.organization_id AS text), CAST(a.id AS text), 'categories', r.category
FROM content_articles a JOIN content_revisions r ON a.id=r.article_id AND a.published_revision=r.revision
WHERE r.category<>'';
INSERT INTO content_term_uses
SELECT DISTINCT CAST(a.organization_id AS text), CAST(a.id AS text), 'tags', j.value
FROM content_articles a JOIN content_revisions r ON a.id=r.article_id AND a.published_revision=r.revision
CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(NULLIF(r.tags::jsonb, 'null'::jsonb),'[]'::jsonb)) j(value)
WHERE j.value<>'';
INSERT INTO content_labels
SELECT MIN(u.organization_id), t.kind, t.slug, t.name, l.primary_locale, 1, true
FROM content_terms t JOIN content_term_uses u ON u.kind=t.kind AND u.slug=t.slug
CROSS JOIN content_languages l
GROUP BY t.kind,t.slug,t.name,l.primary_locale;
INSERT INTO content_publications
SELECT organization_id,kind,resource_id,revision,0,false FROM content_labels;
