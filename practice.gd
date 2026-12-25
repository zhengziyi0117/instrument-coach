extends Control
## 一次练习：谱子往左走，下面琴颈上标着手指放哪，听到你弹的声音后逐根弦给反馈。
## 等我弹：弹对才往下走；跟节奏：谱子自己走，还看早晚。

signal finished(stats: Dictionary)

const INK := Color("2b1d14")
const PAPER := Color("fbf0dc")
const GOOD := Color("2b9a5a")
const BAD := Color("d43f2d")
const SOSO := Color("d98e0b")
const HUE := [Color.WHITE, Color("f2649b"), Color("2f8fe8"), Color("f2b632"), Color("a15ae0"), Color("35b3a0")] ## 按手指编号上色
static var WHO := "Godot" if OS.has_feature("editor") else "乐器陪练" ## 麦克风权限记在谁名下：打包前是 Godot，打包后是自己
const HIT := 330.0 ## 判定线 x
const PX := 92.0 ## 每拍宽度

var ear: Node
var inst: Node3D ## 手上这件乐器
var cam: Camera3D
var font: Font
var bold: Font

var song := {}
var follow := false ## true 跟节奏，false 等我弹
var speed := 0.8
var demo := false
var virtual := false
var on := false

var b := 0.0
var idx := 0
var marks := [] ## 每个音的结果："" 未弹 / good / fixed 改对的 / early / late / wrong / miss
var fingers := [] ## 虚拟琴上现在按着的品格
var stats := {}
var note := {text = "", tip = "", col = INK}
var lamps := []
var order := [] ## 谱子从下往上每行是第几位：弦按编号，键按音高（拇指琴从左到右不是从低到高）
var span := [0, 0] ## 只画第几行到第几行
var _tries := 0
var _since := 0.0 ## 从上一个音弹对到现在的秒数
var _hush := 0.0 ## 自己放声音时，不听
var _clock := 0.0
var _flash := 0.0
var _over := false


func open(s: Dictionary) -> void:
	song = s
	# 键乐器有几十个键，全画进来会挤成一团，只留这首用到的那一段
	order = range(inst.open.size())
	if inst.keyed:
		order.sort_custom(func(i, k): return inst.open[i] < inst.open[k])
	var used := range(order.size()).filter(func(k): return not inst.keyed or s.events.any(func(e): return e.frets[order[k]] >= 0))
	span = [used[0], used[-1]]
	restart()
	on = true
	visible = true


func restart() -> void:
	idx = 0
	marks = []
	marks.resize(song.events.size())
	marks.fill("")
	b = -float(song.meter) if follow or demo else song.events[0].b
	stats = {chords = {}, slips = {}, swaps = {}, tries = 0}
	fingers = inst.none() if inst.keyed else inst.none().map(func(_v): return 0)
	_tries = 0
	_since = 0.0
	_over = false
	lamps = inst.none().map(func(_v): return "")
	prompt()


func close() -> void:
	on = false
	visible = false


## 没弹之前：告诉他手放哪
func prompt() -> void:
	if idx >= song.events.size():
		return
	note = {text = inst.how(song.events[idx]), tip = "", col = INK}
	if virtual:
		note.tip = "虚拟琴：单音直接点那个键；和弦先点亮每个键，再按空格。回车可以自动弹对" if inst.keyed else "虚拟琴：点指板按弦，空格扫弦；单音直接点要弹的位置。回车可以自动弹对"
		if song.events.all(func(e): return inst.is_single(e.frets)): # 全是单音，用不着说和弦怎么弹
			note.tip = "虚拟琴：点圆圈标的位置就会响。回车可以自动弹对"
	elif not follow:
		note.tip = "弹对了会自动往下走，不用着急"


# ---------- 听到声音 ----------

