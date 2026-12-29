package modelcfg

import (
	"encoding/json"
	"strings"
	"testing"
)

func timeoutModel(kind string, fields string) []byte {
	protocol := `,"protocol":{"plugin":"openai","version":"1.0.0"}`
	pricing := `{"billing":"per_call","unit":1}`
	capabilities := `{"prompt":{"max_length":1000}}`
	if kind == KindAgent {
		protocol = ""
		pricing = `{"billing":"token","token":{"in":1,"out":1}}`
		capabilities = `{"prompt":{"max_length":1000},"context":{"window":4096,"output":1024}}`
	}
	return []byte(`{"key":"timeout-test","kind":"` + kind + `","label":"Timeout","enabled":false,"sort":0,` + fields +
		`"channels":[{"channel":"fixture","upstream_model":"upstream"` + protocol + `}],"capabilities":` + capabilities + `,"pricing":` + pricing + `}`)
}

func issueFor(issues []Issue, path string) *Issue {
	for i := range issues {
		if issues[i].Path == path {
			return &issues[i]
		}
	}
	return nil
}

func TestOptionalAgentTimeoutPresence(t *testing.T) {
	for _, tc := range []struct {
		name   string
		fields string
	}{
		{"omitted", ""},
		{"lower bounds", `"idle_timeout":"10s","content_stall_timeout":"30s",`},
		{"upper bounds", `"idle_timeout":"10m","content_stall_timeout":"15m",`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg, issues := ParseModel(timeoutModel(KindAgent, tc.fields))
			if len(issues) != 0 || cfg == nil {
				t.Fatalf("unexpected issues: %+v", issues)
			}
			encoded, err := json.Marshal(cfg)
			if err != nil {
				t.Fatal(err)
			}
			if tc.name == "omitted" && (strings.Contains(string(encoded), "idle_timeout") || strings.Contains(string(encoded), "content_stall_timeout")) {
				t.Fatalf("omitted timeouts were added during round trip: %s", encoded)
			}
		})
	}
}

func TestOptionalAgentTimeoutRejectsExplicitZeroAndOutOfRange(t *testing.T) {
	for _, tc := range []struct {
		name, field, value string
	}{
		{"idle numeric zero", "idle_timeout", `0`},
		{"idle string zero", "idle_timeout", `"0s"`},
		{"idle below range", "idle_timeout", `"9.999s"`},
		{"idle above range", "idle_timeout", `"10m1ms"`},
		{"stall numeric zero", "content_stall_timeout", `0`},
		{"stall string zero", "content_stall_timeout", `"0s"`},
		{"stall below range", "content_stall_timeout", `"29.999s"`},
		{"stall above range", "content_stall_timeout", `"15m1ms"`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, issues := ParseModel(timeoutModel(KindAgent, `"`+tc.field+`":`+tc.value+`,`))
			if issueFor(issues, tc.field) == nil {
				t.Fatalf("expected %s issue, got %+v", tc.field, issues)
			}
		})
	}
}

func TestOptionalAgentTimeoutRejectsNonAgentFields(t *testing.T) {
	for _, field := range []string{"idle_timeout", "content_stall_timeout"} {
		t.Run(field, func(t *testing.T) {
			_, issues := ParseModel(timeoutModel(KindText, `"`+field+`":0,`))
			issue := issueFor(issues, field)
			if issue == nil || !strings.Contains(issue.Message, "只有 Agent 模型") {
				t.Fatalf("expected non-Agent rejection for %s, got %+v", field, issues)
			}
		})
	}
}
