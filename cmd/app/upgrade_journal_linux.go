package app

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"io"
	"log"
	"os"
	"regexp"
	"time"
)

const statePath = updatesDir + "/current.json"

// Keep the active directory and transition record in one atomic commit.
// 当前目录指针和任务阶段由同一次原子替换提交。
type journal struct {
	Build    buildInfo     `json:"build"`
	Pending  *buildInfo    `json:"pending,omitempty"`
	Current  string        `json:"current"`
	Previous string        `json:"previous,omitempty"`
	Jobs     []version.Job `json:"jobs"`
}

func printUpdateStatus(w io.Writer) error {
	data, err := os.ReadFile(statePath)
	if err != nil {
		return err
	}
	_, err = w.Write(data)
	return err
}

func (j *journal) save() error {
	data, err := json.MarshalIndent(j, "", "  ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(updatesDir, ".state-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(append(data, '\n'))
	if err = errors.Join(err, f.Sync(), f.Close()); err != nil {
		return err
	}
	if err = os.Rename(f.Name(), statePath); err != nil {
		return err
	}
	return syncBackupDirectory(updatesDir)
}

func (j *journal) phase(phase string) error {
	job := &j.Jobs[0]
	switch phase {
	case "failed", "success", "rolled_back":
		now := time.Now().UTC()
		job.Finished = &now
		j.Pending = nil
	}
	if phase == "success" {
		job.FailedAt = ""
	}
	if phase == "failed" && job.Phase == "backup" {
		job.Backup = ""
	}
	if phase == "failed" || phase == "rolled_back" || phase == "recovery" {
		job.FailedAt = job.Phase
	}
	job.Phase = phase
	if err := j.save(); err != nil {
		return err
	}
	return nil
}

// Prune only directories named in the journal, never data or backups.
// 只清理任务记录明确引用的旧程序目录，不涉及数据和备份。
func (j *journal) prune() {
	for _, job := range j.Jobs {
		if job.Finished != nil && job.ID != j.Current && job.ID != j.Previous {
			if err := os.RemoveAll(updatesDir + "/" + job.ID); err != nil {
				log.Printf("prune release: %v", err)
			}
		}
	}
}

func (j *journal) active() bool { return len(j.Jobs) > 0 && j.Jobs[0].Finished == nil }

func (j *journal) load(ctx context.Context) error {
	raw, err := os.ReadFile(statePath)
	if os.IsNotExist(err) {
		entries, err := os.ReadDir(updatesDir)
		if err != nil {
			return err
		}
		if len(entries) != 0 {
			return errors.New("missing current.json in nonempty upgrade volume")
		}
		if err = copySeed(ctx, updatesDir+"/seed"); err != nil {
			return err
		}
		j.Current = "seed"
		j.Build, err = readBuild(updatesDir + "/seed")
		if err != nil {
			return err
		}
		return j.save()
	}
	if err != nil {
		return err
	}
	if err = json.Unmarshal(raw, j); err != nil {
		return err
	}
	valid := regexp.MustCompile("^(seed|[a-f0-9]{32})$")
	if !valid.MatchString(j.Current) || (j.Previous != "" && !valid.MatchString(j.Previous)) {
		return errors.New("invalid current directory")
	}
	if build, err := readBuild(updatesDir + "/" + j.Current); err != nil || build != j.Build {
		return errors.New("active release does not match current.json")
	}
	for _, job := range j.Jobs {
		if !valid.MatchString(job.ID) || job.ID == "seed" {
			return errors.New("invalid job directory")
		}
	}
	if j.active() {
		switch j.Jobs[0].Phase {
		case "preparing", "draining", "backup", "preflight":
			return j.phase("failed")
		case "verifying", "recovery":
			job := j.Jobs[0]
			if job.Backup != "upgrade-"+job.ID || job.ID == j.Current || j.Pending == nil || job.From != j.Build.Version {
				return errors.New("inconsistent recovery state")
			}
			return nil
		default:
			return errors.New("unknown upgrade phase")
		}
	}
	return nil
}
