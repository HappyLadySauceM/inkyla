package infrastructure

import (
	"context"
	"errors"
	"time"

	es "entgo.io/ent/dialect/sql"
	app "github.com/HappyLadySauceM/inkyla/internal/agent/application"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
)

// Jobs binds durable work to the supplied connection or application transaction.
// Jobs 将持久任务绑定到指定连接或应用事务。
type Jobs struct{ DB *database.DB }
type Job struct {
	ID, Topic, State, Payload string
	Priority                  int
	Version, Wake, Updated    int64
}

func (j Jobs) Find(ctx context.Context, id string, lock bool) (v Job, err error) {
	q := j.DB.From(ctx, "agent_jobs").Where("id=?", id)
	if lock {
		q.Lock(es.LockUpdate)
	}
	err = q.One(&v)
	if errors.Is(err, database.ErrMissing) {
		return Job{ID: id}, nil
	}
	return
}

// Save uses the row version as a fencing token, including lease renewal and completion.
// Save 用行版本隔离过期执行者，续租和完成也必须通过版本检查。
func (j Jobs) Save(ctx context.Context, v Job) (Job, error) {
	v.Updated = time.Now().UnixNano()
	v.Version++
	q := j.DB.From(ctx, "agent_jobs")
	var r database.Change
	if v.Version == 1 {
		r = q.Insert(&v, es.ConflictColumns("id"), es.DoNothing())
	} else {
		r = q.Where("id=? AND topic=? AND version=?", v.ID, v.Topic, v.Version-1).SetFields(&v, "state", "payload", "priority", "wake", "updated", "version")
	}
	if r.Err != nil {
		return Job{}, r.Err
	}
	if r.Affected != 1 {
		return Job{}, app.Conflict
	}
	return v, nil
}
func (j Jobs) Due(ctx context.Context, topic string, now int64) (v Job, err error) {
	err = j.DB.From(ctx, "agent_jobs").Where("topic=? AND state IN ? AND wake<=?", topic, []string{"queued", "running"}, now).Order("priority DESC,wake,id").Limit(1).One(&v)
	if errors.Is(err, database.ErrMissing) {
		return Job{}, nil
	}
	return
}
func (j Jobs) Recent(ctx context.Context, topic string, offset int) (v []Job, err error) {
	err = j.DB.From(ctx, "agent_jobs").Where("topic=?", topic).Order("updated DESC,id").Offset(offset).Limit(20).All(&v)
	return
}
