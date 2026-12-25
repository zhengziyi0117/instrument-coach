extends SceneTree
## 识别自检：用真实录音拼出弹对和弹错的声音，看判得准不准。
## godot --headless --path . --quit-after 60 -s test_ear.gd [-- 乐器 种子 低切]   默认 ukulele 1 0
## 低切：模拟听不到低音的麦克风，写 200 就是 200 Hz 以下越低越弱，MacBook 自带的大约是这样

var inst: Node3D
var ear
var rng := RandomNumberGenerator.new()
var bank := {}
var cut := 0.0 ## 模拟笔记本麦克风：这么多 Hz 以下很快就没了
var soft := 1.0 ## 再调轻多少，不插电的贝斯很轻


func _init() -> void:
	run.call_deferred()


## 二阶高通，再调轻
func thin(x: PackedFloat32Array) -> PackedFloat32Array:
	if cut == 0.0:
		return x
	var w := TAU * cut / 48000.0
	var q := sin(w) / sqrt(2.0)
	var x1 := 0.0
	var x2 := 0.0
	var y1 := 0.0
	var y2 := 0.0
	for i in x.size():
		var y := ((1.0 + cos(w)) / 2.0 * (x[i] - 2.0 * x1 + x2) + 2.0 * cos(w) * y1 - (1.0 - q) * y2) / (1.0 + q)
		x2 = x1
		x1 = x[i]
		y2 = y1
		y1 = y
		x[i] = y * soft
	return x


func one(frets: Array, before: Array) -> Dictionary:
	# 随机力度、扫弦快慢、每根弦 ±12 音分的走音、环境噪声，前面还留着上一个和弦的余音
	var got := []
	var cb := func(r): got.append(r)
	ear.struck.connect(cb)
	var x := PackedFloat32Array()
	x.resize(int(48000 * (1.05 + (inst.window - 2048) / 12000.0))) # 窗越长，越晚才判得出来
	var add := func(fr: Array, at: float, g: float, till: float) -> void:
		var d := []
		var gs := []
		for i in fr.size():
			d.append(rng.randf_range(-12, 12))
			gs.append(rng.randf_range(0.55, 1.25))
		var s: PackedFloat32Array = ear.render(fr, false, g, rng.randf_range(0.006, 0.020), d, gs)
		var o := int(at * 48000)
		for i in mini(s.size(), x.size() - o):
			var t := i / 48000.0
			x[o + i] += s[i] * (1.0 if t < till else 0.15 * exp(-(t - till) * 6.0))
	if inst.sustain: # 只有再弹到的键会停，别的一直响着
		add.call(range(frets.size()).map(func(i): return before[i] if frets[i] < 0 else -1), 0.12, 0.8, 9.0)
		before = range(frets.size()).map(func(i): return before[i] if frets[i] >= 0 else -1)
	add.call(before, 0.12, 0.8, 0.5)
	add.call(frets, 0.62, 1.0, 9.0)
	var noise := rng.randf_range(0.0008, 0.004)
	for i in x.size():
		x[i] += rng.randf_range(-noise, noise)
	x = thin(x)
	for i in range(0, x.size(), 800):
		ear.feed(x.slice(i, i + 800))
	ear.struck.disconnect(cb)
	return got[-1] if got.size() == 2 else {hits = got.size()}


