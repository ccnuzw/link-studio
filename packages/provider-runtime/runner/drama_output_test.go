package main

import (
	"encoding/json"
	"strings"
	"testing"

	"link-studio/provider-runner/dramaoutput"
)

func TestDramaAssetOutput(t *testing.T) {
	asset := `{"assets":[{"type":"prop","name":"纸条","look":"","description":"一张折过的纸","voice_prompt":"","aliases":[],"episodes":[1]}]}`
	prompts := `{"prompts":[{"node_id":"note","prompt":"一张折过的纸"}]}`
	scope := json.RawMessage(`{"episodes":[1],"nodes":["note"]}`)
	for _, test := range []struct{ step, text, failure string }{
		{"breakdown", "<think>核对集号</think>纸条", ""},
		{"breakdown_format", "```json\n" + asset + "\n```", ""},
		{"breakdown_format", strings.Replace(asset, `"name":`, `"name":"纸条","name":`, 1), "重复"},
		{"breakdown_format", strings.Replace(asset, "[1]", "[2]", 1), "不属于本次范围"},
		{"asset_prompts_format", prompts, ""},
		{"asset_prompts_format", strings.Replace(prompts, "note", "old", 1), "非本次资产节点"},
		{"asset_prompts_format", strings.Replace(prompts, "一张折过的纸", "16:9 纸条", 1), "不得写画面比例"},
	} {
		step, _ := json.Marshal(test.step)
		text, _ := json.Marshal(test.text)
		result := decodeDramaAssetOutput([]json.RawMessage{step, text, scope})
		if result.OK != (test.failure == "") || !strings.Contains(result.Code, test.failure) {
			t.Errorf("%s %s: %+v", test.step, test.text, result)
		}
	}
}

func TestAssetPromptDraftLengthBoundary(t *testing.T) {
	for _, tc := range []struct {
		length int
		code   string
	}{
		{20000, ""},
		{20001, "DRAMA_ASSET_DRAFT_TOO_LONG"},
	} {
		step := json.RawMessage(`"asset_prompts"`)
		text, _ := json.Marshal(strings.Repeat("细", tc.length))
		result := decodeDramaAssetOutput([]json.RawMessage{step, text, json.RawMessage(`{}`)})
		if result.OK != (tc.code == "") || result.Code != tc.code {
			t.Fatalf("length %d: ok=%v code=%q", tc.length, result.OK, result.Code)
		}
	}
}

func TestBreakdownFormatUsesPlatformEpisodeNumber(t *testing.T) {
	vars := json.RawMessage(`{"episode_numbers":[3],"draft_md":"角色：昭仪娘娘，出现：第12集。"}`)
	prompt, err := dramaoutput.Prompt("breakdown_format", vars, "")
	if err != nil || !strings.Contains(prompt, "按 `episode_numbers` 填写这条资产的集号，不因此删掉资产") {
		t.Fatalf("missing fallback from original labels to platform episode numbers: %v", err)
	}
}