func heard(hit: Dictionary) -> void:
	if not on or demo or _over or _clock < _hush or hit.peaks.top < 0.0012:
		return
	var k := idx
	var off := 0.0
	if follow:
		# 找离这一下最近、还没判过的音
		var at: float = b - hit.ago * speed * song.bpm / 60.0
		k = -1
		for i in song.events.size():
			if marks[i] == "" and absf(song.events[i].b - at) < (absf(song.events[k].b - at) if k >= 0 else 0.45):
				k = i
		if k < 0:
			return
		off = (at - song.events[k].b) * 60.0 / (song.bpm * speed)
	elif k >= song.events.size():
		return
	var e: Dictionary = song.events[k]
	var j: Dictionary = ear.judge(hit, e.frets)
	if not inst.is_single(e.frets): # 慢慢扫过去会听成两三下，后面的不算
		_hush = maxf(_hush, _clock + 0.25)
	stats.tries += 1
	var name: String = inst.label(e)
	if not stats.chords.has(name):
		stats.chords[name] = [0, 0]
	stats.chords[name][1] += 1
	for i in lamps.size():
		var s: Dictionary = j.strings[i]
		lamps[i] = s.state
		var at := i
		if inst.keyed and s.state == "wrong": # 亮真按下去的那个键
			at = inst.open.find(inst.open[i] + s.fret)
		if s.state != "off" and at >= 0:
			inst.shine(at, GOOD if s.state == "good" else (SOSO if s.state in ["weak", "more"] else BAD))
		if s.state in ["open", "wrong"] and e.frets[i] > 0 or inst.keyed and s.state in ["wrong", "weak"]:
			var key: String = "%s 和弦的 %s" % [name, inst.names[i]] if e.name else name
			stats.slips[key] = stats.slips.get(key, 0) + 1
	if j.also >= 0:
		inst.shine(j.also, SOSO if j.ok else BAD)
	_flash = 1.0
	if j.ok:
		stats.chords[name][0] += 1
	if follow:
		marks[k] = "wrong" if not j.ok else ("early" if off < -0.13 else ("late" if off > 0.13 else "good"))
		note = reply(j, e, marks[k])
		return
	if not j.ok:
		_tries += 1
		note = reply(j, e, "wrong")
		return
	marks[k] = "good" if _tries == 0 else "fixed"
	if k > 0 and inst.label(song.events[k - 1]) != name:
		var pair: String = inst.label(song.events[k - 1]) + " → " + name
		stats.swaps[pair] = maxf(stats.swaps.get(pair, 0.0), _since)
	note = reply(j, e, marks[k])
	_tries = 0
	_since = 0.0
	idx += 1


## 把判定说成人话：先说最要紧的一条，再给怎么改
func reply(j: Dictionary, e: Dictionary, mark: String) -> Dictionary:
	if j.ok:
		var out := {text = ["对了", "漂亮", "就是这个声音", "很好"][stats.tries % 4], tip = "", col = GOOD}
		if mark == "early":
			out = {text = "弹对了，早了一点", tip = "等圆圈碰到竖线再弹", col = SOSO}
		elif mark == "late":
			out = {text = "弹对了，晚了一点", tip = "手提前抬起来准备", col = SOSO}
		for i in lamps.size():
			if j.strings[i].state == "weak":
				out.tip = "%s有点闷，看看是不是被旁边的手指碰到了" % inst.names[i]
			elif j.strings[i].state == "more":
				out.tip = "%s不用弹，扫弦时让过它" % inst.names[i]
		if j.also >= 0:
			out.tip = "不过 %s 也响了，这里只弹一个键" % inst.names[j.also]
		if out.tip == "" and idx + 1 < song.events.size() and not follow:
			var next: Dictionary = song.events[idx + 1]
			var name: String = inst.label(next)
			var way: String = inst.how(next)
			out.tip = ("下一个" if next.frets != e.frets else "继续弹") + ("：" if name in way else " %s：" % name) + way
		return out
	var out := {text = "再试一次", tip = "", col = BAD}
	if j.also >= 0:
		out.text = "多碰到 %s 了" % inst.names[j.also]
		out.tip = inst.how(e)
	elif j.heard and j.heard != e.name:
		out.text = "听起来像 %s，这里要弹 %s" % [j.heard, inst.label(e)]
		out.tip = inst.how(e)
	else:
		for i in range(lamps.size() - 1, -1, -1):
			var s: Dictionary = j.strings[i]
			var said: Array = inst.slip(e, i, s)
			if said:
				out.text = said[0]
				out.tip = said[1]
				break
	if out.text == "再试一次":
		var dull := range(lamps.size()).filter(func(i): return j.strings[i].state == "weak").map(func(i): return inst.names[i])
		if dull:
			out.text = "和 ".join(dull) + "没响出来"
		out.tip = "慢一点，一个一个弹着听，哪个闷就调整哪根手指"
	if _tries >= 3:
		out.tip = "点上面的「听一下」对照正确的声音，或者一个音一个音慢慢弹"
	return out


## 放一遍正确的声音，期间不判定
func play_right() -> void:
	if idx < song.events.size():
		_hush = _clock + 2.2
		inst.strum(song.events[idx].frets)


