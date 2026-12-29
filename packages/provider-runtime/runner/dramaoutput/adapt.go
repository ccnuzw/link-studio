package dramaoutput

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

type AdaptAsset struct {
	NodeID string
	Name   string
}
type AdaptOutput struct {
	Prompt string `json:"prompt"`
}

func (o AdaptOutput) Validate() error {
	if !nonemptyText(o.Prompt) {
		return invalidOutput("prompt 不能为空")
	}
	return nil
}

func PromptAssets(prompt string) []AdaptAsset {
	out := []AdaptAsset{}
	seen := map[string]bool{}
	for _, m := range storyboardMention.FindAllStringSubmatch(prompt, -1) {
		if seen[m[2]] {
			continue
		}
		seen[m[2]] = true
		out = append(out, AdaptAsset{NodeID: m[2], Name: m[1]})
	}
	return out
}

var (
	h3Fields     = []string{"integrated_multimodal_description:", "overall_soundscape:", "non_diegetic_music:"}
	h3Sections   = [...]string{"subject_definitions", "summary", "retention_analysis", "detailed_description", "overall_soundscape", "non_diegetic_music"}
	h3AnyLabel   = regexp.MustCompile(`<(Subject|Picture|Video|Audio) \d+>`)
	h3MediaLabel = regexp.MustCompile(`<(Picture|Video|Audio) \d+>`)
	h3Subject    = regexp.MustCompile(`<Subject (\d+)>`)
	h3SubjectDef = regexp.MustCompile(`(?m)^[\t ]*<Subject (\d+)>`)
	h3Task       = regexp.MustCompile(`^\[reference generation(?: \+ audio reference)?\]`)
	h3ShotHead   = regexp.MustCompile(`(?:^|[\n:.!?])\s*\[Shot (\d+)\](?:\s*At\s+(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?)?`)
)

func h3SectionIndex(out, name string) int {
	head := name + ":"
	if strings.HasPrefix(out, head) {
		return 0
	}
	if i := strings.Index(out, "\n"+head); i >= 0 {
		return i + 1
	}
	return -1
}

func validateH3Reference(out string, imageNodes, voiceNodes map[string]bool) error {
	starts := [len(h3Sections)]int{}
	for j, name := range h3Sections {
		i := h3SectionIndex(out, name)
		if i < 0 {
			return invalidOutput("缺少段落 " + name + "（段名后要跟冒号）")
		}
		if j > 0 && i < starts[j-1] {
			return invalidOutput("段落 " + name + " 的顺序不对，六段必须按 " + strings.Join(h3Sections[:], " → ") + " 的顺序")
		}
		starts[j] = i
	}
	defStart := starts[0] + len("subject_definitions:")
	defs := out[defStart:starts[1]]
	numbered := h3SubjectDef.FindAllStringSubmatch(defs, -1)
	for i, m := range numbered {
		if m[1] != strconv.Itoa(i+1) {
			return invalidOutput("<Subject N> 要从 1 起连续编号，应为 <Subject " + strconv.Itoa(i+1) + ">")
		}
	}
	for _, m := range h3Subject.FindAllStringSubmatch(out, -1) {
		n, err := strconv.Atoi(m[1])
		if err != nil || n < 1 || n > len(numbered) {
			return invalidOutput(m[0] + " 没有在 subject_definitions 里以单独一行定义")
		}
	}
	if !h3Task.MatchString(strings.TrimSpace(out[starts[1]+len("summary:") : starts[2]])) {
		return invalidOutput("summary 要以任务类型开头，例如 [reference generation] 或 [reference generation + audio reference]")
	}
	if label := h3MediaLabel.FindString(out); label != "" {
		return invalidOutput("不要写 " + label + "：素材编号在提交时自动填入，参考来源写 @[名称](node_id)")
	}
	voiceOnly := map[string]bool{}
	for _, line := range strings.Split(defs, "\n") {
		subject := h3SubjectDef.MatchString(line)
		for _, a := range PromptAssets(line) {
			if subject && voiceNodes[a.NodeID] {
				return invalidOutput("外观参考 " + a.NodeID + " 不能使用音频素材；主体参考须来自图片素材或文字素材")
			}
			if !subject && len(voiceNodes) > 0 && !voiceNodes[a.NodeID] {
				return invalidOutput("声音参考 " + a.NodeID + " 必须来自音频素材或带音色的角色")
			}
			wasVoice, exists := voiceOnly[a.NodeID]
			voiceOnly[a.NodeID] = !subject && (!exists || wasVoice)
		}
	}
	retStart := starts[2] + len("retention_analysis:")
	for _, loc := range storyboardMention.FindAllStringSubmatchIndex(out, -1) {
		at, id := loc[0], out[loc[4]:loc[5]]
		switch {
		case at >= defStart && at < starts[1]:
		case at >= retStart && at < starts[3]:
			voice, defined := voiceOnly[id]
			if !defined {
				return invalidOutput("引用 " + out[loc[0]:loc[1]] + " 要在 subject_definitions 里定义")
			}
			if !voice {
				return invalidOutput("只有声音参考可在 retention_analysis 里重复引用，外观参考用 <Subject N>")
			}
		default:
			return invalidOutput("引用 " + out[loc[0]:loc[1]] + " 只能写在 subject_definitions 里作为参考来源，正文里用对应的 <Subject N>")
		}
	}
	return nil
}

