package database

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"sync"
	"unicode"
)

type fieldInfo struct {
	index          []int
	json, readonly bool
}

var types sync.Map

func columnsOf(t reflect.Type) map[string]fieldInfo {
	if v, ok := types.Load(t); ok {
		return v.(map[string]fieldInfo)
	}
	fields := make(map[string]fieldInfo)
	for _, f := range reflect.VisibleFields(t) {
		if !f.IsExported() || f.Anonymous {
			continue
		}
		name, flags, _ := strings.Cut(f.Tag.Get("db"), ",")
		if name == "-" {
			continue
		}
		if name == "" {
			var b strings.Builder
			for i, ch := range f.Name {
				if i > 0 && unicode.IsUpper(ch) && (!unicode.IsUpper(rune(f.Name[i-1])) || (i+1 < len(f.Name) && unicode.IsLower(rune(f.Name[i+1])))) {
					b.WriteByte('_')
				}
				b.WriteRune(unicode.ToLower(ch))
			}
			name = b.String()
		}
		fields[name] = fieldInfo{index: f.Index, json: flags == "json", readonly: flags == "read"}
	}
	types.Store(t, fields)
	return fields
}

func Fields(row any) (map[string]any, error) {
	if m, ok := row.(map[string]any); ok {
		return m, nil
	}
	rv := reflect.Indirect(reflect.ValueOf(row))
	if !rv.IsValid() || rv.Kind() != reflect.Struct {
		return nil, fmt.Errorf("expected typed record, got %T", row)
	}
	result := map[string]any{}
	for name, f := range columnsOf(rv.Type()) {
		if f.readonly {
			continue
		}
		v := rv.FieldByIndex(f.index).Interface()
		if f.json {
			raw, err := json.Marshal(v)
			if err != nil {
				return nil, err
			}
			if string(raw) == "null" {
				v = nil
			} else {
				v = string(raw)
			}
		}
		result[name] = v
	}
	return result, nil
}

type jsonField struct{ out any }

func (f jsonField) Scan(v any) error {
	switch data := v.(type) {
	case nil:
		reflect.ValueOf(f.out).Elem().SetZero()
		return nil
	case string:
		if data == "" {
			return nil
		}
		return json.Unmarshal([]byte(data), f.out)
	case []byte:
		return json.Unmarshal(data, f.out)
	default:
		return fmt.Errorf("unexpected JSON column type %T", data)
	}
}

// decode reads NULL into the zero value of a non-nullable field. Pointer fields preserve NULL.
// decode 对不可空字段用零值表示 NULL，指针字段保留 NULL 与零值的区别。
func decode(rows *sql.Rows, columns []string, item reflect.Value) error {
	if item.Kind() != reflect.Struct {
		return rows.Scan(item.Addr().Interface())
	}
	schema := columnsOf(item.Type())
	args := make([]any, len(columns))
	var nullable []struct{ field, temp reflect.Value }
	for i, name := range columns {
		f, ok := schema[name]
		if !ok {
			args[i] = new(any)
			continue
		}
		field := item.FieldByIndex(f.index)
		switch {
		case f.json:
			args[i] = jsonField{field.Addr().Interface()}
		case field.Kind() == reflect.Pointer:
			args[i] = field.Addr().Interface()
		default:
			tmp := reflect.New(reflect.PointerTo(field.Type()))
			args[i] = tmp.Interface()
			nullable = append(nullable, struct{ field, temp reflect.Value }{field, tmp.Elem()})
		}
	}
	if err := rows.Scan(args...); err != nil {
		return err
	}
	for _, v := range nullable {
		if v.temp.IsNil() {
			v.field.SetZero()
		} else {
			v.field.Set(v.temp.Elem())
		}
	}
	return nil
}

func (q *Query) All(out any) error {
	rows, err := q.Rows()
	if err != nil {
		return err
	}
	defer rows.Close()
	columns, err := rows.Columns()
	if err != nil {
		return err
	}
	dest := reflect.ValueOf(out).Elem()
	elem := dest.Type().Elem()
	dest.Set(reflect.MakeSlice(dest.Type(), 0, 0))
	for rows.Next() {
		v := reflect.New(elem).Elem()
		if err := decode(rows, columns, v); err != nil {
			return err
		}
		dest.Set(reflect.Append(dest, v))
	}
	return rows.Err()
}

func (q *Query) One(out any) error {
	if q.sel != nil {
		q.sel.Limit(1)
	}
	rows, err := q.Rows()
	if err != nil {
		return err
	}
	defer rows.Close()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return err
		}
		return sql.ErrNoRows
	}
	columns, err := rows.Columns()
	if err != nil {
		return err
	}
	return decode(rows, columns, reflect.ValueOf(out).Elem())
}
