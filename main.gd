extends Node3D
## 乐器陪练：首页（选乐器、课程、导入的谱子）、导入、调音、练习、成绩。

enum { HOME, IMPORT, TUNE, PLAY, RESULT }

const Sheet := preload("res://sheet.gd")
const Chords := preload("res://chords.gd")
const Practice := preload("res://practice.gd")
const Parts := preload("res://parts.gd")
const BAND := ["ukulele", "guitar", "bass", "kalimba", "piano"] ## 乐器文件名，按首页上的顺序
const INK := Practice.INK
const PAPER := Practice.PAPER
const GOOD := Practice.GOOD
const BAD := Practice.BAD
const TEAL := Color("0f5257")
const SUN := Color("ffb84d")
const NEAR := 10.0 ## 音分，差这么多以内算准。弦刚拨响时偏高、随后滑低，太严会一直说低
const SAVE := "user://save.cfg"
const EXAMPLE := "歌名：小星星\n速度：72\n\nC       F   C\n一闪一闪亮晶晶\nF   C   G7  C\n满天都是小星星"

var state := HOME
var kind := "ukulele" ## 手上的乐器
var inst: Node3D
var sheet: Sheet
var save_off := false ## 测试时不碰真实存档
var song := {}
var virtual := true
var chosen := false
var best := {}
var follow := false
var speed := 0.8
var per := 4 ## 导入时每个和弦几拍，0 按字数
var draft := {}
var result := {}
var easy := false ## 导入时换到好按的调
var midi := [] ## 选中的 MIDI [内容, 文件名]（没有文字可以编辑）
var _clock := 0.0
var _from := Transform3D()
var _fov := 30.0
var _hold := 0.0 ## 调音时已经保持在准的时间
var _target := -1 ## 调音目标弦，-1 自动
var _needle := 0.0
var _ref := -1.0 ## 标准音响到什么时候。这期间麦克风听到的是它，不是你的琴
var _heard := {}

var ui: Control
var font: SystemFont
var bold: SystemFont
var box: TextEdit
var tell: Label

@onready var ear := $Ear
@onready var cam: Camera3D = $Camera
@onready var paint: Control = $Layer/Paint
@onready var practice: Control = $Layer/Practice


