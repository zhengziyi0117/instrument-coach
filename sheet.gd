extends RefCounted
## 谱子：内置课程，以及把别人给的谱子读进来，变成手上这件乐器的弹法。用法：Sheet.new(乐器).from_text(...)
## 统一格式 {title, bpm, meter, end, events, words, notes(提示)}，时间单位是拍。
## event = {b, name 和弦名(单音为空), frets, fingers}，frets 的意思见 instrument.gd；word = {b, text}

const Chords := preload("res://chords.gd")
const GUITAR := [64, 59, 55, 50, 45, 40] ## 吉他六根空弦的音高，从六线谱最上面一行往下
## 认得的文字线谱：从上到下的弦名 → 空弦音高
const TABS := {"AECG": [69, 64, 60, 67], "EBGDAE": GUITAR, "GDAE": [43, 38, 33, 28]}

var inst: Node3D


func _init(x: Node3D) -> void:
	inst = x


# ---------- 内置课程 ----------
# 记法："[C]" 换和弦；"C4=一/2" 音=字/拍数，升降号写 "F#4"；"_" 没有旋律音


func lesson(i: int) -> Dictionary:
	var src: Dictionary = inst.lessons[i]
	var out := blank(src.title, src.bpm, src.meter)
	var b := 0.0
	var spans := []
	for tok in src.text.split(" ", false):
		if tok.begins_with("["):
			spans.append([b, tok.trim_prefix("[").trim_suffix("]")])
			continue
		var d := 1.0
		if "/" in tok:
			d = float(tok.get_slice("/", 1))
			tok = tok.get_slice("/", 0)
		if "=" in tok:
			out.words.append({b = b, text = tok.get_slice("=", 1)})
		var note: String = tok.get_slice("=", 0)
		if src.get("melody", false) and note != "_":
			out.events.append(inst.single(b, midi(note)))
		b += d
	out.end = ceilf(b)
	if not src.get("melody", false):
		strums(out, spans)
	return out


static func midi(s: String) -> int:
	return Chords.ROOT[s[0]] + s.count("#") - s.count("b") + 12 * (int(s[-1]) + 1)


static func blank(title: String, bpm: float, meter: int) -> Dictionary:
	return {title = title, bpm = float(bpm), meter = meter, end = 0.0, events = [], words = [], notes = []}


## 每个和弦持续期间，每拍弹一下
func strums(song: Dictionary, spans: Array) -> void:
	for k in spans.size():
		var till: float = spans[k + 1][0] if k + 1 < spans.size() else song.end
		var c: Dictionary = inst.find(spans[k][1])
		var b: float = spans[k][0]
		if c.is_empty():
			if not cannot(spans[k][1]) in song.notes:
				song.notes.append(cannot(spans[k][1]))
			continue
		while b < till - 0.01:
			song.events.append({b = b, name = spans[k][1], frets = c.frets, fingers = c.fingers})
			b += 1.0


func cannot(name: String) -> String:
	return "%s弹不了 %s，已跳过" % [inst.title, name]


# ---------- 导入文字谱 ----------