func TestAdaptH3ReferenceAndShotValidation(t *testing.T) {
	scope := json.RawMessage(`{"source_prompt":"@[信使](n1)开门，听见@[旁白](vo)", "max_seconds":9}`)
	valid := "subject_definitions:\n<Subject 1> is @[信使](n1).\n@[旁白](vo) is the narrator's voice reference.\n\nsummary:\n[reference generation + audio reference] <Subject 1> enters.\n\nretention_analysis:\n<Subject 1> (appears in [Shot 1]): fully_preserved.\n@[旁白](vo): reference - timbre only.\n\ndetailed_description:\n[Shot 1] <Subject 1> enters.\n[Shot 2] At 00:04.000, the camera cuts.\n\noverall_soundscape:\nRain.\n\nnon_diegetic_music:\nN/A"
	for _, tc := range []struct{ name, prompt, failure string }{
		{"valid reference", valid, ""},
		{"missing section", strings.Replace(valid, "retention_analysis:", "retention:", 1), "retention_analysis"},
		{"section order", strings.NewReplacer("overall_soundscape:", "non_diegetic_music:", "non_diegetic_music:", "overall_soundscape:").Replace(valid), "顺序不对"},
		{"undefined subject", strings.Replace(valid, "[Shot 1] <Subject 1>", "[Shot 1] <Subject 2>", 1), "<Subject 2>"},
		{"noncontinuous subject", strings.ReplaceAll(valid, "<Subject 1>", "<Subject 2>"), "<Subject 1>"},
		{"reference in prose", strings.Replace(valid, "<Subject 1> enters.", "@[信使](n1) enters.", 1), "只能写在 subject_definitions"},
		{"reference without definition", strings.Replace(valid, "@[旁白](vo) is the narrator's voice reference.", "Voiceover.", 1), "要在 subject_definitions 里定义"},
		{"visual reference in retention", strings.Replace(valid, "fully_preserved.", "fully_preserved: @[信使](n1).", 1), "只有声音参考"},
		{"invented media number", strings.Replace(valid, "is @[信使](n1)", "is @[信使](n1) in <Picture 1>", 1), "不要写 <Picture 1>"},
		{"missing task marker", strings.Replace(valid, "[reference generation + audio reference] ", "", 1), "summary"},
		{"missing shot time", strings.Replace(valid, "[Shot 2] At 00:04.000,", "[Shot 2]", 1), "At MM:SS.mmm"},
		{"shot order", strings.Replace(valid, "[Shot 2] At 00:04.000,", "[Shot 3] At 00:04.000,", 1), "连续编号"},
		{"cut order", strings.Replace(valid, "the camera cuts.", "the camera cuts. [Shot 3] At 00:03.999, it cuts again.", 1), "严格递增"},
		{"shot at duration", strings.Replace(valid, "00:04.000", "00:09.000", 1), "片段时长"},
		{"invalid seconds", strings.Replace(valid, "00:04.000", "00:99.000", 1), "秒数必须"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			step, _ := json.Marshal("adapt_h3")
			object, _ := json.Marshal(map[string]string{"prompt": tc.prompt})
			text, _ := json.Marshal(string(object))
			result := decodeDramaAssetOutput([]json.RawMessage{step, text, scope})
			if result.OK != (tc.failure == "") || !strings.Contains(result.Code, tc.failure) {
				t.Fatalf("%s: %+v", tc.prompt, result)
			}
		})
	}
}

func TestH3ReferenceAllowsTextOnlySubjectAlongsideImageSubjects(t *testing.T) {
	out := "subject_definitions:\n<Subject 1> is @[信使](text).\n<Subject 2> is @[守卫](image).\n\nsummary:\n[reference generation] <Subject 1> and <Subject 2> enter.\n\nretention_analysis:\n<Subject 1> and <Subject 2> (appears in [Shot 1]): fully_preserved.\n\ndetailed_description:\n[Shot 1] They enter.\n\noverall_soundscape:\nRain.\n\nnon_diegetic_music:\nN/A"
	if err := dramaoutput.ValidateAdapt("h3", "@[信使](text) @[守卫](image)", out, 10, "reference", map[string]bool{"image": true}, map[string]bool{}); err != nil {
		t.Fatalf("text-only subject must be allowed: %v", err)
	}
}

func TestStoryboardDialogueReferencesDoNotCountTowardVoiceLimit(t *testing.T) {
	step := json.RawMessage(`"storyboard_format"`)
	scope := json.RawMessage(`{"max_seconds":8,"max_audios":1,"nodes":["a","b"],"voiced":["a","b"]}`)
	text, _ := json.Marshal(`{"segments":[{"seconds":6,"prompt":"@[侍女](a)奔到阶下，看向@[路人](gone)。她急报：『@[昭仪娘娘](b)带着@[随从](gone)来了！』"}]}`)
	result := decodeDramaAssetOutput([]json.RawMessage{step, text, scope})
	if !result.OK {
		t.Fatalf("dialogue mentions should not count toward voice refs: %+v", result)
	}
	encoded, _ := json.Marshal(result.Result)
	if !strings.Contains(string(encoded), "@[侍女](a)奔到阶下，看向路人。她急报：『昭仪娘娘带着随从来了！』") {
		t.Fatalf("unexpected saved prompt: %s", encoded)
	}
}