# ---------- 每帧 ----------

func _process(delta: float) -> void:
	if on:
		step(minf(delta, 0.1))
		queue_redraw()


func step(delta: float) -> void:
	_clock += delta
	_since += delta
	_flash = maxf(0.0, _flash - delta * 1.6)
	var n: int = song.events.size()
	if follow or demo:
		var was := b
		b += delta * speed * song.bpm / 60.0
		if floorf(b) != floorf(was) and b < -0.5: # 只在预备拍出声，正式开始后不响，免得被麦克风听进去
			inst.tick()
		while idx < n and song.events[idx].b <= b:
			if demo:
				inst.strum(song.events[idx].frets)
				note = {text = inst.label(song.events[idx]), tip = inst.how(song.events[idx]), col = INK}
			idx += 1
		if not demo: # 声音要弹完 0.3 秒左右（低音乐器 0.5 秒）才判得出来，过了这段还没有就算漏掉
			for i in idx:
				if marks[i] == "" and b - song.events[i].b > 0.45 + (0.18 + inst.window / 12000.0) * speed * song.bpm / 60.0:
					marks[i] = "miss"
					note = {text = "漏了一下，没关系，接着来", tip = "跟不上就把速度调慢", col = SOSO}
	elif idx < n:
		b = lerpf(b, song.events[idx].b, 1.0 - exp(-delta * 9.0))
	var last: float = song.events[-1].b
	if not _over and ((follow or demo) and b > last + 1.8 or not (follow or demo) and idx >= n):
		_over = true
		if demo:
			demo = false
			restart()
		else:
			await get_tree().create_timer(0.9).timeout
			if on and _over:
				finished.emit(result())


## 汇总成绩和最值得练的地方
func result() -> Dictionary:
	var good := marks.count("good")
	var near := marks.count("fixed") + marks.count("early") + marks.count("late")
	var out := {score = roundi(100.0 * (good + near * 0.6) / maxi(1, marks.size())), chords = stats.chords, advice = "", drill = []}
	var slip := ""
	for k in stats.slips:
		if slip == "" or stats.slips[k] > stats.slips[slip]:
			slip = k
	var swap := ""
	for k in stats.swaps:
		if swap == "" or stats.swaps[k] > stats.swaps[swap]:
			swap = k
	if slip and stats.slips[slip] >= 2:
		out.advice = "%s 有 %d 次没按好。单独弹它，听清楚了再连起来。" % [slip, stats.slips[slip]]
	elif swap and stats.swaps[swap] > 2.5 and inst.keyed:
		out.advice = "%s 换得最慢，用了 %.1f 秒。先不出声，只练眼睛和手找到下一个键。" % [swap, stats.swaps[swap]]
	elif swap and stats.swaps[swap] > 2.5:
		out.advice = "%s 换得最慢，用了 %.1f 秒。先不出声，只练手指来回放。" % [swap, stats.swaps[swap]]
	elif out.score >= 90:
		out.advice = "很稳。试试「跟节奏」，或者把速度调快一点。" if not follow else "很稳，把速度再调快一点试试。"
	else:
		out.advice = "再来一遍，这次只求每个音都响清楚，慢没关系。"
	if swap and Array(swap.split(" → ")).all(func(n): return not inst.find(n).is_empty()): # 单音没法单独练来回换
		out.drill = [swap.get_slice(" → ", 0), swap.get_slice(" → ", 1)]
	return out


# ---------- 虚拟琴 ----------

func at_fret(i: int, f: int) -> Vector2:
	return cam.unproject_position(inst.to_global(inst.spot(i, f)))


## 屏幕上这一点是 [第几位, 第几格]，点空了返回空
func under(at: Vector2) -> Array:
	var best: Array = inst.touch(cam.project_ray_origin(at), cam.project_ray_normal(at))
	if best:
		return best
	var far := 60.0
	for i in inst.open.size():
		for f in (1 if inst.keyed else inst.top_fret + 1):
			var d: float = at_fret(i, f).distance_to(at)
			if d < far:
				far = d
				best = [i, f]
	return best


func _gui_input(ev: InputEvent) -> void:
	if not (virtual and ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT and ev.position.y > 380):
		return
	var best := under(ev.position)
	if best.is_empty():
		return
	if idx < song.events.size() and inst.is_single(song.events[idx].frets):
		var fr: Array = inst.none()
		fr[best[0]] = best[1]
		play(fr)
	else:
		fingers[best[0]] = (-1 if inst.keyed else 0) if fingers[best[0]] == best[1] else best[1]