## per：每个和弦弹几拍；0 表示按歌词字数算。easy：允许换到好按的调
func from_text(text: String, per := 4, easy := false) -> Dictionary:
	var out := blank("我的谱子", 72, 4)
	var spans := []
	var tune := {} # 吉他谱、简谱里的旋律 {拍: 音高}
	var hits := [] # 吉他谱里一起响的和弦 [拍, 名字]
	var b := 0.0
	var pending := "" # 上一行是纯和弦行，等着和下面的歌词对齐
	var tab: Array = []
	var lines := text.replace("\r", "").replace("\t", "    ").replace("　", "  ").split("\n")
	lines.append("")
	var no := 0
	for line in lines:
		no += 1
		if meta(line, out):
			continue
		var row := tab_row(line)
		if row.size():
			tab.append(row)
			if tab.size() == (6 if tab[0][0] == "E" else 4): # 吉他谱最上面是 E 弦
				var kind := "".join(tab.map(func(r): return r[0]))
				if kind == "GCEA": # 有人把四线谱倒着写
					tab.reverse()
					kind = "AECG"
				if not TABS.has(kind):
					out.notes.append("第 %d 行附近的线谱，定弦 %s 不认识，已跳过" % [no, kind])
				else:
					b = add_tab(out, tab, b, tune, hits, kind)
					var say := "%s：和弦照弹，其余每下只留最高的音" % {"AECG": "尤克里里谱", "EBGDAE": "吉他谱", "GDAE": "贝斯谱"}[kind]
					if kind != inst.tab and not say in out.notes:
						out.notes.append(say)
				tab = []
				pending = "" # 写在谱子上面的和弦名，谱子里已经有了
			continue
		if tab.size():
			out.notes.append("第 %d 行附近的四线谱或六线谱缺了几行，已跳过" % no)
			tab = []
		if jianpu(line): # 和弦谱里夹着的简谱行；整篇都是简谱的在最后处理
			continue
		if chord_row(line):
			if pending:
				b = add_line(out, spans, over(pending, ""), b, per, no)
			pending = line
			continue
		if pending:
			line = over(pending, line)
			pending = ""
		if line.strip_edges().is_empty():
			continue
		if out.title == "我的谱子" and b == 0.0 and line.length() < 20 and not "[" in line and not "=" in line:
			out.title = line.strip_edges() # 没写「歌名：」的，开头那行多半就是。都叫一个名字，存的时候会互相盖掉
		b = add_line(out, spans, line, b, per, no)
	if spans.is_empty() and out.events.is_empty() and tune.is_empty() and hits.is_empty():
		b = add_jianpu(out, lines, tune, "1" in inst.tones)
	out.end = maxf(b, 1.0)
	var asked := easy
	easy = easy or hits.any(func(h): return inst.find(h[1]).is_empty()) # 有弹不了的，只好换调
	if spans.size() and (out.events.size() or tune.size() or hits.size()):
		if easy:
			out.notes.push_front("和弦和线谱混在一起，没有换调")
		easy = false
	elif spans.size():
		var n := easiest(spans)
		easy = easy or spans.any(func(p): return inst.find(p[1]).is_empty())
		var to := spans.map(func(p): return [p[0], Chords.up(p[1], n)])
		if n and easy:
			spans = to
			out.notes.push_front("整体%s了 %d 个半音。要跟原唱一起弹，就别换调" % ["升" if n > 0 else "降", absi(n)])
		elif n:
			var seen := []
			for p in to:
				if not p[1] in seen:
					seen.append(p[1])
			out.notes.push_front("嫌难按？点「换好按的调」变成 " + " ".join(seen.slice(0, 6)))
		elif asked:
			out.notes.push_front("这个调已经够好按了，没有换")
	strums(out, spans)
	var moved := place(out, tune, easy, hits) if tune else (easiest(hits) if easy else 0)
	if moved % 12 and not tune:
		out.notes.append("换了调，要跟原曲一起弹就别换")
	for h in hits:
		var name: String = Chords.up(h[1], moved) if moved % 12 else h[1]
		var c: Dictionary = inst.find(name)
		if c:
			out.events.append({b = h[0], name = name, frets = c.frets, fingers = c.fingers})
		elif not cannot(name) in out.notes:
			out.notes.append(cannot(name))
	out.events.sort_custom(func(x, y): return x.b < y.b)
	if out.events.is_empty():
		out.notes.push_front("没有找到和弦、线谱或简谱")
	return out


## 升降几个半音最好按。省不了两成力气就不动
func easiest(spans: Array) -> int:
	var cost := func(n: int) -> int: return spans.reduce(func(sum, p): return sum + inst.hard(Chords.up(p[1], n)), 0)
	var best := 0
	var low: float = cost.call(0) * 0.8
	for n in [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6]:
		if cost.call(n) < low:
			low = cost.call(n)
			best = n
	return best