func _ready() -> void:
	font = SystemFont.new()
	font.font_names = PackedStringArray(["Yuanti SC", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC"])
	bold = font.duplicate()
	bold.font_weight = 700
	ui = $Layer/UI
	ui.theme = look()
	light()
	for p in [paint, practice]:
		p.set_anchors_preset(Control.PRESET_FULL_RECT)
	paint.draw.connect(draw)
	practice.ear = ear
	practice.cam = cam
	practice.font = font
	practice.bold = bold
	practice.finished.connect(done)
	practice.visible = false
	ear.struck.connect(practice.heard)
	load_save()
	if DisplayServer.get_name() != "headless":
		var usable := DisplayServer.screen_get_usable_rect().size
		var k := minf(DisplayServer.screen_get_scale(), minf(usable.x / 1280.0, usable.y / 760.0))
		get_window().size = Vector2i(Vector2(1280, 720) * maxf(k, 0.5))
		get_window().move_to_center()
		get_window().files_dropped.connect(func(fs): read_file(fs[0]))
	take(kind)
	apply_source()
	go(HOME)
	cam.global_transform = shot()[0]
	cam.fov = shot()[1]


func light() -> void:
	var env := Environment.new()
	var sky := Sky.new()
	var pano := PanoramaSkyMaterial.new()
	pano.panorama = load("res://assets/hall.hdr")
	sky.sky_material = pano
	env.sky = sky
	env.background_mode = Environment.BG_COLOR
	env.background_color = TEAL
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.55
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.25
	env.ssao_enabled = true
	env.ssao_radius = 0.03
	env.glow_enabled = true
	env.glow_intensity = 0.4
	$World.environment = env
	var sun := DirectionalLight3D.new()
	add_child(sun)
	sun.look_at_from_position(Vector3(0.6, -0.9, 1.4), Vector3(0.1, 0, 0), Vector3.UP)
	sun.light_color = Color(1.0, 0.93, 0.82)
	sun.light_energy = 1.5
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 3.0
	sun.light_angular_distance = 2.5
	var cloth := QuadMesh.new() # 桌布
	cloth.size = Vector2(8, 8)
	var table := MeshInstance3D.new()
	table.mesh = cloth
	table.material_override = Parts.mat(Color("1d7a7d"), 0.95)
	table.position.z = -0.066
	add_child(table)


func look() -> Theme:
	var t := Theme.new()
	t.default_font = font
	t.default_font_size = 18
	for kv in [["normal", Color(INK, 0.09)], ["hover", Color(INK, 0.18)], ["pressed", INK], ["hover_pressed", INK], ["disabled", Color(INK, 0.04)]]:
		t.set_stylebox(kv[0], "Button", flat(kv[1]))
	var ring := flat(Color(0, 0, 0, 0))
	ring.set_border_width_all(3)
	ring.border_color = SUN
	t.set_stylebox("focus", "Button", ring)
	for c in ["font_color", "font_hover_color", "font_focus_color"]:
		t.set_color(c, "Button", INK)
	for c in ["font_pressed_color", "font_hover_pressed_color"]:
		t.set_color(c, "Button", PAPER)
	t.set_color("font_disabled_color", "Button", Color(INK, 0.35))
	t.set_color("font_color", "Label", INK)
	var paper := flat(Color.WHITE, 12)
	paper.set_content_margin_all(16)
	for k in ["normal", "focus"]:
		t.set_stylebox(k, "TextEdit", paper)
	t.set_color("font_color", "TextEdit", INK)
	t.set_color("caret_color", "TextEdit", INK)
	t.set_color("font_placeholder_color", "TextEdit", Color(INK, 0.55))
	t.set_font_size("font_size", "TextEdit", 19)
	return t


func flat(c: Color, r := 10) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = c
	s.set_corner_radius_all(r)
	s.content_margin_left = 16
	s.content_margin_right = 16
	return s


func btn(text: String, r: Rect2, cb: Callable, main := false, parent: Control = ui) -> Button:
	var b := Button.new()
	b.text = text
	b.position = r.position
	b.custom_minimum_size = r.size
	b.size = r.size
	if main:
		for kv in [["normal", SUN], ["hover", SUN.lightened(0.25)], ["pressed", SUN.darkened(0.15)]]:
			b.add_theme_stylebox_override(kv[0], flat(kv[1]))
		b.add_theme_color_override("font_pressed_color", INK)
		b.add_theme_font_override("font", bold)
	b.pressed.connect(cb)
	parent.add_child(b)
	return b


# ---------- 换乐器 ----------

## 拿起一件乐器
func take(k: String) -> void:
	if inst:
		inst.queue_free()
	kind = k
	inst = load("res://%s.gd" % k).new()
	add_child(inst)
	sheet = Sheet.new(inst)
	ear.use(inst)
	practice.inst = inst
	_target = -1
	_heard = {}
	get_window().title = inst.title + "陪练"


func swap(k: String) -> void:
	take(k)
	save()
	go(HOME)


## 成绩按乐器分开记。尤克里里最早，不加前缀
func key(title: String) -> String:
	return title if kind == "ukulele" else kind + "/" + title


# ---------- 存档 ----------

func load_save() -> void:
	var c := ConfigFile.new()
	if c.load(SAVE) == OK:
		virtual = c.get_value("me", "virtual", true)
		chosen = c.get_value("me", "chosen", false)
		best = c.get_value("me", "best", {})
		kind = c.get_value("me", "kind", "ukulele")
		if not kind in BAND:
			kind = "ukulele"


func save() -> void:
	if save_off or ear.offline:
		return
	var c := ConfigFile.new()
	c.set_value("me", "virtual", virtual)
	c.set_value("me", "chosen", chosen)
	c.set_value("me", "best", best)
	c.set_value("me", "kind", kind)
	c.save(SAVE)


func mine() -> Array:
	return Array(DirAccess.get_files_at("user://songs")).filter(func(f): return f.ends_with(".song")) if DirAccess.dir_exists_absolute("user://songs") else []


func open_mine(f: String) -> void:
	var a := FileAccess.open("user://songs/" + f, FileAccess.READ)
	var s = a.get_var() if a else null
	if s is Dictionary and s.has("text"):
		var d: Dictionary = read(s)
		if d.events.size():
			begin(d)


## 存的是原谱，换了乐器再打开，会重新变成那件乐器的弹法
func keep(title: String) -> void:
	if save_off or ear.offline:
		return
	DirAccess.make_dir_recursive_absolute("user://songs")
	var a := FileAccess.open("user://songs/%s.song" % title.validate_filename().left(40), FileAccess.WRITE)
	if a:
		a.store_var({text = box.text, midi = midi, per = per, easy = easy})


func read(s: Dictionary) -> Dictionary:
	return sheet.from_midi(s.midi[0], s.midi[1], s.easy) if s.midi else sheet.from_text(s.text, s.per, s.easy)


# ---------- 切换画面 ----------

func apply_source() -> void:
	ear.use_mic = chosen and not virtual
	if not ear.offline:
		if ear.use_mic:
			ear.open_mic()
		else:
			AudioServer.set_input_device_active(false) # 用虚拟琴时不占着麦克风
	practice.virtual = not ear.use_mic


func set_source(v: bool) -> void:
	virtual = v
	chosen = true
	save()
	apply_source()
	go(state)


func go(s: int) -> void:
	state = s
	for c in ui.get_children():
		ui.remove_child(c)
		c.queue_free()
	_from = cam.global_transform
	_fov = cam.fov
	ear.want_tuner = s == TUNE
	if s != PLAY:
		practice.close()
	match s:
		HOME:
			home()
		IMPORT:
			importer()
		TUNE:
			btn("← 返回", Rect2(28, 20, 110, 42), go.bind(HOME))
			_target = -1 # 不清掉的话，按钮没亮，却还拿上次那根弦来比，会让人把弦拧断
			var one := ButtonGroup.new()
			one.allow_unpress = true
			var n: int = inst.open.size()
			var w := minf(140.0, 1200.0 / n - 8.0)
			for i in n:
				var c := btn(inst.names[i] + " " + inst.tones[i] if w > 100.0 else inst.tones[i], Rect2(640 + (i - n / 2.0) * (w + 16.0 if w == 140.0 else w + 8.0) + 4.0, 300, w, 50), aim.bind(i))
				c.toggle_mode = true
				c.button_group = one
		PLAY:
			bar()
		RESULT:
			btn("再来一遍", Rect2(90, 590, 150, 54), begin.bind(song), true).grab_focus()
			if result.drill.size():
				btn("只练 %s ⇄ %s" % result.drill, Rect2(256, 590, 220, 54), drill)
			btn("选别的曲子", Rect2(492, 590, 150, 54), go.bind(HOME))


func home() -> void:
	var at := 48.0
	for k in BAND:
		if not ResourceLoader.exists("res://%s.gd" % k):
			continue
		var one: Node3D = inst if k == kind else load("res://%s.gd" % k).new()
		var c := btn(one.title, Rect2(at, 22, 116, 42), swap.bind(k))
		c.toggle_mode = true
		c.set_pressed_no_signal(k == kind)
		at += 124.0
		if k != kind:
			one.free()
	btn("＋ 导入谱子", Rect2(48, 170, 180, 52), go.bind(IMPORT), true)
	if inst.tunable:
		btn("调音", Rect2(240, 170, 96, 52), go.bind(TUNE))
	var a := btn("用麦克风听我弹", Rect2(368, 170, 176, 52), set_source.bind(false))
	var b := btn("虚拟琴", Rect2(552, 170, 100, 52), set_source.bind(true))
	for x in [a, b]:
		x.toggle_mode = true
	a.set_pressed_no_signal(chosen and not virtual)
	b.set_pressed_no_signal(not chosen or virtual)
	var sc := ScrollContainer.new()
	sc.position = Vector2(48, 270)
	sc.size = Vector2(620, 422)
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	ui.add_child(sc)
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 12)
	sc.add_child(grid)
	for i in inst.lessons.size():
		card(grid, inst.lessons[i].title, "第 %d 课 · %s" % [i + 1, inst.lessons[i].about], func(): begin(sheet.lesson(i)))
	for f in mine():
		var name: String = f.get_basename()
		var c := card(grid, name, "我导入的", open_mine.bind(f))
		btn("删除", Rect2(222, 34, 66, 32), func():
			DirAccess.remove_absolute("user://songs/" + f)
			go(HOME), false, c)


func card(grid: Control, title: String, about: String, cb: Callable) -> Button:
	var b := btn("", Rect2(0, 0, 298, 80), cb, false, grid)
	b.tooltip_text = title
	var t := Label.new()
	t.text = title if title.length() < 13 else title.left(12) + "…"
	t.position = Vector2(18, 10)
	t.add_theme_font_override("font", bold)
	t.add_theme_font_size_override("font_size", 23)
	b.add_child(t)
	var s := Label.new()
	s.text = about
	s.position = Vector2(18, 44)
	s.add_theme_font_size_override("font_size", 16)
	s.add_theme_color_override("font_color", Color(INK, 0.75))
	b.add_child(s)
	if best.has(key(title)):
		var top := Label.new()
		top.text = "%d 分" % best[key(title)]
		top.position = Vector2(200, 12)
		top.size = Vector2(82, 30)
		top.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		b.add_child(top)
	return b


func bar() -> void:
	btn("← 返回", Rect2(28, 14, 100, 42), go.bind(HOME))
	var a := btn("等我弹对", Rect2(610, 14, 108, 42), set_follow.bind(false))
	var b := btn("跟节奏", Rect2(724, 14, 92, 42), set_follow.bind(true))
	for x in [a, b]:
		x.toggle_mode = true
	a.set_pressed_no_signal(not follow)
	b.set_pressed_no_signal(follow)
	btn("听一下", Rect2(836, 14, 88, 42), practice.play_right)
	btn("听整首", Rect2(930, 14, 88, 42), listen)
	btn("重来", Rect2(1024, 14, 72, 42), begin.bind(song))
	btn("−", Rect2(1112, 14, 42, 42), set_speed.bind(-0.1))
	btn("+", Rect2(1210, 14, 42, 42), set_speed.bind(0.1))


func begin(s: Dictionary) -> void:
	song = s
	practice.follow = follow
	practice.speed = speed
	practice.demo = false
	practice.open(s)
	go(PLAY)


func set_follow(v: bool) -> void:
	follow = v
	begin(song)


func set_speed(d: float) -> void:
	speed = clampf(snappedf(speed + d, 0.1), 0.4, 1.5)
	practice.speed = speed


func listen() -> void:
	practice.demo = true
	practice.restart()


func drill() -> void:
	var s := sheet.from_text("歌名：%s ⇄ %s\n%s" % [result.drill[0], result.drill[1], " ".join([result.drill[0], result.drill[1]] + result.drill + result.drill)], 4)
	s.bpm = 60.0
	begin(s)


func done(r: Dictionary) -> void:
	result = r
	best[key(song.title)] = maxi(best.get(key(song.title), 0), r.score)
	save()
	go(RESULT)


# ---------- 导入 ----------

func importer() -> void:
	btn("← 返回", Rect2(48, 24, 110, 42), go.bind(HOME))
	box = TextEdit.new()
	box.position = Vector2(48, 150)
	box.size = Vector2(620, 392)
	box.placeholder_text = "把谱子粘贴到这里，比如：\nC       F   C\n一闪一闪亮晶晶\n\n或者  [C]一闪一闪[F]亮晶[C]晶\n\n或者简谱（高音 1'，低音 5, ，半拍 5_）\n1=C 4/4\n1 1 5 5 | 6 6 5 -\n\n或者四线谱、吉他六线谱\nA|--------|0---0---|\nE|----3-3-|--------|\nC|0-0-----|--------|\nG|--------|--------|"
	box.text_changed.connect(func():
		midi = []
		check())
	ui.add_child(box)
	btn("选文件…", Rect2(48, 90, 120, 46), pick)
	btn("放个例子", Rect2(178, 90, 120, 46), func():
		box.text = EXAMPLE
		midi = []
		check())
	var x := 418.0
	for o in [["4 拍", 4], ["2 拍", 2], ["按字数", 0]]:
		var b := btn(o[0], Rect2(x, 90, 78, 46), func():
			per = o[1]
			go_keep_text())
		b.toggle_mode = true
		b.set_pressed_no_signal(per == o[1])
		x += 84.0
	tell = Label.new()
	tell.position = Vector2(48, 552)
	tell.size = Vector2(620, 60)
	tell.autowrap_mode = TextServer.AUTOWRAP_ARBITRARY
	ui.add_child(tell)
	btn("开始练", Rect2(48, 632, 180, 54), start_import, true)
	var e := btn("换好按的调", Rect2(244, 632, 150, 54), func():
		easy = not easy
		check())
	e.toggle_mode = true
	e.set_pressed_no_signal(easy)
	check()


func go_keep_text() -> void:
	var t := box.text
	var m := midi
	go(IMPORT)
	box.text = t
	midi = m
	check()


func check() -> void:
	draft = read({text = box.text, midi = midi, per = per, easy = easy})
	if box.text.strip_edges().is_empty() and midi.is_empty():
		tell.text = "别的乐器的谱也能用，会换成%s的弹法。支持：和弦加歌词（文字、图片、PDF）、四线谱、吉他六线谱、简谱（文字）、MIDI。文件可以直接拖进窗口。" % inst.title
		return
	if draft.events.is_empty():
		tell.text = "还没认出内容。和弦要写成 C、Am、G7 这样，放在歌词上面一行，或者写成 [C] 夹在歌词里。"
		return
	var names := []
	for e in draft.events:
		if e.name and not e.name in names:
			names.append(e.name)
	tell.text = "《%s》  " % draft.title + ("和弦：" + " ".join(names) if names.size() else "单音旋律，%d 个音" % draft.events.size()) + "，共 %d 拍。" % draft.end + ("\n" + "；".join(draft.notes.slice(0, 2)) if draft.notes.size() else "")


func start_import() -> void:
	check()
	if draft.events.size():
		keep(draft.title)
		begin(draft)


func pick() -> void:
	DisplayServer.file_dialog_show("选择谱子", "", "", false, DisplayServer.FILE_DIALOG_MODE_OPEN_FILE,
		PackedStringArray(["*.txt,*.cho,*.pro,*.chordpro,*.crd,*.tab,*.mid,*.midi,*.png,*.jpg,*.jpeg,*.webp,*.heic,*.pdf;谱子"]),
		func(ok, paths, _i): if ok and paths.size(): read_file(paths[0]))


func read_file(path: String) -> void:
	if state != IMPORT:
		go(IMPORT)
	var kind := path.get_extension().to_lower()
	var d := FileAccess.get_file_as_bytes(path)
	midi = []
	if kind in ["png", "jpg", "jpeg", "webp", "pdf", "heic"]:
		read_picture(path)
		return
	if d.is_empty():
		tell.text = "这个文件是空的，或者打不开。"
		return
	if kind in ["mid", "midi"]:
		var s := sheet.from_midi(d, path.get_file().get_basename())
		if s.events.is_empty():
			tell.text = "；".join(s.notes)
			return
		box.text = ""
		midi = [d, path.get_file().get_basename()]
	else:
		if d.size() > 400000:
			tell.text = "这个文件太大了，不像是文字谱。"
			return
		var t := d.get_string_from_utf8()
		if t.is_empty() or "\uFFFD" in t: # 老的中文 txt 常是 GBK 编码
			t = d.get_string_from_multibyte_char("GB18030")
		box.text = t if "歌名" in t or "title" in t.to_lower() else "歌名：%s\n%s" % [path.get_file().get_basename(), t]
	check()


## 图片和 PDF：用系统自带的文字识别，认出来的放进文本框，方便改错字
func read_picture(path: String) -> void:
	if OS.get_name() != "macOS":
		tell.text = "识图只能在 Mac 上用。可以照着图把和弦和歌词打进上面的框里。"
		return
	tell.text = "正在认图，稍等几秒…"
	var js := FileAccess.open("user://ocr.js", FileAccess.WRITE) # 打包以后 res:// 在包里，osascript 读不到，先拿出来
	js.store_buffer(FileAccess.get_file_as_bytes("res://ocr.js"))
	js.close()
	var out := []
	var t := Thread.new()
	t.start(OS.execute.bind("osascript", ["-l", "JavaScript", ProjectSettings.globalize_path("user://ocr.js"), path], out))
	while t.is_alive():
		await get_tree().process_frame
	t.wait_to_finish()
	if state != IMPORT: # 等的时候已经离开这一页
		return
	var words = JSON.parse_string(out[0]) if out and out[0].begins_with("[") else []
	var text := Sheet.from_ocr(words)
	if text.is_empty():
		tell.text = "图里没认出和弦。只能认「和弦名加歌词」的谱，五线谱、四线谱和只有简谱的图认不了，简谱可以照着打字进来；字太糊也不行。"
		return
	box.text = text if text.begins_with("歌名") else "歌名：%s\n%s" % [path.get_file().get_basename(), text]
	check()
	tell.text = "认好了，请对照原图检查，错的直接在上面改。" + tell.text


# ---------- 调音 ----------

func aim(i: int) -> void:
	_target = -1 if _target == i else i
	_hold = 0.0
	if ear.use_mic:
		_ref = _clock + 2.2
		get_tree().create_timer(1.6).timeout.connect(inst.damp.bind("s%d" % i, 0.25))
	else:
		ear.strum(range(inst.open.size()).map(func(k): return 0 if k == i else -1))
	inst.pluck(i, 0)


func tuning(delta: float) -> void:
	var t: Dictionary = ear.tuner
	if t.is_empty():
		_hold = maxf(0.0, _hold - delta)
		return
	var i := _target
	if i < 0:
		for k in inst.open.size():
			if i < 0 or absf(inst.open[k] - t.midi) < absf(inst.open[i] - t.midi):
				i = k
	var off: float = (t.midi - inst.open[i]) * 100.0
	if absf(absf(off) - 1200.0) < 60.0: # 偶尔会听成高低一个八度
		off -= signf(off) * 1200.0
	var fret := 0 if inst.keyed else maxi(0, roundi(off / 100.0)) # 比空弦高出半音以上，多半是按着弦在测
	off -= fret * 100.0
	_heard = {string = i, fret = fret, off = off, at = _clock, ref = _clock < _ref}
	_needle = lerpf(_needle, clampf(off, -60, 60), 1.0 - exp(-delta * 10.0))
	_hold = _hold + delta if absf(off) < NEAR else 0.0


# ---------- 每帧 ----------

func _process(delta: float) -> void:
	_clock += delta
	var s := shot()
	var k := 1.0 - exp(-delta * 5.0)
	cam.global_transform = cam.global_transform.interpolate_with(s[0], k)
	cam.fov = lerpf(cam.fov, s[1], k)
	if state == TUNE:
		tuning(delta)
	paint.queue_redraw()


## 每个画面的机位 [位置朝向, 视角]
func shot() -> Array:
	var top := 0
	if state == PLAY:
		for e in song.get("events", []):
			top = maxi(top, e.frets.max())
	var v: Array = inst.view({PLAY: "play", TUNE: "tune"}.get(state, "home"), top)
	if not state in [PLAY, TUNE]: # 轻轻晃一点，不死板
		v[0].origin += v[0].basis.x * 0.004 * sin(_clock * 0.6)
	return v


func say(p: Vector2, s: String, size: int, col: Color, align := 0, f: Font = null) -> void:
	f = f if f else font
	var w := f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	paint.draw_string(f, p - Vector2(w * align * 0.5, 0), s, HORIZONTAL_ALIGNMENT_LEFT, -1, size, col)


func draw() -> void:
	match state:
		HOME, IMPORT, RESULT:
			paint.draw_rect(Rect2(0, 0, 720, 720), PAPER)
	match state:
		HOME:
			say(Vector2(48, 118), inst.title + "陪练", 42, INK, 0, bold)
			say(Vector2(50, 150), "看着弹，它听着，%s不对会告诉你。" % ("哪个键" if inst.keyed else "哪根弦"), 19, Color(INK, 0.85))
			var src := "点「用麦克风听我弹」就能开始。没有琴可以先用虚拟琴试。"
			if ear.use_mic:
				src = "正在听" if ear.deaf < 1.5 else "没收到声音：系统设置 › 隐私与安全性 › 麦克风，允许 %s 后重开" % Practice.WHO
				paint.draw_style_box(flat(Color(INK, 0.12), 5), Rect2(116, 242, 160, 10))
				paint.draw_style_box(flat(GOOD, 5), Rect2(116, 242, maxf(10.0, 160 * ear.level), 10))
				if ear.deaf < 1.5:
					say(Vector2(290, 253), "先调音再练，判得更准" if inst.tunable else "麦克风离琴近一点，判得更准", 16, Color(INK, 0.8))
				else:
					src = ""
					say(Vector2(290, 253), "没有声音？系统设置 › 隐私与安全性 › 麦克风", 16, BAD)
			say(Vector2(50, 254), src, 17, Color(INK, 0.85))
		IMPORT:
			say(Vector2(180, 56), "导入谱子", 34, INK, 0, bold)
			say(Vector2(410, 119), "每个和弦", 17, Color(INK, 0.85), 2)
		TUNE:
			draw_tuner()
		PLAY:
			pass
		RESULT:
			draw_result()


func draw_tuner() -> void:
	paint.draw_rect(Rect2(0, 0, 1280, 376), PAPER)
	say(Vector2(640, 52), "调音", 34, INK, 1, bold)
	var c := Vector2(640, 236)
	paint.draw_line(c - Vector2(330, 0), c + Vector2(330, 0), Color(INK, 0.3), 3.0)
	for k in range(-6, 7):
		var x := c.x + k * 55.0
		paint.draw_line(Vector2(x, c.y - (18 if k else 34)), Vector2(x, c.y), Color(INK, 0.4 if k else 0.9), 3.0)
	var live: bool = _heard and _clock - _heard.at < 1.2
	var words := "一次只弹一个音，" + ("还在响的先用手捂住" if inst.sustain else "让它响着") if ear.use_mic else "点下面的按钮听标准音"
	var col := INK
	if live:
		var ok: bool = absf(_heard.off) < NEAR
		col = GOOD if ok else BAD
		var gap: float = absf(_heard.off)
		var far := "%d 音分" % roundi(gap) if gap < 100.0 else "%.1f 个半音" % (gap / 100.0)
		var tone: String = inst.tones[_heard.string]
		words = inst.names[_heard.string] + ("" if tone in inst.names[_heard.string] else " " + tone) + "   "
		if _heard.ref:
			words = "这是标准音，" + ("Mac 听得准" if ok else "Mac 听偏了 " + far)
		else:
			if _heard.fret:
				words += "第 %d 格   " % _heard.fret + ("准" if ok else ("低 " if _heard.off < 0 else "高 ") + far)
				var tip := "这把琴这一格很准"
				col = GOOD if gap < 25.0 else BAD
				if gap >= 25.0:
					tip = "偏得多。手指放轻、别把弦推歪，再测一次" if _heard.off > 0 else "偏低。先松开手把空弦调准，再测一次"
				elif not ok:
					tip = "正常，按弦本来就会偏一点，弹和弦几乎听不出来"
				say(Vector2(640, 186), tip + "。如果你没按弦，就是弦太紧了，要拧松", 18, Color(INK, 0.85), 1)
			else:
				words += "准了" if ok else (inst.tune_words[int(_heard.off > 0)]) % far
	var x := c.x + clampf(_needle, -60, 60) / 60.0 * 330.0
	paint.draw_colored_polygon(PackedVector2Array([Vector2(x, c.y + 6), Vector2(x - 13, c.y + 30), Vector2(x + 13, c.y + 30)]), col)
	say(Vector2(640, 150), words, 40, col, 1, bold)
	say(Vector2(300, 242), "低", 19, INK, 2)
	say(Vector2(982, 242), "高", 19, INK)


func draw_result() -> void:
	say(Vector2(90, 96), song.title, 34, INK, 0, bold)
	say(Vector2(86, 226), str(result.score), 120, INK, 0, bold)
	say(Vector2(100 + bold.get_string_size(str(result.score), HORIZONTAL_ALIGNMENT_LEFT, -1, 120).x, 224), "分", 32, INK, 0, bold)
	var y := 286.0
	var names: Array = result.chords.keys()
	names.sort_custom(func(a, b): return float(result.chords[a][0]) / result.chords[a][1] < float(result.chords[b][0]) / result.chords[b][1])
	for n in names.slice(0, 5):
		var v: Array = result.chords[n]
		var p: float = float(v[0]) / v[1]
		say(Vector2(90, y + 16), n, 21, INK, 0, bold)
		paint.draw_style_box(flat(Color(INK, 0.12), 8), Rect2(210, y, 280, 18))
		paint.draw_style_box(flat(GOOD if p > 0.8 else BAD, 8), Rect2(210, y, maxf(18.0, 280 * p), 18))
		say(Vector2(506, y + 16), "弹了 %d 下，对 %d 下" % [v[1], v[0]], 17, INK)
		y += 36
	say(Vector2(90, 506), "接下来", 21, INK, 0, bold)
	paint.draw_multiline_string(font, Vector2(90, 538), result.advice, HORIZONTAL_ALIGNMENT_LEFT, 560, 20, 3, INK)
