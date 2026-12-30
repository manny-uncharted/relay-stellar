// This integration test runs inside the upstream SDP 7.2.0 httphandler package.
// It uses SDP migrations and models, with synthetic payments and a test owner.
package httphandler

import (
	"bytes"
	"context"
	"encoding/json"
	"github.com/go-chi/chi/v5"
	"github.com/stellar/stellar-disbursement-platform-backend/internal/data"
	"github.com/stellar/stellar-disbursement-platform-backend/internal/testutils"
	"github.com/stretchr/testify/require"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestRelayHandoff(t *testing.T) {
	root := os.Getenv("RELAY_ROOT")
	cwd := os.Getenv("RELAY_WORK")
	ctx := context.Background()
	db := testutils.GetDBConnectionPool(t)
	models, err := data.NewModels(db)
	require.NoError(t, err)
	h := &PaymentsHandler{Models: models, DBConnectionPool: db, AuthManager: newWalletScopeOwnerMock()}
	r := chi.NewRouter()
	r.Get("/payments/{id}", withTestUserCtx(h.GetPayment))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("Authorization") != "SDP_fixture" {
			http.Error(w, "missing test header", 401)
			return
		}
		r.ServeHTTP(w, req)
	}))
	defer server.Close()
	command := func(args ...string) map[string]any {
		t.Helper()
		cmd := exec.Command("node", append([]string{filepath.Join(root, "relay.mjs"), "--json"}, args...)...)
		cmd.Dir = cwd
		t.Log(args[0])
		cmd.Env = append(os.Environ(), "SDP_URL="+server.URL, "SDP_API_KEY=SDP_fixture")
		out, err := cmd.CombinedOutput()
		require.NoError(t, err, "%s", out)
		if args[0] == "recover" {
			require.NoError(t, os.WriteFile(filepath.Join(cwd, "events.jsonl"), out, 0600))
		}
		var result map[string]any
		lines := bytes.Split(bytes.TrimSpace(out), []byte("\n"))
		require.NoError(t, json.Unmarshal(lines[len(lines)-1], &result))
		return result
	}
	var accounts []any
	live := os.Getenv("RELAY_LIVE") == "1"
	verifyOnly := os.Getenv("RELAY_VERIFY_DIR") != ""
	var saved struct {
		Disbursement string
		Payments     []string
	}
	amounts := []string{"1.25", "2.50"}
	if verifyOnly {
		// Rebuild synthetic records in a fresh DB. Never provision or submit here.
		raw, err := os.ReadFile(filepath.Join(cwd, "ids.json"))
		require.NoError(t, err)
		require.NoError(t, json.Unmarshal(raw, &saved))
		require.Len(t, saved.Payments, 2)
		var plan struct {
			Rows []struct{ Recipient string }
			SDP  struct{ Payments []string }
		}
		raw, err = os.ReadFile(filepath.Join(cwd, "plan.json"))
		require.NoError(t, err)
		require.NoError(t, json.Unmarshal(raw, &plan))
		require.Len(t, plan.Rows, 2)
		require.ElementsMatch(t, saved.Payments, plan.SDP.Payments)
		for _, id := range saved.Payments {
			for j, pid := range plan.SDP.Payments {
				if pid == id {
					accounts = append(accounts, plan.Rows[j].Recipient)
				}
			}
		}
	} else if live {
		accounts = command("init")["recipients"].([]any)
	} else {
		accounts = []any{"GA7WODAZT5KGLTHWL5TL7UUGQJQ6OAKHJUJVHLIXN37ITHNCJ7H4BWUQ", "GBDVWZVJH7RNR3CBNE5NFSWLX2H4GGHG6QKVWKM5VU4ZI5CV63CEUVVA"}
	}
	asset := data.CreateAssetFixture(t, ctx, db, "XLM", "")
	wallet := data.CreateWalletFixture(t, ctx, db, "relay", "https://example.org", "example.org", "relay://")
	d := data.CreateDisbursementFixture(t, ctx, db, models.Disbursements, &data.Disbursement{Name: "Relay handoff", Status: data.PausedDisbursementStatus, Asset: asset, Wallet: wallet})
	if verifyOnly {
		_, err = db.ExecContext(ctx, "UPDATE disbursements SET id=$1 WHERE id=$2", saved.Disbursement, d.ID)
		require.NoError(t, err)
		d.ID = saved.Disbursement
	}
	var ids []string
	for i, address := range accounts[:2] {
		rec := data.CreateReceiverFixture(t, ctx, db, &data.Receiver{})
		rw := data.CreateReceiverWalletFixture(t, ctx, db, rec.ID, wallet.ID, data.ReadyReceiversWalletStatus)
		_, err = db.ExecContext(ctx, "UPDATE receiver_wallets SET stellar_address=$1 WHERE id=$2", address, rw.ID)
		require.NoError(t, err)
		now := time.Now()
		pay := data.CreatePaymentFixture(t, ctx, db, models.Payment, &data.Payment{Amount: amounts[i], Status: data.CanceledPaymentStatus, Disbursement: d, Asset: *asset, ReceiverWallet: rw, ExternalPaymentID: rw.ID, StatusHistory: []data.PaymentStatusHistoryEntry{{Status: data.ReadyPaymentStatus, Timestamp: now.Add(-time.Minute)}, {Status: data.CanceledPaymentStatus, Timestamp: now}}})
		if verifyOnly {
			_, err = db.ExecContext(ctx, "UPDATE payments SET id=$1 WHERE id=$2", saved.Payments[i], pay.ID)
			require.NoError(t, err)
		}
		ids = append(ids, pay.ID)
	}
	if !verifyOnly {
		b, err := json.Marshal(map[string]any{"disbursement": d.ID, "payments": ids})
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(filepath.Join(cwd, "ids.json"), b, 0600))
		plan := command("sdp-plan", "ids.json", "--out", "plan.json")
		require.Equal(t, "37500000", plan["total"])
		if !live {
			return
		}
		command("fund", "plan.json", "--confirm", plan["checksum"].(string))
		command("recover", "plan.json")
	}
	report := command("sdp-reconcile", "plan.json", "--out", "report.json")
	require.Equal(t, "0", report["remaining"])
	for _, row := range report["rows"].([]any) {
		require.Equal(t, "PAID", row.(map[string]any)["relay"])
	}
	command("export", "plan.json", "--out", "settled.json")
	command("verify", "settled.json")
}