## 旋律 {拍: 音高} 变成单音：整体移八度，让最多的音落在这件乐器顺手的音区，剩下的单独折回来。
## easy 时可以移任意个半音，挑升降号最少、最好按的；hits 是跟着一起移的和弦，先保证它们弹得出来。返回移了多少
func place(out: Dictionary, tune: Dictionary, easy: bool, hits := []) -> int:
	var shift := 0
	var top := []
	var all := tune.values()
	easy = easy or inst.keyed and all.any(func(p): return not range(p % 12, 128, 12).any(inst.can)) # 琴上根本没有这个音，只好换调
	for s in range(-48, 49, 1 if easy else 12):
		var to := all.map(func(p): return p + s)
		var able := to.filter(inst.can).size() # 折回来的音会让旋律走样，先求都弹得出来
		var fit := to.filter(func(p): return p >= inst.home[0] and p <= inst.home[1] and inst.can(p)).size()
		var plain := to.filter(func(p): return p % 12 in Chords.ROOT.values()).size()
		var near := to.filter(func(p): return p >= inst.home[0] and p <= inst.home[0] + 12).size() if easy else 0 # 低把位
		var full := hits.filter(func(h): return inst.find(Chords.up(h[1], s)).size()).size()
		var rank := [full, able, fit, plain, near, int(s % 12 == 0), -absi(s)]
		if rank > top:
			top = rank
			shift = s
	var folded := 0
	for b in tune:
		var p: int = tune[b] + shift
		if not inst.can(p):
			folded += 1
			var near := range(128).filter(inst.can)
			near.sort_custom(func(x, y): return [int((x - p) % 12 != 0), absi(x - p)] < [int((y - p) % 12 != 0), absi(y - p)]) # 先找同名的音，没有就最近的
			p = near[0]
		out.events.append(inst.single(b, p))
	if shift % 12:
		out.notes.append("换了调，要跟原曲一起弹就别换")
	elif easy:
		out.notes.append("这个调已经够好按了，没有换")
	if folded:
		out.notes.append("有 %d 个音%s弹不出来，换成了最近的" % [folded, inst.title])
	return shift


## 标题、速度、拍号
static func meta(line: String, out: Dictionary) -> bool:
	var s := line.strip_edges().trim_prefix("{").trim_suffix("}").replace("：", ":")
	if not ":" in s or "|" in s or "[" in s:
		return false
	var k := s.get_slice(":", 0).strip_edges().to_lower()
	var v := s.substr(s.find(":") + 1).strip_edges()
	if k in ["title", "t", "标题", "歌名", "曲名"]:
		out.title = v
	elif k in ["tempo", "bpm", "速度"]:
		out.bpm = clampf(float(v), 30.0, 240.0) if float(v) > 0.0 else out.bpm
	elif k in ["time", "拍号", "拍子"]:
		out.meter = clampi(int(v), 2, 6) if int(v) > 0 else out.meter
	else: # 其他说明行（调、作者…）直接忽略；普通歌词里的冒号不算
		return k in ["key", "artist", "st", "subtitle", "capo", "composer", "c", "comment", "调", "原调", "作词", "作曲", "演唱", "词", "曲", "编配", "变调夹"]
	return true


static func chord_row(line: String) -> bool:
	var n := 0
	for tok in line.replace("|", " ").split(" ", false):
		if tok in ["%", "-", "/", "x2", "X2"]:
			continue
		if Chords.simple(tok).is_empty():
			return false
		n += 1
	return n > 0


## 和弦行叠在歌词行上：按显示宽度对齐（汉字占两格），变成 [C]歌词 的写法
static func over(chords: String, words: String) -> String:
	var at := []
	var i := 0
	while i < chords.length():
		if chords[i] in [" ", "|"]:
			i += 1
			continue
		var j := i
		while j < chords.length() and not chords[j] in [" ", "|"]:
			j += 1
		at.append([i, chords.substr(i, j - i)])
		i = j
	var out := ""
	var col := 0
	for ch in words:
		while at.size() and at[0][0] <= col:
			out += "[%s]" % at.pop_front()[1]
		out += ch
		col += 2 if ch.unicode_at(0) > 0x2E80 else 1
	for a in at:
		out += "[%s]" % a[1]
	return out