func validateH3Text(out string) error {
	for _, field := range h3Fields {
		if !strings.Contains(out, field) {
			return invalidOutput("缺少字段 " + strings.TrimSuffix(field, ":"))
		}
	}
	if label := h3AnyLabel.FindString(out); label != "" {
		return invalidOutput("文生写法不使用 " + label + " 这类参考标签，资产引用照写 @[名称](node_id)")
	}
	return nil
}

func validateH3ShotTimes(out string, seconds int) error {
	last := 0.0
	shots := h3ShotHead.FindAllStringSubmatch(out, -1)
	if len(shots) == 0 {
		return invalidOutput("至少要有一个 [Shot 1] 镜头头")
	}
	for i, m := range shots {
		n, _ := strconv.Atoi(m[1])
		if n != i+1 {
			return invalidOutput(fmt.Sprintf("镜头要从 [Shot 1] 起连续编号，第 %d 个镜头写成了 [Shot %s]", i+1, m[1]))
		}
		if n == 1 {
			if m[2] != "" {
				return invalidOutput("[Shot 1] 不写切点时间")
			}
			continue
		}
		if m[2] == "" {
			return invalidOutput(fmt.Sprintf("[Shot %d] 缺少切点时间：从 [Shot 2] 起每镜以 `[Shot N] At MM:SS.mmm,` 开头", n))
		}
		minutes, _ := strconv.Atoi(m[2])
		secs, _ := strconv.Atoi(m[3])
		at := float64(minutes*60 + secs)
		if m[4] != "" {
			frac, _ := strconv.ParseFloat("0."+m[4], 64)
			at += frac
		}
		cut := strconv.FormatFloat(at, 'f', -1, 64)
		if at <= last {
			return invalidOutput(fmt.Sprintf("[Shot %d] 的切点 %s 秒不晚于上一个切点，切点时间要严格递增", n, cut))
		}
		if at >= float64(seconds) {
			return invalidOutput(fmt.Sprintf("[Shot %d] 的切点 %s 秒不小于片段时长 %d 秒，最后一镜要在片段结束前开始", n, cut, seconds))
		}
		last = at
	}
	return nil
}

func ValidateAdapt(format, source, adapted string, seconds int, mode string, imageNodes, voiceNodes map[string]bool) error {
	if !nonemptyText(adapted) {
		return invalidOutput("prompt 不能为空")
	}
	want := map[string]string{}
	for _, a := range PromptAssets(source) {
		want[a.NodeID] = a.Name
	}
	got := map[string]bool{}
	for _, a := range PromptAssets(adapted) {
		if _, ok := want[a.NodeID]; !ok {
			return invalidOutput("出现了原稿没有的引用 @[" + a.Name + "](" + a.NodeID + ")，只能使用原稿里的引用")
		}
		got[a.NodeID] = true
	}
	for id, name := range want {
		if !got[id] {
			return invalidOutput("丢了原稿里的引用 @[" + name + "](" + id + ")，每个引用都要原样保留至少一次")
		}
	}
	if format == "h3" {
		check := validateH3Text
		if mode == "reference" || (mode == "" && len(want) > 0) {
			check = func(prompt string) error { return validateH3Reference(prompt, imageNodes, voiceNodes) }
		}
		if err := check(adapted); err != nil {
			return err
		}
		if err := validateH3ShotTimes(adapted, seconds); err != nil {
			return err
		}
	}
	if end, over := timelineOverrun(adapted, seconds); over {
		return invalidOutput("时间轴写到" + strconv.FormatFloat(end, 'f', -1, 64) + "秒，超过片段时长" + strconv.Itoa(seconds) + "秒")
	}
	return nil
}
