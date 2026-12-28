CREATE TABLE agent_jobs (
    id text PRIMARY KEY,
    topic text NOT NULL,
    state text NOT NULL,
    version bigint NOT NULL CHECK (version > 0),
    priority integer NOT NULL,
    wake bigint NOT NULL,
    updated bigint NOT NULL,
    payload text NOT NULL
);
CREATE INDEX agent_jobs_ready ON agent_jobs(topic, state, wake, priority);
CREATE INDEX agent_jobs_history ON agent_jobs(topic, updated);