func TestStoryboardSpeechIsKeptWithDialogueReferencesSanitized(t *testing.T) {
	output := dramaoutput.StoryboardOutput{Segments: []dramaoutput.StoryboardSegment{{
		Seconds: 5,
		Prompt:  "甲（压低声，迟疑）：『@[昭仪](known)别出声』她转身，未知引用 @[路人](gone) 站在门边。",
	}}}
	output.SanitizeReferences(map[string]bool{"known": true})
	if got := output.Segments[0].Prompt; got != "甲（压低声，迟疑）：『昭仪别出声』她转身，未知引用 路人 站在门边。" {
		t.Fatalf("speech was removed or references were not sanitized: %q", got)
	}
}

func TestAdaptH3ReferenceMediaTypes(t *testing.T) {
	valid := "subject_definitions:\n<Subject 1> is @[信使](image).\n@[旁白](voice) is the voice reference.\n\nsummary:\n[reference generation] <Subject 1> enters.\n\nretention_analysis:\n@[旁白](voice): timbre only.\n\ndetailed_description:\n[Shot 1] <Subject 1> enters.\n\noverall_soundscape:\nRain.\n\nnon_diegetic_music:\nN/A"
	scope := json.RawMessage(`{"source_prompt":"@[信使](image)听见@[旁白](voice)","max_seconds":5,"mode":"reference","image_nodes":["image"],"voice_nodes":["voice"]}`)
	step, _ := json.Marshal("adapt_h3")
	for _, test := range []struct {
		name, prompt, failure string
	}{
		{"valid", valid, ""},
		{
			"voice used as visual",
			strings.Replace(
				valid,
				"<Subject 1> is @[信使](image).",
				"<Subject 1> is @[旁白](voice).\n<Subject 2> is @[信使](image).",
				1,
			),
			"图片素材",
		},
		{
			"image used as voice",
			strings.Replace(
				valid,
				"@[旁白](voice) is the voice reference.",
				"@[信使](image) is the voice reference.\n@[旁白](voice) is the voice reference.",
				1,
			),
			"音频素材",
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			object, _ := json.Marshal(map[string]string{"prompt": test.prompt})
			text, _ := json.Marshal(string(object))
			result := decodeDramaAssetOutput([]json.RawMessage{step, text, scope})
			if result.OK != (test.failure == "") || !strings.Contains(result.Code, test.failure) {
				t.Fatalf("unexpected result: %+v", result)
			}
		})
	}
}

func TestAdaptSegmentOutput(t *testing.T) {
	scope := json.RawMessage(`{"source_prompt":"@[信使](n1)开门", "max_seconds":5, "mode":"text"}`)
	valid := "integrated_multimodal_description: [Shot 1] @[信使](n1) enters. [Shot 2] At 00:04.250, the camera cuts. overall_soundscape: rain non_diegetic_music: none"
	for _, test := range []struct{ format, prompt, failure string }{
		{"h3", valid, ""}, {"generic", "@[信使](n1)开门", ""},
		{"h3", strings.Replace(valid, "@[信使](n1)", "信使", 1), "丢了原稿里的引用"},
		{"generic", valid + "@[街道](n2)", "原稿没有的引用"},
		{"h3", strings.Replace(valid, "overall_soundscape:", "sound:", 1), "缺少字段"},
		{"h3", strings.Replace(valid, "At 00:04.250", "<Subject 1>", 1), "文生写法不使用"},
		{"h3", strings.Replace(valid, "[Shot 2] At 00:04.250,", "[Shot 2] B.", 1), "At MM:SS.mmm"},
		{"generic", valid + " At 00:05.125", "超过片段时长"},
	} {
		step, _ := json.Marshal("adapt_" + test.format)
		object, _ := json.Marshal(map[string]string{"prompt": test.prompt})
		text, _ := json.Marshal(string(object))
		result := decodeDramaAssetOutput([]json.RawMessage{step, text, scope})
		if result.OK != (test.failure == "") || !strings.Contains(result.Code, test.failure) {
			t.Errorf("%s %s: %+v", test.format, test.prompt, result)
		}
	}
}
