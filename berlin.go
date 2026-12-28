package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"os"
	"strings"
	"sync"
	"time"
)

const berlinLimit = 10

type berlinStatus struct {
	State    string
	Attempts []string
	Limit    int
	Port     int
	IP       string
	Checked  int64
}
type berlinSearch struct {
	mu     sync.Mutex
	status berlinStatus
	cancel context.CancelFunc
}

var berlin berlinSearch

func (b *berlinSearch) snapshot() berlinStatus {
	b.mu.Lock()
	defer b.mu.Unlock()
	s := b.status
	s.Attempts = append([]string{}, s.Attempts...)
	s.Limit = berlinLimit
	if s.State == "" {
		s.State = "idle"
	}
	return s
}

func (b *berlinSearch) start() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.cancel != nil {
		return errors.New("Berlin search already running")
	}
	raw, err := os.ReadFile("base.json")
	var cfg Config
	if err != nil || json.Unmarshal(raw, &cfg) != nil || len(cfg) == 0 {
		return errors.New("import a valid configuration first")
	}
	ctx, cancel := context.WithCancel(context.Background())
	b.cancel = cancel
	b.status = berlinStatus{State: "searching"}
	go b.run(ctx, cfg)
	return nil
}

func (b *berlinSearch) stop() {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.cancel != nil {
		b.cancel()
		b.status.State = "stopping"
		b.status.IP = ""
		b.status.Port = 0
	}
}

func (b *berlinSearch) run(ctx context.Context, cfg Config) {
	state := "exhausted"
	defer func() {
		b.mu.Lock()
		defer b.mu.Unlock()
		if ctx.Err() != nil {
			state = "stopped"
		}
		b.cancel()
		b.cancel = nil
		b.status = berlinStatus{State: state, Attempts: b.status.Attempts}
	}()
	for i := 0; i < berlinLimit && ctx.Err() == nil; i++ {
		b.mu.Lock()
		b.status.Attempts = append(b.status.Attempts, "Connecting")
		b.mu.Unlock()
		if b.attempt(ctx, cfg, i, runCore, locate) {
			state = "lost"
			return
		}
		if i+1 < berlinLimit {
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
		}
	}
}

func (l exitLocation) isBerlin() bool {
	return l.Country == "DE" && strings.EqualFold(strings.TrimSpace(l.City), "Berlin") && net.ParseIP(l.IP) != nil
}
func (l exitLocation) label() string {
	if l.Country == "" {
		return "Check failed"
	}
	if l.City == "" {
		return l.Country + " / City unknown"
	}
	return l.Country + " / " + l.City
}

// Each candidate has its own datastore. No systemd region is restarted.
func (b *berlinSearch) attempt(ctx context.Context, cfg Config, i int, launch func(context.Context, string, func(Notice) bool) error, lookup func(context.Context, int) exitLocation) bool {
	record := func(label string) {
		b.mu.Lock()
		defer b.mu.Unlock()
		b.status.Attempts[i] = label
	}
	dir, err := os.MkdirTemp("", "pm-berlin-")
	if err != nil {
		record("Storage unavailable")
		return false
	}
	defer os.RemoveAll(dir)
	path, err := configAt(cfg, "DE", 0, dir)
	if err != nil {
		record("Invalid configuration")
		return false
	}
	child, kill := context.WithCancel(ctx)
	ready := make(chan int, 1)
	done := make(chan struct{})
	go func() {
		defer close(done)
		var port int
		started := false
		launch(child, path, func(n Notice) bool {
			if n.NoticeType == "ListeningSocksProxyPort" {
				port = n.Data.Port
			}
			if n.NoticeType == "Tunnels" {
				if n.Data.Count == 0 && started {
					return true
				}
				if n.Data.Count > 0 && port > 0 && port <= 65535 && !started {
					ready <- port
					started = true
				}
			}
			return false
		})
		kill()
	}()
	defer func() { kill(); <-done }()
	timeout, finish := context.WithTimeout(child, 55*time.Second)
	defer finish()
	var port int
	select {
	case <-timeout.Done():
		record("No tunnel")
		return false
	case port = <-ready:
	}
	loc := lookup(timeout, port)
	record(loc.label())
	if !loc.isBerlin() || timeout.Err() != nil {
		return false
	}
	confirm := lookup(timeout, port)
	if !confirm.isBerlin() || confirm.IP != loc.IP || timeout.Err() != nil {
		record("Not confirmed")
		return false
	}
	finish()
	b.mu.Lock()
	if child.Err() != nil {
		b.mu.Unlock()
		return false
	}
	b.status.State = "connected"
	b.status.IP = loc.IP
	b.status.Port = port
	b.status.Checked = time.Now().Unix()
	b.mu.Unlock()
	for {
		select {
		case <-child.Done():
			return true
		case <-time.After(45 * time.Second):
			current := lookup(child, port)
			if !current.isBerlin() || current.IP != loc.IP {
				return true
			}
			b.mu.Lock()
			b.status.Checked = time.Now().Unix()
			b.mu.Unlock()
		}
	}
}