func add_line(out: Dictionary, spans: Array, line: String, b: float, per: int, no: int) -> float:
	# 拆成 [和弦, 后面的歌词] 段
	var parts := []
	var chord := ""
	var words := ""
	var i := 0
	while i < line.length():
		var close := line.find("]", i)
		if line[i] == "[" and close > 0:
			parts.append([chord, words])
			var name := line.substr(i + 1, close - i - 1).strip_edges()
			words = ""
			chord = Chords.simple(name)
			if chord.is_empty():
				if name.length() < 8 and not name.is_empty() and name[0] in Chords.ROOT:
					out.notes.append("第 %d 行的和弦「%s」不认识，已跳过" % [no, name])
			elif chord != name and not "%s 按 %s 弹" % [name, chord] in out.notes:
				out.notes.append("%s 按 %s 弹" % [name, chord])
			i = close + 1
		else:
			words += line[i]
			i += 1
	parts.append([chord, words])
	for p in parts:
		var units := syllables(p[1])
		if p[0] == "" and units.is_empty():
			continue
		var name: String = p[0]
		if name == "":
			if spans.is_empty(): # 第一个和弦之前的字，等于弱起，跟着第一个和弦
				for q in parts:
					if q[0] != "":
						name = q[0]
						break
			else:
				name = spans[-1][1]
			if name == "":
				continue # 整行没有和弦、前面也没有，当作说明文字
		var beats := float(per) if per > 0 else maxf(1.0, units.size())
		if p[0] == "":
			beats = minf(beats, maxf(1.0, units.size()))
		spans.append([b, name])
		for u in units.size():
			out.words.append({b = b + u * minf(1.0, beats / units.size()), text = units[u]})
		b += beats
	return b


## 歌词拆字：汉字一个一个，英文按单词，标点丢掉
static func syllables(s: String) -> Array:
	var out := []
	var word := ""
	for ch in s + " ":
		var u := ch.unicode_at(0)
		if u > 0x2E80 and not ch in ["，", "。", "！", "？", "、", "；", "：", "～", "…", "（", "）", "「", "」", "《", "》"]:
			if word:
				out.append(word)
				word = ""
			out.append(ch)
		elif ch in [" ", "|", "-", "，", "。", "！", "？", "、", "；", "：", "～", "…", "（", "）", "「", "」", "《", "》"]:
			if word:
				out.append(word)
				word = ""
		else:
			word += ch
	return out


## "A|--0--3--|" → [弦名, 内容]；不是四线谱、六线谱返回空
static func tab_row(line: String) -> Array:
	var s := line.strip_edges()
	if s.length() < 4 or not s[0].to_upper() in ["A", "E", "C", "G", "B", "D"] or not s[1] in ["|", ":", "-"]:
		return []
	var body := s.substr(1).trim_prefix(":")
	for ch in body:
		if not ch in "0123456789-|hpsbrt/\\~xX()<>*=^ .:":
			return []
	return [s[0].to_upper(), body]


