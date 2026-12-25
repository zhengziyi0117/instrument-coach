extends SceneTree
## 谱子导入自检：godot --headless --path . --quit-after 60 -s test_sheet.gd

const Sheet := preload("res://sheet.gd")
const Chords := preload("res://chords.gd")
var bad := 0
var uke: Node3D = load("res://ukulele.gd").new()
var sheet := Sheet.new(uke)


func eq(what: String, got: Variant, want: Variant) -> void:
	if str(got) != str(want):
		bad += 1
		print("✗ %s\n   得到 %s\n   应为 %s" % [what, got, want])


func names(s: Dictionary) -> String:
	var out := []
	for e in s.events:
		if out.is_empty() or out[-1] != e.name:
			out.append(e.name)
	return " ".join(out)


## 每件乐器都要过的：课程有内容，和弦的按法真的由和弦内音组成（9 和弦的根音可弹可不弹），手指没标错，谱子转得过来
func basics(x: Node3D) -> void:
	var sh := Sheet.new(x)
	var n: int = x.open.size()
	eq(x.title + " 每位都有名字", [x.names.size(), x.tones.size()], [n, n])
	eq(x.title + " 有课程", x.lessons.size() >= 5, true)
	for i in x.lessons.size():
		var s := sh.lesson(i)
		eq(x.title + " 课程有内容 " + s.title, [s.events.size() > 8 and s.events[-1].b < s.end, s.notes], [true, []])
		eq(x.title + " 课程每一下都有音 " + s.title, s.events.all(func(e): return e.frets.any(func(f): return f >= 0) and e.frets.size() == n and e.fingers.size() == n), true)
	var names: Array = x.chords().duplicate()
	names.append_array(["C", "F", "G7", "C#m", "Ab", "F#", "Bbm7", "Gsus4", "Dadd9", "Edim", "Csus2", "G#m", "D/F#", "Caug", "Am7", "Ebmaj7"])
	for c in names:
		var d: Dictionary = x.find(c)
		if d.is_empty() and x.keyed: # 有的键乐器没有升降音，弹不了的和弦会换调或跳过
			continue
		var sp := Chords.spell(c)
		var want: Array = ([0] + sp[1]).map(func(i): return (sp[0] + i) % 12)
		var ok: bool = d.size() and x.pitches(d.frets).all(func(p): return p < 0 or p % 12 in want)
		for i in (n if ok else 0):
			ok = ok and (d.frets[i] <= (-1 if x.keyed else 0) or d.fingers[i] > 0) and (d.frets[i] >= (0 if x.keyed else 1) or d.fingers[i] == 0)
			ok = ok and d.fingers[i] < x.fingers.size() and d.frets[i] <= (0 if x.keyed else x.top_fret)
		eq("%s 和弦 %s %s" % [x.title, c, d], ok, true)
	for src in ["[C]一闪[F]亮晶[G7]晶[C]呀", "[E]a[B]b[C#m]c[A]d", "1=D 4/4\n1 1 5 5 6 6 5 - #4 b7 1' 5,", "e|-0-----0-|\nB|-1---1---|\nG|-0-0-----|\nD|-2-------|\nA|-3-------|\nE|---------|", "A|--0-3-|\nE|-0----|\nC|------|\nG|------|", "G|--2-|\nD|----|\nA|----|\nE|-0--|"]:
		var s := sh.from_text(src)
		eq("%s 转得过来 %s %s" % [x.title, src.left(12), s.notes], s.events.size() > 1 and s.events.all(func(e): return e.frets.any(func(f): return f >= 0)), true)
	eq(x.title + " 吉他谱里弹不了的和弦会换调，不会悄悄丢掉", sh.from_text("e|-0-----0-|\nB|-0-0---0-|\nG|-1-------|\nD|-2-------|\nA|-2-------|\nE|-0-------|").events.size(), 3)
	if "1" in x.tones: # 琴键上刻的就是简谱数字，不管 1 等于什么，谱上写几就弹几
		eq(x.title + " 简谱照着数字弹", sh.from_text("1=bB\n1 1 5 5 6 6 5 1'").events.map(func(e): return x.tones[e.frets.find(0)]), ["1", "1", "5", "5", "6", "6", "5", "1'"])
	x.free()