func _unhandled_key_input(ev: InputEvent) -> void:
	if not (on and virtual and ev.pressed and not ev.echo):
		return
	if ev.keycode == KEY_SPACE:
		var fr := fingers.duplicate()
		if not inst.keyed and idx < song.events.size(): # 这个和弦里不弹的弦，替他跳过
			for i in fr.size():
				if song.events[idx].frets[i] < 0:
					fr[i] = -1
		if fr.any(func(f): return f >= 0):
			play(fr)
	elif ev.keycode in [KEY_ENTER, KEY_KP_ENTER] and idx < song.events.size():
		var fr: Array = song.events[idx].frets
		if not inst.is_single(fr):
			fingers = fr.duplicate() if inst.keyed else fr.map(func(f): return maxi(f, 0))
		play(fr)


func play(fr: Array) -> void:
	ear.strum(fr)
	inst.strum(fr)


# ---------- 画 ----------

func say(p: Vector2, s: String, size: int, col: Color, align := 0, f: Font = null) -> void:
	f = f if f else font
	var w := f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	draw_string(f, p - Vector2(w * align * 0.5, 0), s, HORIZONTAL_ALIGNMENT_LEFT, -1, size, col)


func pill(r: Rect2, col: Color, rad := 14) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = col
	s.set_corner_radius_all(rad)
	draw_style_box(s, r)


func _draw() -> void:
	if song.is_empty():
		return
	draw_rect(Rect2(0, 0, 1280, 376), PAPER)
	lane()
	callout()
	feedback()
	neck()


func lane() -> void:
	var tab: bool = inst.keyed or song.events.any(func(e): return inst.is_single(e.frets)) # 有单音就画线谱
	draw_rect(Rect2(252, 74, 1028, 210), Color(1, 1, 1, 0.55))
	var n: int = inst.open.size()
	var low := 200.0 if n < 5 else 212.0
	var gap := minf(30.0, (low - 110.0) / maxi(1, span[1] - span[0])) # 最粗的弦（最低的键）在最下，和低头看琴一致
	var ball := 15.0 if inst.keyed else clampf(gap * 0.5 + 1.0, 10.0, 15.0)
	if tab and not inst.keyed:
		for i in n:
			var y := low - i * gap
			draw_line(Vector2(252, y), Vector2(1280, y), Color(INK, 0.35), 1.5)
	for m in range(0, int(song.end) + song.meter, song.meter):
		var x := HIT + (m - b) * PX - PX * 0.5
		if x > 252 and x < 1290:
			draw_line(Vector2(x, 100), Vector2(x, 218), Color(INK, 0.22), 2.0)
	draw_line(Vector2(HIT, 100 if tab else 132), Vector2(HIT, 222), Color(BAD, 0.75), 3.0)
	if (follow or demo) and b < 0.0:
		say(Vector2(HIT + 26, 176), str(ceili(-b)), 60, Color(INK, 0.5), 0, bold)
	for i in song.events.size():
		var e: Dictionary = song.events[i]
		var x: float = HIT + (e.b - b) * PX
		if x < 240 or x > 1320:
			continue
		var mark: String = marks[i]
		var now: bool = i == idx and not follow and not demo
		var col: Color = {"": INK, "good": GOOD, "fixed": GOOD, "early": SOSO, "late": SOSO, "wrong": BAD, "miss": Color(INK, 0.35)}[mark]
		var y := 160.0
		if tab:
			if e.name and (i == 0 or song.events[i - 1].name != e.name):
				say(Vector2(x, 89), e.name, 18, INK, 1, bold)
			var last := 999.0
			for k in range(span[0], span[1] + 1):
				var s: int = order[k]
				if e.frets[s] >= 0:
					y = low - (k - span[0]) * gap
					if last - y < ball * 1.4: # 两个键挨得近，上面那个往右错开，和五线谱一样，不然盖住字
						last = 999.0
						x += ball * 1.8
					else:
						last = y
						x = HIT + (e.b - b) * PX
					draw_circle(Vector2(x, y), ball + 2.0 if now else ball, col)
					say(Vector2(x, y + ball * 0.47), inst.tones[s] if inst.keyed else str(e.frets[s]), int(ball * (1.05 if inst.keyed else 1.33)), PAPER, 1, bold)
		else:
			if now:
				draw_circle(Vector2(x, y), 27 + 2.0 * sin(_clock * 5.0), Color(BAD, 0.22))
			draw_circle(Vector2(x, y), 21, col if mark != "" or now else Color(INK, 0.16))
			var ac := PAPER if mark != "" or now else INK
			if mark in ["wrong", "miss"]:
				draw_line(Vector2(x - 7, y - 7), Vector2(x + 7, y + 7), ac, 3.5)
				draw_line(Vector2(x + 7, y - 7), Vector2(x - 7, y + 7), ac, 3.5)
			elif mark != "":
				draw_polyline(PackedVector2Array([Vector2(x - 8, y), Vector2(x - 2, y + 7), Vector2(x + 9, y - 7)]), ac, 3.5)
			else: # 下扫箭头
				draw_line(Vector2(x, y - 11), Vector2(x, y + 5), ac, 3.5)
				draw_colored_polygon(PackedVector2Array([Vector2(x - 7, y + 2), Vector2(x + 7, y + 2), Vector2(x, y + 12)]), ac)
			if i == 0 or song.events[i - 1].name != e.name:
				say(Vector2(x, 122), e.name, 30, INK, 1, bold)
	for w in song.words:
		var x: float = HIT + (w.b - b) * PX
		if x > 240 and x < 1320:
			say(Vector2(x, 256), w.text, 27, Color(INK, 0.45 if w.b < b - 0.4 else 1.0), 1)