## 是这件乐器自己的线谱就照弹；别的乐器的，三个音以上凑得成和弦的放进 hits，其余每下只留最高音放进 tune
func add_tab(out: Dictionary, rows: Array, b: float, tune: Dictionary, hits: Array, kind: String) -> float:
	var wide := 0
	for r in rows:
		wide = maxi(wide, r[1].length())
	# 按小节线切段，每段等于一小节，段内按位置折算成拍（对齐到半拍的一半）
	var bars := [0]
	for c in wide:
		if rows[0][1].length() > c and rows[0][1][c] == "|":
			bars.append(c + 1)
	bars.append(wide)
	for k in bars.size() - 1:
		var c0: int = bars[k]
		var c1: int = bars[k + 1]
		if c1 - c0 < 3:
			continue
		var span := c1 - c0 - (1 if rows[0][1].substr(c1 - 1, 1) == "|" else 0)
		var lead := 0 # 有的谱子小节线后面先空一格
		if span % 2 == 1 and not rows.any(func(r): return r[1].substr(c0, 1).is_valid_int()):
			lead = 1
		var found := [] # [第几列, {第几行: 品}]
		var c := c0
		while c < c1:
			var got := {}
			var step := 1
			for i in rows.size():
				var s: String = rows[i][1]
				if c < s.length() and s[c].is_valid_int():
					var two: bool = c + 1 < s.length() and s[c + 1].is_valid_int()
					got[i] = int(s.substr(c, 2 if two else 1))
					step = maxi(step, 2 if two else 1)
			if got:
				found.append([c, got])
			c += step
		var beats: int = out.meter
		if found.size() > beats * 4: # 一小节塞不下，是没画小节线的谱，按每下半拍算
			beats = ceili(found.size() / 2.0 / beats) * beats
		for f in found:
			var at := b + maxf(0.0, snappedf(float(f[0] - c0 - lead) / maxi(1, span - lead) * beats, 0.25))
			if kind != inst.tab:
				var ps: Array = f[1].keys().map(func(i): return TABS[kind][i] + f[1][i])
				var name := Chords.named(ps) if ps.size() > 2 else ""
				if name:
					hits.append([at, name])
				else:
					while tune.has(at):
						at += 0.25
					tune[at] = ps.max()
				continue
			var fr: Array = inst.none()
			for i in f[1]:
				fr[rows.size() - 1 - i] = f[1][i]
			var fg := Chords.assign(fr)
			if inst.is_single(fr):
				fg = range(fr.size()).map(func(i): return inst.finger(i, fr[i]) if fr[i] > 0 else 0)
			var ps: Array = inst.pitches(fr).filter(func(p): return p >= 0)
			out.events.append({b = at, name = Chords.named(ps) if ps.size() > 2 else "", frets = fr, fingers = fg}) # 一起弹的凑得成和弦就叫和弦名，不然画面上只写得出一根弦
		b += beats
	return b


# ---------- 简谱 ----------

## 整行都是简谱：只有 0–7 和简谱记号，至少三个音
static func jianpu(line: String) -> bool:
	return RegEx.create_from_string("^[\\s0-7i|:_.·,，'’‘˙°\\x{307}\\x{323}()（）\\[\\]【】#b♯♭~—－-]+$").search(line) != null and RegEx.create_from_string("[1-7i]").search_all(line).size() > 2


## 1' 高八度，5, 低八度（一段高低音可以写成【12】、(56)）；5_ 半拍，5. 加一半，5 - 两拍，0 不弹。
## same：琴键上刻的就是简谱数字，不管 1 等于什么，谱上写几就弹几
static func add_jianpu(out: Dictionary, lines: PackedStringArray, tune: Dictionary, same: bool) -> float:
	var b := 0.0
	var d := 0.0 # 眼前这个音多长
	var one := 60
	var starts := [] # 上一行每个音在第几拍，等着配歌词
	for line in lines:
		var key := pick(line, "1\\s*[=＝]\\s*([A-G][#b♯♭]?|[#b♯♭][A-G])")
		if key:
			var up: int = Chords.spell(key if key[0] in Chords.ROOT else key[1] + key[0])[0]
			if not same:
				one = 60 + up
			elif up:
				out.notes.append("原曲是 %s 调，琴是 C 调，跟着原曲弹会对不上" % key)
			head(line, out)
		elif jianpu(line):
			starts = []
			var octave := 0
			var half := 0 # 升降号
			for ch in line.replace("i", "1'"):
				if ch.is_valid_int():
					b += d
					d = 1.0
					if ch != "0":
						tune[b] = one + [0, 2, 4, 5, 7, 9, 11][int(ch) - 1] + half + octave * 12
						starts.append(b)
					half = 0
				elif ch in "【[）)":
					octave += 1
				elif ch in "】]（(":
					octave -= 1
				elif ch in "#♯":
					half = 1
				elif ch in "b♭":
					half = -1
				elif ch in "-—－":
					d += 1.0
				elif ch == "_":
					d *= 0.5
				elif ch in ".·":
					d *= 1.5
				elif tune.has(b) and ch in "'’‘˙°\u0307":
					tune[b] += 12
				elif tune.has(b) and ch in ",，\u0323":
					tune[b] -= 12
		elif starts:
			var words := syllables(line)
			for i in mini(words.size(), starts.size()):
				out.words.append({b = starts[i], text = words[i]})
			if words:
				starts = [] # 第二段歌词不管
	return ceilf(b + d)


