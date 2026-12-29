package dramaoutput

import "testing"

func TestValidateH3ShotTimesRequiresUntimedFirstShot(t *testing.T) {
	for _, tc := range []struct {
		name string
		text string
	}{
		{name: "missing shot headers", text: "integrated_multimodal_description: no shot header"},
		{name: "timed shot one", text: "integrated_multimodal_description: [Shot 1] At 00:02.000, a wide shot."},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := validateH3ShotTimes(tc.text, 8); err == nil {
				t.Fatal("expected invalid H3 shot timeline to be rejected")
			}
		})
	}
}

func TestVoicesPerStoryboardSegment(t *testing.T) {
	voiced := map[string]bool{"a": true, "b": true}
	segment := StoryboardSegment{Prompt: "@[少年](a) @[同一人物](a) @[场景](c)"}
	output := StoryboardOutput{Segments: []StoryboardSegment{segment, {Prompt: "@[老年](b)"}}}
	if err := output.ValidateVoices(1, voiced); err != nil {
		t.Fatal(err)
	}
	output.Segments[0].Prompt += " @[老年](b)"
	if output.ValidateVoices(1, voiced) == nil || output.ValidateVoices(0, voiced) != nil {
		t.Fatal("expected distinct voiced references to be limited only for a positive cap")
	}
}