func callout() -> void:
	draw_rect(Rect2(0, 60, 252, 226), PAPER)
	if idx >= song.events.size() and not demo:
		return
	var e: Dictionary = song.events[clampi(idx - (1 if (demo or follow) and b >= 0.0 else 0), 0, song.events.size() - 1)]
	say(Vector2(34, 112), "现在弹", 18, Color(INK, 0.65))
	if ear.use_mic: # 音量条：看得见它在听
		pill(Rect2(112, 101, 110, 10), Color(INK, 0.12), 5)
		pill(Rect2(112, 101, maxf(10.0, 110 * ear.level), 10), GOOD, 5)
	say(Vector2(1182, 42), "%d%%" % roundi(speed * 100), 18, INK, 1)
	if e.name:
		var big := 76 if e.name.length() < 4 else 50
		say(Vector2(32, 190), e.name, big, INK, 0, bold)
		say(Vector2(40 + bold.get_string_size(e.name, HORIZONTAL_ALIGNMENT_LEFT, -1, big).x, 190), "根音" if inst.is_single(e.frets) else "和弦", 20, Color(INK, 0.75)) # 不写清楚会和「3 弦 C」这种弦名搞混
	elif not inst.keyed and not inst.is_single(e.frets): # 线谱里几根弦一起弹，但凑不成和弦
		say(Vector2(32, 164), "%d 根弦" % e.frets.filter(func(f): return f >= 0).size(), 40, INK, 0, bold)
		say(Vector2(32, 208), "一起弹", 34, INK, 0, bold)
	else:
		for i in e.frets.size():
			if e.frets[i] >= 0:
				if inst.keyed:
					say(Vector2(32, 190), inst.tones[i], 76, INK, 0, bold)
					break
				say(Vector2(32, 164), inst.names[i], 40, INK, 0, bold)
				say(Vector2(32, 208), "空弦" if e.frets[i] == 0 else "第 %d 格" % e.frets[i], 34, INK, 0, bold)
				break
	var next := {}
	for i in range(idx, song.events.size()):
		if song.events[i].frets != e.frets:
			next = song.events[i]
			break
	if next:
		say(Vector2(34, 254), "接下来 " + inst.label(next), 19, Color(INK, 0.75))


func feedback() -> void:
	if ear.use_mic and ear.deaf > 1.5:
		note = {text = "没收到麦克风的声音", tip = "系统设置 › 隐私与安全性 › 麦克风，允许 %s，然后重开。也可以返回首页改用虚拟琴" % WHO, col = BAD}
	var c: Color = note.col
	pill(Rect2(28, 296, 1224, 66), Color(c, 0.13 + 0.12 * _flash) if c != INK else Color(INK, 0.07))
	var two: bool = note.tip != ""
	var wide := bold.get_string_size(note.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 25).x
	say(Vector2(52, 325 if two else 338), note.text, mini(25, int(25 * 1180 / maxf(wide, 1.0))), c.darkened(0.15), 0, bold) # 六根弦的指法说起来长，放不下就缩小
	if two:
		say(Vector2(52, 351), note.tip, 17, Color(INK, 0.85))