static func pick(line: String, pattern: String) -> String:
	var m := RegEx.create_from_string(pattern).search(line)
	return m.get_string(1) if m else ""


## 谱头那行里的拍号和速度，比如「1=C 4/4 ♩=72」。找到了返回 true
static func head(line: String, out: Dictionary) -> bool:
	var beat := pick(line, "\\b([2-6])/[48]")
	var pace := pick(line, "(?i)(?:=|bpm|速度)\\s*[:：=]?\\s*(\\d{2,3})")
	if beat:
		out.meter = int(beat)
	if pace:
		out.bpm = clampf(float(pace), 30.0, 240.0)
	return beat != "" or pace != ""


# ---------- 导入图片 ----------

## 把识图得到的词 [文字, 左, 上, 宽, 高] 按位置拼回文字谱：和弦夹进下面那行歌词里。没有和弦就返回空
static func from_ocr(words: Array) -> String:
	words = words.duplicate()
	words.sort_custom(func(a, b): return a[1] < b[1])
	var rows := []
	for w in words: # 从左到右，接到高度最接近的那一行后面。只和这行最右边的词比，图歪一点也不会串行
		var best = null
		var near: float = w[4] * 0.6
		for r in rows:
			var d := absf(r[-1][2] + r[-1][4] / 2.0 - w[2] - w[4] / 2.0)
			if d < near:
				near = d
				best = r
		if best:
			best.append(w)
		else:
			rows.append([w])
	rows.sort_custom(func(a, b): return a[0][2] < b[0][2])
	var out := []
	var top := {title = "", size = 0.0, meter = 0, bpm = 0.0}
	var chords := []
	for r in rows:
		var line := " ".join(r.map(func(w): return w[0]))
		var names: Array = r.map(func(w): return [w[0].replace("＃", "#").lstrip("|(（").rstrip("|)）,.，。"), w[1]])
		for n in names:
			if n[0].begins_with("c"): # 大小写长得一样，只有 C 会认错
				n[0] = "C" + n[0].substr(1)
		names = names.filter(func(n): return n[0] != "")
		if names.size() and names.all(func(n): return Chords.simple(n[0]) != ""):
			if chords: # 连着两行和弦，上一行是没有歌词的间奏
				out.append(" ".join(chords.map(func(n): return n[0])))
			chords = names
			continue
		if out.is_empty() and chords.is_empty(): # 第一行和弦之前：字最大的是歌名，再找拍号和速度
			if not head(line, top) and r[0][4] > top.size and not ("：" in line or ":" in line):
				top.size = r[0][4]
				top.title = line
			continue
		if not RegEx.create_from_string("[A-Za-z\\x{2E80}-\\x{FFEF}]").search(line.remove_chars("xX×TAB")): # 夹在中间的简谱数字、页码、六线谱上的 ×
			continue
		var text := ""
		for w in r:
			if text and w[0].unicode_at(0) < 0x2E80:
				text += " "
			for i in w[0].length():
				while chords and chords[0][1] <= w[1] + w[3] * (i + 0.7) / w[0].length():
					text += "[%s]" % chords.pop_front()[0]
				text += w[0][i]
		for n in chords:
			text += "[%s]" % n[0]
		chords = []
		out.append(text)
	if chords:
		out.append(" ".join(chords.map(func(n): return n[0])))
	if not out.any(func(l): return "[" in l or chord_row(l)):
		return ""
	return ("歌名：%s\n" % top.title if top.title else "") + ("拍号：%d\n" % top.meter if top.meter else "") + ("速度：%d\n" % top.bpm if top.bpm else "") + "\n" + "\n".join(out)


