package main

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"
	"time"
)

func TestUpgradeAndCity(t *testing.T) {
	t.Chdir(t.TempDir())
	schema, _ := assets.ReadFile("schema.sql")
	old, err := sql.Open("sqlite3", "manager.db")
	if err != nil {
		t.Fatal(err)
	}
	_, err = old.Exec(strings.Replace(string(schema), ",city TEXT NOT NULL DEFAULT ''", "", 1))
	if err != nil {
		t.Fatal(err)
	}
	_, err = old.Exec("INSERT INTO regions(code,port,enabled,ip,country,checked) VALUES('DE',20888,1,'192.0.2.1','DE',unixepoch())")
	if err != nil {
		t.Fatal(err)
	}
	old.Close()
	openDB()
	defer db.Close()
	if r := regions()[0]; r.City != "" || !r.Healthy || r.Port != 20888 {
		t.Fatal(r)
	}
	if _, err = db.Exec("UPDATE regions SET city='Berlin'"); err != nil {
		t.Fatal(err)
	}
	if regions()[0].City != "Berlin" {
		t.Fatal("missing city")
	}
	if _, err = db.Exec("UPDATE regions SET checked=0"); err != nil {
		t.Fatal(err)
	}
	if regions()[0].City != "" {
		t.Fatal("stale city")
	}
}

func TestBerlin(t *testing.T) {
	good := exitLocation{"192.0.2.1", "DE", "Berlin"}
	for _, other := range []exitLocation{{"192.0.2.1", "US", "Berlin"}, {"192.0.2.1", "DE", ""}, {"bad", "DE", "Berlin"}, {"192.0.2.1", "DE", "Frankfurt am Main"}} {
		if other.isBerlin() {
			t.Fatal(other)
		}
	}
	launch := func(ctx context.Context, path string, handle func(Notice) bool) error {
		raw, err := os.ReadFile(path)
		if err != nil || !strings.Contains(string(raw), `"EgressRegion":"DE"`) {
			t.Error("wrong config")
			return err
		}
		var n Notice
		n.NoticeType = "ListeningSocksProxyPort"
		n.Data.Port = 23456
		handle(n)
		n.NoticeType = "Tunnels"
		n.Data.Count = 1
		handle(n)
		<-ctx.Done()
		return nil
	}
	for _, same := range []bool{false, true} {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		b := berlinSearch{cancel: cancel, status: berlinStatus{State: "searching", Attempts: []string{"Connecting"}}}
		calls := 0
		lookup := func(_ context.Context, port int) exitLocation {
			if port != 23456 {
				t.Error("wrong port")
			}
			calls++
			v := good
			if calls == 2 && !same {
				v.IP = "192.0.2.2"
			}
			return v
		}
		done := make(chan bool, 1)
		go func() { done <- b.attempt(ctx, Config{}, 0, launch, lookup) }()
		if same {
			for b.snapshot().State != "connected" && ctx.Err() == nil {
				time.Sleep(time.Millisecond)
			}
			if b.snapshot().Port != 23456 {
				t.Error("missing port")
			}
			b.stop()
		}
		if <-done != same || b.snapshot().Port != 0 || calls != 2 {
			t.Error("double check or cancellation failed")
		}
		cancel()
	}
}

func TestCityMatch(t *testing.T) {
	l := exitLocation{IP: "192.0.2.1", Country: "DE"}
	for _, v := range []cityReply{{true, "192.0.2.2", "Berlin", "DE"}, {true, l.IP, "Berlin", "US"}, {false, l.IP, "Berlin", "DE"}} {
		l.addCity(v)
		if l.City != "" {
			t.Fatal(v)
		}
	}
	l.addCity(cityReply{true, l.IP, "Berlin", "DE"})
	if !l.isBerlin() {
		t.Fatal(l)
	}
}