func _init() -> void:
	for k in ["ukulele", "guitar", "bass", "kalimba", "piano"]:
		if ResourceLoader.exists("res://%s.gd" % k):
			basics(load("res://%s.gd" % k).new())
	# 识图排版：歪着拍、夹着简谱数字和页码，和弦仍要落在对的字上
	var seen := []
	for w in [["小星星", 0.4, 0.03, 0.15, 0.05], ["原调：C", 0.06, 0.1, 0.1, 0.02], ["3/4", 0.3, 0.1, 0.04, 0.02],
			["c", 0.1, 0.2, 0.02, 0.03], ["F", 0.5, 0.2, 0.02, 0.03], ["1155|665-", 0.1, 0.25, 0.7, 0.03], ["一闪一闪", 0.1, 0.3, 0.34, 0.04], ["亮晶晶", 0.5, 0.3, 0.24, 0.04],
			["G7", 0.3, 0.4, 0.04, 0.03], ["满天都是", 0.1, 0.5, 0.34, 0.04], ["12", 0.5, 0.9, 0.02, 0.02]]:
		seen.append([w[0], w[1], w[2] - w[1] * 0.026, w[3], w[4]])
	eq("识图排版", Sheet.from_ocr(seen), "歌名：小星星\n拍号：3\n\n[C]一闪一闪[F]亮晶晶\n满天[G7]都是")
	eq("图里没有和弦", Sheet.from_ocr([["今天天气不错", 0.1, 0.1, 0.5, 0.05]]), "")
	var a := sheet.from_text("歌名：小星星\n速度：80\n[C]一闪一闪[F]亮晶[C]晶\n[Verse]\n[F]满天[C]都是[G7]小星[C]星", 4)
	eq("标题速度", [a.title, a.bpm], ["小星星", 80.0])
	eq("行内和弦", names(a), "C F C F C G7 C")
	eq("拍数", a.end, 28.0)
	eq("歌词", "".join(a.words.map(func(w): return w.text)), "一闪一闪亮晶晶满天都是小星星")
	eq("无提示", a.notes, [])
	eq("按字数", sheet.from_text("[C]一闪一闪[F]亮晶[C]晶", 0).end, 7.0)
	var c := sheet.from_text("C       F   C\n一闪一闪亮晶晶\n\nAm  G7\nhello my friend", 4)
	eq("和弦在上歌词在下", names(c), "C F C Am G7")
	eq("汉字对齐", c.words.filter(func(w): return w.b >= 4.0 and w.b < 8.0).map(func(w): return w.text), ["亮", "晶"])
	eq("只有和弦", names(sheet.from_text("C | Am | F | G7", 4)), "C Am F G7")
	eq("不认识的和弦", sheet.from_text("[C]a[Cxyz]b", 4).notes.size(), 1)
	eq("空谱子", sheet.from_text("今天天气不错", 4).events.size(), 0)
	var t := sheet.from_text("A|--------|0---0---|\nE|----3-3-|--------|\nC|0-0-----|--------|\nG|--------|--------|", 4)
	eq("四线谱", t.events.map(func(e): return [e.b, e.frets]), [[0.0, [-1, 0, -1, -1]], [1.0, [-1, 0, -1, -1]], [2.0, [-1, -1, 3, -1]], [3.0, [-1, -1, 3, -1]], [4.0, [-1, -1, -1, 0]], [6.0, [-1, -1, -1, 0]]])
	var t2 := sheet.from_text("A|-0-2-3-5-|-3-------|\nE|---------|---------|\nC|---------|-0-------|\nG|---------|---------|", 4)
	eq("四线谱带空格和双音", t2.events.map(func(e): return [e.b, e.frets]), [[0.0, [-1, -1, -1, 0]], [1.0, [-1, -1, -1, 2]], [2.0, [-1, -1, -1, 3]], [3.0, [-1, -1, -1, 5]], [4.0, [-1, 0, -1, 3]]])
	# 吉他谱、简谱换成尤克里里
	var got := func(s: Dictionary) -> Array: return s.events.map(func(e): return [e.b, e.name if e.name else uke.pitches(e.frets).max()])
	eq("花和弦换相近的", ["Cadd11", "Am9", "Cmaj9", "Cmaj", "G/B", "E5", "Hello", "Add", "C4", "Bad"].map(Chords.simple), ["C", "Am7", "Cmaj7", "C", "G/B", "E", "", "", "", ""])
	var guitar := "[E]a[B]b[C#m]c[A]d"
	eq("默认不换调", names(sheet.from_text(guitar)), "E B C#m A")
	eq("换好按的调", names(sheet.from_text(guitar, 4, true)), "C G Am F")
	eq("好按的不乱换", names(sheet.from_text("[C]a[Am]b[F]c[G7]d", 4, true)), "C Am F G7")
	var six := "小小的城\nC\ne|-0-----0-|\nB|-1---1---|\nG|-0-0-----|\nD|-2-------|\nA|-3-------|\nE|---------|"
	eq("吉他六线谱", got.call(sheet.from_text(six)), [[0.0, "C"], [1.0, 67], [2.0, 72], [3.0, 76]])
	eq("开头那行当歌名", sheet.from_text(six).title, "小小的城")
	eq("缺行的六线谱", sheet.from_text("e|-0-|\nB|-1-|\nG|-0-|").events, [])
	eq("贝斯谱", got.call(sheet.from_text("G|---0-|\nD|-----|\nA|-3---|\nE|-----|")), [[0.0, 60], [2.0, 67]])
	eq("不认识的定弦", sheet.from_text("A|-0-|\nD|-1-|\nG|-0-|\nC|-0-|").events, [])
	var num := sheet.from_text("1=D 3/4 ♩=96\n1 5_ 5_ 6 - | 1' 0 5. #4\n一闪一闪")
	eq("简谱", got.call(num), [[0.0, 62], [1.0, 69], [1.5, 69], [2.0, 71], [4.0, 74], [6.0, 69], [7.5, 68]])
	eq("简谱的拍号速度歌词", [num.meter, num.bpm, num.end, num.words.map(func(w): return w.b)], [3, 96.0, 9.0, [0.0, 1.0, 1.5, 2.0]])
	eq("简谱高低音", got.call(sheet.from_text("1=G\n(5) 1 【1】 5, 3")).map(func(n): return n[1]), [62, 67, 79, 62, 71])
	eq("简谱换调避开升降号", got.call(sheet.from_text("1=E\n1 2 3 4 5", 4, true)).map(func(n): return n[1]), [60, 62, 64, 65, 67])
	eq("和弦谱里夹的简谱行跳过", sheet.from_text("C       F   C\n1 1 5 5 6 6 5 -\n一闪一闪亮晶晶").end, 12.0)
	eq("六线谱图上的 × 不是歌词", Sheet.from_ocr([["G", 0.1, 0.2, 0.03, 0.03], ["Em", 0.5, 0.2, 0.05, 0.03], ["T×××", 0.08, 0.27, 0.3, 0.03], ["XX", 0.5, 0.27, 0.1, 0.03], ["小小的城", 0.1, 0.4, 0.3, 0.03], ["慢慢", 0.5, 0.4, 0.1, 0.03]]), "\n[G]小小的城[Em]慢慢")
	# 现做一个 MIDI：伴奏轨 + 旋律轨（低两个八度，要能移上来）
	var trk := func(notes: Array, ch: int, chord: bool) -> PackedByteArray:
		var body := PackedByteArray()
		if ch == 0:
			body.append_array([0, 0xFF, 0x51, 3, 0x09, 0x27, 0xC0]) # 100 bpm
		for n in notes:
			var ps := [n, n + 4, n + 7] if chord else [n]
			for p in ps:
				body.append_array([0, 0x90 | ch, p, 80])
			for j in ps.size():
				if j == 0:
					body.append_array([0x83, 0x60])
				else:
					body.append(0)
				body.append_array([0x80 | ch, ps[j], 0])
		body.append_array([0, 0xFF, 0x2F, 0])
		var h := "MTrk".to_ascii_buffer()
		h.append_array([0, 0, body.size() >> 8, body.size() & 255])
		h.append_array(body)
		return h
	var m := "MThd".to_ascii_buffer()
	m.append_array([0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xE0])
	m.append_array(trk.call([48, 48, 53, 48], 0, true))
	m.append_array(trk.call([84, 86, 88, 89, 91, 93], 1, false))
	var s := sheet.from_midi(m, "测试")
	eq("MIDI 速度", roundi(s.bpm), 100)
	eq("MIDI 旋律移到音区内", s.events.map(func(e): return [e.b, uke.pitches(e.frets).max()]), [[0.0, 60], [1.0, 62], [2.0, 64], [3.0, 65], [4.0, 67], [5.0, 69]])
	eq("坏文件", sheet.from_midi(PackedByteArray([1, 2, 3])).notes.size(), 1)
	eq("截断的 MIDI 不崩", sheet.from_midi(m.slice(0, 60)) is Dictionary, true)
	uke.free()
	print("全部通过" if bad == 0 else "失败 %d" % bad)
	quit(mini(bad, 1))
