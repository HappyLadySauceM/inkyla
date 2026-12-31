package app

import (
	"context"
	"encoding/json"
	"github.com/HappyLadySauceM/inkyla/pkg/version"
	"io"
	"net"
	"time"
)

type controlCall struct {
	req   version.Request
	reply chan version.Reply
}

func serveControl(ctx context.Context, l net.Listener, calls chan<- controlCall) {
	defer close(calls)
	for {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		func() {
			defer conn.Close()
			conn.SetDeadline(time.Now().Add(3 * time.Second))
			call := controlCall{reply: make(chan version.Reply, 1)}
			if json.NewDecoder(io.LimitReader(conn, 2048)).Decode(&call.req) != nil {
				return
			}
			select {
			case calls <- call:
			case <-ctx.Done():
				return
			}
			select {
			case reply := <-call.reply:
				json.NewEncoder(conn).Encode(reply)
			case <-ctx.Done():
			}
		}()
	}
}