func run() -> void:
	var arg := OS.get_cmdline_user_args()
	inst = load("res://%s.gd" % (arg[0] if arg.size() else "ukulele")).new()
	rng.seed = int(arg[1]) if arg.size() > 1 else 1
	cut = float(arg[2]) if arg.size() > 2 else 0.0
	ear = load("res://ear.gd").new()
	ear.offline = true
	ear.use(inst)
	var names := ["C", "F", "G7", "Am", "G", "Em", "Dm", "D", "A", "A7", "D7", "E7", "Bb", "C7", "Cmaj7", "Bm"].filter(func(c): return not inst.find(c).is_empty() and not inst.is_single(inst.find(c).frets))
	var n := {good = [0, 0], calm = [0, 0], lift = [0, 0], where = [0, 0], slip = [0, 0], other = [0, 0], more = [0, 0], note = [0, 0], notebad = [0, 0], onset = [0, 0], slow = [0, 0]}
	var tally := func(k: String, ok: bool) -> void:
		n[k][1] += 1
		n[k][0] += int(ok)
	var misses := []
	for name in names:
		var fr: Array = inst.find(name).frets.duplicate()
		var prev: Array = inst.find(names[rng.randi() % names.size()]).frets
		for rep in 2:
			var h := one(fr, prev)
			tally.call("onset", h.has("peaks"))
			if h.has("peaks"):
				var j: Dictionary = ear.judge(h, fr)
				tally.call("good", j.ok)
				tally.call("calm", j.strings.all(func(v): return v.state != "weak"))
				if not j.ok:
					misses.append("弹对却判错 %s %s" % [name, j])
		for i in fr.size(): # 有一根弦没按实；键乐器是漏按一个键
			if fr[i] == (-1 if inst.keyed else 0) or fr[i] < 0:
				continue
			var bad := fr.duplicate()
			bad[i] = -1 if inst.keyed else 0
			var h := one(bad, prev)
			if h.has("peaks"):
				var j: Dictionary = ear.judge(h, fr)
				tally.call("lift", not j.ok)
				tally.call("where", j.strings[i].state == ("weak" if inst.keyed else "open"))
				if j.ok:
					misses.append("没按实却放过 %s %s" % [name, inst.names[i]])
			if inst.keyed: # 按到旁边的键
				if i + 1 >= fr.size() or fr[i + 1] >= 0:
					continue
				bad[i + 1] = 0
			else:
				bad[i] = fr[i] + 1 # 按偏一格
			h = one(bad, prev)
			if h.has("peaks"):
				tally.call("slip", not ear.judge(h, fr).ok)
		if fr[0] < 0 and not inst.keyed: # 最粗那根不用弹的弦也扫到了：不算弹错，更不能赖别的弦
			var more := fr.duplicate()
			more[0] = 0
			var h := one(more, prev)
			if h.has("peaks"):
				var j: Dictionary = ear.judge(h, fr)
				tally.call("more", j.ok)
				if not j.ok:
					misses.append("多扫了 %s 却判错 %s %s" % [inst.names[0], name, j])
		var next: int = fr.rfind(0) + 1
		if inst.keyed and next < fr.size(): # 多碰了旁边的键
			var more := fr.duplicate()
			more[next] = 0
			var h := one(more, prev)
			if h.has("peaks"):
				tally.call("more", ear.judge(h, fr).also == next)
		var o: String = names[rng.randi() % names.size()]
		if inst.find(o).frets != inst.find(name).frets:
			var h := one(inst.find(o).frets, prev)
			if h.has("peaks"):
				tally.call("other", not ear.judge(h, fr).ok)
	for rep in (48 if inst.deep else 24): # 单音。低音乐器后一半当成笔记本麦克风听到的
		if inst.deep:
			cut = 180.0 if rep >= 24 else 0.0
			soft = 0.15
		var n0: int = inst.open.size()
		var s := rng.randi() % n0
		var f := 0 if inst.keyed else rng.randi() % 6
		var fr: Array = inst.none()
		fr[s] = f
		var s0 := rng.randi() % n0
		var pre: Array = inst.none()
		pre[s0] = 0 if inst.keyed else rng.randi() % 5
		var h := one(fr, pre)
		tally.call("onset", h.has("peaks"))
		if h.has("peaks"):
			var j: Dictionary = ear.judge(h, fr)
			tally.call("note", j.ok)
			if not j.ok:
				misses.append("单音弹对却判错 %s 前音 %s → %s" % [fr, pre, j.heard])
			var want := fr.duplicate()
			if inst.keyed:
				want[s] = -1
				want[s + (1 if s == 0 or rng.randf() < 0.5 and s + 1 < n0 else -1)] = 0
			else:
				want[s] = f + (1 if rng.randf() < 0.5 or f == 0 else -1)
			tally.call("notebad", not ear.judge(h, want).ok)
	# 没人弹的时候不能乱报：10 秒环境噪声加 40 Hz 震动
	ear.set("_env", [])
	var ghost := [0]
	var cb := func(_h): ghost[0] += 1
	ear.struck.connect(cb)
	for k in 600:
		var x := PackedFloat32Array()
		x.resize(800)
		for i in 800:
			x[i] = rng.randf_range(-0.012, 0.012) + 0.02 * sin((k * 800 + i) * TAU * 40.0 / 48000.0) * (0.5 + 0.5 * sin(k * 0.05))
		ear.feed(x)
	print("10 秒噪声误报 %d 次" % ghost[0])
	var quiet_ok: bool = ghost[0] <= 1
	# 调音：准的琴要说准，偏 40 音分要说得出来
	var tune := func(x: PackedFloat32Array) -> Array:
		ear = load("res://ear.gd").new()
		ear.offline = true
		ear.use(inst)
		ear.want_tuner = true
		ear.struck.connect(cb)
		var got := []
		for i in range(0, x.size(), 800):
			ear.feed(x.slice(i, i + 800))
			if ear.tuner:
				got.append(ear.tuner.midi)
		return got
	var off_key := 0
	for i in inst.open.size():
		for d in [0.0, -40.0]:
			var fr: Array = inst.none()
			fr[i] = 0
			var x := PackedFloat32Array()
			x.resize(9600)
			x.append_array(ear.render(fr, false, 1.0, 0.0, fr.map(func(_f): return d)))
			for k in x.size():
				x[k] += rng.randf_range(-0.002, 0.002)
			x = thin(x)
			var got: Array = tune.call(x)
			if got.is_empty() or got.any(func(m): return absf((m - inst.open[i]) * 100.0 - d) > (15.0 if cut and not inst.deep else 10.0)): # 听不到基音时靠泛音，粗弦的泛音天生偏高几音分
				off_key += 1
	for name in (names if inst.window > 2048 else []): # 新手扫得慢，六根弦要小半秒，不能当成弹了两下
		ghost[0] = 0
		var x := PackedFloat32Array()
		x.resize(9600)
		x.append_array(thin(ear.render(inst.find(name).frets, false, 1.0, 0.045)))
		for i in range(0, x.size(), 800):
			ear.feed(x.slice(i, i + 800))
		tally.call("slow", ghost[0] == 1)
		if ghost[0] != 1:
			misses.append("慢慢扫一下 %s，听成 %d 下" % [name, ghost[0]])
	var once := 0 # G7 几个音挨得近，余音起伏最大。弹一下、一直响完，只能算一下
	for rep in 48:
		ghost[0] = 0
		var x := PackedFloat32Array()
		x.resize(9600 + rep * 20)
		x.append_array(ear.render(inst.find("G7").frets, false, 1.0, 0.016))
		for i in x.size():
			x[i] += rng.randf_range(-0.0006, 0.0006)
		for i in range(0, x.size(), 800):
			ear.feed(x.slice(i, i + 800))
		once += int(ghost[0] == 1)
	# 说话：音高一直滑的一串谐波，每秒 4 个字，共 10 秒。调音器不该有反应
	ghost[0] = 0
	var talk := PackedFloat32Array()
	talk.resize(480000)
	var ph := 0.0
	for w in 40:
		var f0 := rng.randf_range(110, 260)
		var f1 := f0 * pow(2.0, rng.randf_range(2, 6) * (1 if rng.randf() < 0.5 else -1) / 12.0)
		for i in 12000:
			ph += TAU * lerpf(f0, f1, i / 12000.0) / 48000.0
			var v := 0.0
			for h in range(1, 9):
				v += sin(ph * h) / h
			talk[w * 12000 + i] = v * 0.06 * pow(sin(PI * i / 12000.0), 2.0)
	var said: Array = tune.call(talk)
	print(inst.title + "  调音测偏 %d/%d  说话时调音器误读 %d 帧，误当拨弦 %d 次  余音不重复算 %d/48" % [off_key, inst.open.size() * 2, said.size(), ghost[0], once])
	var label := {good = "弹对了判对", calm = "弹对了不乱说闷", slow = "慢慢扫只算一下", lift = "有弦没按实能发现", where = "并且指对是哪根弦", slip = "按偏一格能发现", other = "弹成别的和弦能发现", more = "多碰一个键说得出是哪个" if inst.keyed else "多扫一根弦不算错", note = "单音弹对判对", notebad = "单音弹错能发现", onset = "听到拨弦"}
	for k in label:
		if n[k][1] == 0:
			continue
		print("%-14s %d/%d" % [label[k], n[k][0], n[k][1]])
	for m in misses.slice(0, 10):
		print("  ", m)
	var bad: int = misses.size() + n.onset[1] - n.onset[0]
	quit(0 if bad <= 4 and quiet_ok and once >= 47 and (off_key == 0 or not inst.tunable) and said.size() <= 6 and ghost[0] <= 24 else 1) # 不过滤时 40 个字全会误触发