func neck() -> void:
	var e: Dictionary = song.events[clampi(idx - (1 if (demo or follow) and b >= 0.0 else 0), 0, song.events.size() - 1)]
	var hands: bool = inst.fingers.size() > 3 # 只分左右手的，看颜色就够了；圈里再写 1、2 会当成音名
	for i in (0 if inst.keyed else lamps.size()):
		var y := at_fret(i, 0).y
		var col: Color = {"good": GOOD, "weak": SOSO, "more": SOSO, "open": BAD, "wrong": BAD}.get(lamps[i], Color(1, 1, 1, 0.25)) if _flash > 0.0 else Color(1, 1, 1, 0.25)
		pill(Rect2(10, y - 15, 92, 30), Color(0.10, 0.06, 0.04, 0.72), 15)
		draw_circle(Vector2(26, y), 8, col)
		say(Vector2(44, y + 6), "%s %s" % [inst.names[i], inst.tones[i]], 18, PAPER)
	for f in range(1, 1 if inst.keyed else inst.top_fret + 1):
		var x := at_fret(1, f).x
		if x < 1270:
			say(Vector2(x, 706), "第 %d 格" % f if f <= 3 else str(f), 16, Color(PAPER, 0.85), 1)
	var big := 24.0 if inst.keyed else minf(24.0, at_fret(0, 1).distance_to(at_fret(1, 1)) * 0.55) # 弦挨得近时圆圈画小点
	# 跟节奏时提前一拍亮出下一个和弦的位置
	if (follow or demo) and idx < song.events.size() and song.events[idx].frets != e.frets:
		var n: Dictionary = song.events[idx]
		for i in n.frets.size():
			if n.frets[i] > 0 or inst.keyed and n.frets[i] == 0:
				draw_arc(at_fret(i, n.frets[i]), big + 1, 0, TAU, 32, Color(HUE[n.fingers[i]], 0.6 + 0.4 * sin(_clock * 9.0)), 4.0)
	if not inst.keyed: # 一根手指横着压几根弦，连成一条
		for f in range(1, inst.fingers.size()):
			var on: Array = range(e.frets.size()).filter(func(i): return e.fingers[i] == f and e.frets[i] > 0)
			if on.size() > 1:
				draw_line(at_fret(on[0], e.frets[on[0]]), at_fret(on[-1], e.frets[on[0]]), Color(HUE[f], 0.55), big)
	for i in e.frets.size():
		var p := at_fret(i, maxi(e.frets[i], 0))
		if e.frets[i] > 0 or inst.keyed and e.frets[i] == 0:
			draw_circle(p, big, Color(0, 0, 0, 0.45))
			draw_circle(p, big * 0.9, {"good": GOOD, "wrong": BAD, "weak": SOSO}.get(lamps[i], HUE[e.fingers[i]]) if inst.keyed and _flash > 0.4 else HUE[e.fingers[i]])
			say(p + Vector2(0, big * 0.37), str(e.fingers[i]) if e.fingers[i] and hands else inst.tones[i], int(big * 1.04), INK, 1, bold)
		elif e.frets[i] == 0:
			draw_arc(p, 10, 0, TAU, 24, PAPER, 3.0)
		elif e.name and not inst.keyed and not inst.is_single(e.frets): # 扫和弦时这根弦不弹
			say(p + Vector2(0, 8), "×", 24, PAPER, 1, bold)
	var x := 1262.0
	for f in range(inst.fingers.size() - 1, 0, -1): # 手指颜色说明，只列这首里用到的
		if song.events.any(func(v): return f in v.fingers):
			var w := font.get_string_size(inst.fingers[f], HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x + 16
			pill(Rect2(x - w - 13, 383, w + 21, 26), Color(0.10, 0.06, 0.04, 0.72), 13)
			say(Vector2(x, 402), inst.fingers[f], 16, PAPER, 2)
			x -= w
			draw_circle(Vector2(x, 396), 10, HUE[f])
			if hands:
				say(Vector2(x, 401), str(f), 14, INK, 1, bold)
			x -= 26
	if virtual:
		for i in fingers.size():
			if fingers[i] > 0 or inst.keyed and fingers[i] == 0:
				draw_arc(at_fret(i, fingers[i]), big + 5, 0, TAU, 32, Color.WHITE, 4.0)
