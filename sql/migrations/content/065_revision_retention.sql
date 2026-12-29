ALTER TABLE content_revisions ADD COLUMN retired_at timestamptz;
-- Existing snapshots were superseded no later than the last article update.
-- 旧修订最迟在文章最后更新时已被替换。
UPDATE content_revisions SET retired_at = (
 SELECT a.updated_at FROM content_articles a WHERE a.id = content_revisions.article_id
 AND content_revisions.revision NOT IN (a.revision, a.published_revision)
);
CREATE INDEX content_retired_revisions ON content_revisions(retired_at) WHERE retired_at IS NOT NULL;

-- Published references have separate slots. Keep revision slots only for the latest draft.
-- 发布引用单独登记，修订引用只保留最新草稿。
DELETE FROM media_references WHERE kind = 'article' AND slot LIKE 'revision:%'
 AND EXISTS (SELECT 1 FROM content_articles a
 WHERE CAST(a.id AS TEXT) = media_references.consumer_id
 AND CAST(a.organization_id AS TEXT) = media_references.organization_id
 AND media_references.slot NOT IN ('revision:' || CAST(a.revision AS TEXT),
 'revision:' || CAST(a.revision AS TEXT) || ':cover'));