# ---------- 导入 MIDI ----------

## 取最像主旋律的一轨，每个时刻留最高音，移到这件乐器弹得到的音区
func from_midi(d: PackedByteArray, title := "MIDI", easy := false) -> Dictionary:
	var out := blank(title, 90, 4)
	if d.size() < 14 or d.slice(0, 4).get_string_from_ascii() != "MThd":
		out.notes.append("这不是 MIDI 文件")
		return out
	var be := func(o: int, n: int) -> int:
		var v := 0
		for i in n:
			v = v << 8 | d[o + i]
		return v
	var div: int = be.call(12, 2)
	if div & 0x8000:
		out.notes.append("这个 MIDI 用的是 SMPTE 时间码，暂不支持")
		return out
	var o: int = 8 + be.call(4, 4)
	var tracks := []
	var tempo := false
	while o + 8 <= d.size():
		var stop: int = mini(o + 8 + be.call(o + 4, 4), d.size())
		var is_track := d.slice(o, o + 4).get_string_from_ascii() == "MTrk"
		o += 8
		var t := 0
		var status := 0
		var got := []
		while is_track and o < stop:
			var v := 0
			while o < stop: # 变长时间差
				v = v << 7 | d[o] & 0x7F
				o += 1
				if d[o - 1] < 0x80:
					break
			t += v
			if o >= stop:
				break
			if d[o] & 0x80:
				status = d[o]
				o += 1
			if status == 0xFF or status == 0xF0 or status == 0xF7:
				var kind := 0
				if status == 0xFF:
					kind = d[o]
					o += 1
				var n := 0
				while o < stop:
					n = n << 7 | d[o] & 0x7F
					o += 1
					if d[o - 1] < 0x80:
						break
				if kind == 0x51 and n == 3 and not tempo:
					out.bpm = clampf(6e7 / maxi(1, be.call(o, 3)), 30.0, 240.0)
					tempo = true
				elif kind == 0x58 and n >= 2:
					out.meter = clampi(d[o], 2, 6)
				o += n
			else:
				var kind := status >> 4
				if kind == 9 and o + 1 < stop and d[o + 1] > 0 and status & 15 != 9: # 9 通道是鼓
					got.append([t, d[o]])
				o += 1 if kind in [12, 13] else 2
		if got.size():
			tracks.append(got)
		o = stop
	if tracks.is_empty():
		out.notes.append("这个 MIDI 里没有音符")
		return out
	var score := func(tr: Array) -> float: # 音多、偏高、少和弦的，多半是主旋律
		var at := {}
		var sum := 0.0
		for n in tr:
			at[n[0]] = true
			sum += n[1]
		return minf(at.size(), 200) * 0.2 + sum / tr.size() * 0.6 + 25.0 * at.size() / tr.size()
	var best: Array = tracks.reduce(func(a, b): return b if score.call(b) > score.call(a) else a)
	var tune := {}
	var start: float = floorf(snappedf(float(best[0][0]) / div, 0.25) / out.meter) * out.meter
	for n in best:
		var b := snappedf(float(n[0]) / div, 0.25) - start
		tune[b] = maxi(tune.get(b, 0), n[1])
	if tracks.size() > 1:
		out.notes.append("有 %d 个声部，选了最像主旋律的一个" % tracks.size())
	place(out, tune, easy)
	out.events.sort_custom(func(x, y): return x.b < y.b)
	out.end = ceilf(out.events[-1].b + 1.0)
	return out
