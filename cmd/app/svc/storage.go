package svc

import (
	"context"
	"errors"
	"fmt"
	"github.com/HappyLadySauceM/inkyla/pkg/config"
	"github.com/HappyLadySauceM/inkyla/pkg/database"
	"github.com/HappyLadySauceM/inkyla/pkg/ephemeral"
	sqlitemigrations "github.com/HappyLadySauceM/inkyla/sql/sqlite"
	"github.com/redis/go-redis/v9"
	"net"
	"strconv"
)

func (service *ServiceContext) openStorage(ctx context.Context, cfg config.Config) error {
	telemetry := service.Observability
	var err error
	if cfg.Database.Driver == "sqlite" {
		service.maintenanceLease, err = database.AcquireSQLiteMaintenance(cfg.Database.Path, false)
		if err != nil {
			return err
		}
	}
	db, sqlDB, err := database.Open(ctx, cfg.Database)
	if err != nil {
		return err
	}
	service.DB, service.SQL = db, sqlDB
	if err := telemetry.InstrumentDatabase(db); err != nil {
		return err
	}
	if err := telemetry.ObservePool(sqlDB); err != nil {
		return err
	}
	if cfg.Database.Driver == "sqlite" {
		if err := sqlitemigrations.ApplyForStartup(ctx, sqlDB); err != nil {
			return err
		}
	}

	var cache ephemeral.Store
	if cfg.Cache.Driver == "memory" {
		cache = ephemeral.NewMemory(cfg.Cache.Capacity)
	} else {
		client := redis.NewClient(&redis.Options{
			ContextTimeoutEnabled: true,
			Addr:                  net.JoinHostPort(cfg.Cache.Host, strconv.Itoa(cfg.Cache.Port)),
			Password:              cfg.Cache.Password,
			DB:                    cfg.Cache.DB,
			PoolSize:              cfg.Cache.PoolSize,
			MinIdleConns:          cfg.Cache.MinIdleConns,
			DialTimeout:           cfg.Cache.DialTimeout,
			ReadTimeout:           cfg.Cache.ReadTimeout,
			WriteTimeout:          cfg.Cache.WriteTimeout,
			PoolTimeout:           cfg.Cache.PoolTimeout,
		})

		telemetry.InstrumentRedis(client)
		cache = ephemeral.NewRedis(client)
	}
	service.Cache = cache

	cache, err = telemetry.InstrumentEphemeral(cache)
	if err != nil {
		return err
	}
	service.Cache = cache
	type probeResult struct {
		dependency string
		err        error
	}
	results := make(chan probeResult, 2)
	go func() { results <- probeResult{dependency: cfg.Database.Driver, err: sqlDB.PingContext(ctx)} }()
	go func() { results <- probeResult{dependency: cfg.Cache.Driver, err: cache.Ping(ctx)} }()
	var probeErrors []error
	for range 2 {
		result := <-results
		if result.err != nil {
			probeErrors = append(probeErrors, fmt.Errorf("connect to %s: %w", result.dependency, result.err))
		}
	}
	if err := errors.Join(probeErrors...); err != nil {
		return err
	}
	return nil
}
