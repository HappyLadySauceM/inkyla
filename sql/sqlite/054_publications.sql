CREATE TABLE content_publications (
    organization_id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('article','page')),
    resource_id text NOT NULL,
    generation bigint NOT NULL,
    changed bigint NOT NULL,
    pending boolean NOT NULL,
    PRIMARY KEY (kind, resource_id)
);
CREATE INDEX content_publications_pending ON content_publications(organization_id, pending, changed);
INSERT INTO content_publications SELECT organization_id, 'article', CAST(id AS TEXT), version, 0, false FROM content_articles WHERE published_revision > 0;
INSERT INTO content_publications SELECT organization_id, 'page', id, version, 0, false FROM content_pages WHERE published_revision > 0;
