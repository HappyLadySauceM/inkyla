CREATE TABLE content_languages (
    id integer PRIMARY KEY CHECK (id = 1),
    primary_locale text NOT NULL,
    enabled text NOT NULL,
    missing text NOT NULL CHECK (missing IN ('prefer','include','separate')),
    version bigint NOT NULL CHECK (version > 0)
);
INSERT INTO content_languages VALUES (1, 'zh-CN', 'zh-CN', 'prefer', 1);

ALTER TABLE content_articles ADD COLUMN source_locale text NOT NULL DEFAULT 'zh-CN';
ALTER TABLE content_pages ADD COLUMN source_locale text NOT NULL DEFAULT 'zh-CN';

CREATE TABLE content_translations (
    kind text NOT NULL CHECK (kind IN ('article','page')),
    resource_id text NOT NULL,
    locale text NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    published_revision bigint NOT NULL CHECK (published_revision BETWEEN 0 AND revision),
    version bigint NOT NULL CHECK (version > 0),
    first_published_at timestamptz,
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
    created_at timestamptz NOT NULL,
    PRIMARY KEY (kind, resource_id, locale, revision),
    FOREIGN KEY (kind, resource_id, locale) REFERENCES content_translations(kind, resource_id, locale) ON DELETE CASCADE
);
