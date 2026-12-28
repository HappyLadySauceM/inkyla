package infrastructure

import (
	"strings"
	"unicode"

	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

// Build bound data only. SQLite LOWER and a PostgreSQL C locale fold ASCII only.
// 只生成绑定参数。SQLite 和 C 区域的 PostgreSQL 不能用 LOWER 匹配全部语言。
func searchPatterns(text string) (glob, from, to, like string) {
	var pattern, source, target, canonical strings.Builder
	pattern.WriteByte('*')
	mapped := map[rune]bool{}
	for _, r := range text {
		base := r
		for v := unicode.SimpleFold(r); v != r; v = unicode.SimpleFold(v) {
			base = min(base, v)
		}
		canonical.WriteRune(base)
		if strings.ContainsRune("*?[", r) {
			pattern.WriteRune('[')
			pattern.WriteRune(r)
			pattern.WriteRune(']')
			continue
		}
		if unicode.SimpleFold(r) == r {
			pattern.WriteRune(r)
			continue
		}
		pattern.WriteRune('[')
		for v := r; ; {
			pattern.WriteRune(v)
			if v != base && !mapped[v] {
				mapped[v] = true
				source.WriteRune(v)
				target.WriteRune(base)
			}
			v = unicode.SimpleFold(v)
			if v == r {
				break
			}
		}
		pattern.WriteRune(']')
	}
	pattern.WriteByte('*')
	return pattern.String(), source.String(), target.String(), "%" + escapeLike(canonical.String()) + "%"
}

func (s *Store) matchArticles(q *database.Query, text string, admin, localized bool) {
	glob, from, to, like := searchPatterns(text)
	const refs = ` AND ((t.kind='categories' AND t.slug=r.category) OR (t.kind='tags' AND r.tags LIKE ('%"' || t.slug || '"%'))))`
	if s.db.Name() == "sqlite" {
		const terms = ` OR r.category GLOB ? OR r.tags GLOB ? OR EXISTS (SELECT 1 FROM content_terms t WHERE t.name GLOB ?` + refs
		switch {
		case admin:
			q.Where("title GLOB ? OR body GLOB ?", glob, glob)
		case localized:
			q.Where("COALESCE(x.title,r.title) GLOB ? OR COALESCE(x.body,r.body) GLOB ? OR COALESCE(x.summary,r.summary) GLOB ?"+terms, glob, glob, glob, glob, glob, glob)
		default:
			q.Where("r.title GLOB ? OR r.body GLOB ? OR r.summary GLOB ?"+terms, glob, glob, glob, glob, glob, glob)
		}
		return
	}
	// Only fold characters present in the query. The user's input is never a regular expression.
	// 只折叠检索词涉及的字符，不把用户输入当作正则表达式。
	const terms = ` OR TRANSLATE(r.category,?,?) LIKE ? ESCAPE '!' OR TRANSLATE(r.tags,?,?) LIKE ? ESCAPE '!'
 OR EXISTS (SELECT 1 FROM content_terms t WHERE TRANSLATE(t.name,?,?) LIKE ? ESCAPE '!'` + refs
	if admin {
		q.Where("TRANSLATE(title,?,?) LIKE ? ESCAPE '!' OR TRANSLATE(body,?,?) LIKE ? ESCAPE '!'", from, to, like, from, to, like)
		return
	}
	args := []any{from, to, like, from, to, like, from, to, like, from, to, like, from, to, like, from, to, like}
	if localized {
		q.Where(`TRANSLATE(COALESCE(x.title,r.title),?,?) LIKE ? ESCAPE '!' OR TRANSLATE(COALESCE(x.body,r.body),?,?) LIKE ? ESCAPE '!' OR TRANSLATE(COALESCE(x.summary,r.summary),?,?) LIKE ? ESCAPE '!'`+terms, args...)
	} else {
		q.Where(`TRANSLATE(r.title,?,?) LIKE ? ESCAPE '!' OR TRANSLATE(r.body,?,?) LIKE ? ESCAPE '!' OR TRANSLATE(r.summary,?,?) LIKE ? ESCAPE '!'`+terms, args...)
	}
}
