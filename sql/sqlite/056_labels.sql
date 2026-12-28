ALTER TABLE content_translation_revisions RENAME TO old_revisions;
ALTER TABLE content_translations RENAME TO old_translations;
ALTER TABLE content_publications RENAME TO old_publications;
DROP INDEX content_publications_pending;
CREATE TABLE content_translations (
    kind text NOT NULL CHECK (kind IN ('article','page','site','navigation','categories','tags')),
    resource_id text NOT NULL,
    locale text NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    published_revision bigint NOT NULL CHECK (published_revision BETWEEN 0 AND revision),
    version bigint NOT NULL CHECK (version > 0),
    first_published_at timestamp,
    PRIMARY KEY (kind, resource_id, locale),
    CHECK (published_revision = 0 OR first_published_at IS NOT NULL)
);

CREATE TABLE content_translation_revisions (
    kind text NOT NULL,
    resource_id text NOT NULL,
    locale text NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    source_revision bigint NOT NULL CHECK (source_revision > 0),
    source_format text NOT NULL,
    title text NOT NULL,
    summary text NOT NULL,
    body text NOT NULL,
    seo_title text NOT NULL,
    seo_description text NOT NULL,
    editor_id text NOT NULL,
    manual boolean NOT NULL,
    created_at timestamp NOT NULL,
    PRIMARY KEY (kind, resource_id, locale, revision),
    FOREIGN KEY (kind, resource_id, locale) REFERENCES content_translations(kind, resource_id, locale) ON DELETE CASCADE
);
CREATE TABLE content_publications (
    organization_id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('article','page','site','navigation','categories','tags')),
    resource_id text NOT NULL,
    generation bigint NOT NULL,
    changed bigint NOT NULL,
    pending boolean NOT NULL,
    PRIMARY KEY (kind, resource_id)
);
CREATE INDEX content_publications_pending ON content_publications(organization_id, pending, changed);
INSERT INTO content_translations SELECT * FROM old_translations;
INSERT INTO content_translation_revisions SELECT * FROM old_revisions;
INSERT INTO content_publications SELECT * FROM old_publications;
DROP TABLE old_revisions;
DROP TABLE old_translations;
DROP TABLE old_publications;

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
JOIN json_each(r.tags) j ON j.type='text'
WHERE j.value<>'';
INSERT INTO content_labels
SELECT MIN(u.organization_id), t.kind, t.slug, t.name, l.primary_locale, 1, true
FROM content_terms t JOIN content_term_uses u ON u.kind=t.kind AND u.slug=t.slug
CROSS JOIN content_languages l
GROUP BY t.kind,t.slug,t.name,l.primary_locale;
INSERT INTO content_publications
SELECT organization_id,kind,resource_id,revision,0,false FROM content_labels;
