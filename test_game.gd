extends SceneTree
## 整局自检：虚拟琴走和麦克风一样的识别，弹对、弹错、不出声、跟节奏、导入都过一遍。
## godot --headless --path . --quit-after 20000 -s test_game.gd

const Sheet := preload("res://sheet.gd")
var main
var ear
var pr
var bad := 0


func _init() -> void:
	run.call_deferred()


func ok(what: String, yes: bool, more: Variant = "") -> void:
	if not yes:
		bad += 1
		print("✗ %s  %s" % [what, more])


func wait(t: float) -> void:
	for i in int(t * 60.0):
		ear.step(1.0 / 60.0)
		pr.step(1.0 / 60.0)


func play(fr: Array) -> void:
	pr.play(fr)
	wait(0.7)


## 跟节奏弹完整首，每一下都晚 late 秒；quiet 时不弹
func along(s: Dictionary, late: float, quiet := false) -> Dictionary:
	main.follow = true
	main.begin(s)
	pr.set_process(false)
	var k := 0
	while pr.b < s.events[-1].b + 1.7:
		if not quiet and k < s.events.size() and pr.b >= s.events[k].b + late * pr.speed * s.bpm / 60.0:
			pr.play(s.events[k].frets)
			k += 1
		wait(1.0 / 60.0)
	main.follow = false
	return pr.result()


func run() -> void:
	main = load("res://main.tscn").instantiate()
	main.get_node("Ear").offline = true
	root.add_child(main)
	await process_frame
	ear = main.ear
	pr = main.practice
	pr.set_process(false)
	main.virtual = true
	main.apply_source()
	var cap := AudioEffectCapture.new()
	cap.buffer_length = 1.0
	AudioServer.add_bus_effect(0, cap)
	main.uke.strum([0, 0, 0, 3])
	await create_timer(0.4).timeout
	var loud := 0.0
	for v in cap.get_buffer(cap.get_frames_available()):
		loud = maxf(loud, absf(v.x))
	ok("扬声器真的出声", loud > 0.05, loud)
	for i in Sheet.LESSONS.size():
		var s := Sheet.lesson(i)
		main.begin(s)
		wait(0.3)
		for e in s.events:
			play(e.frets)
		ok("全弹对 " + s.title, pr.marks.count("good") == s.events.size(), "%d/%d" % [pr.marks.count("good"), s.events.size()])
	var soft := Sheet.lesson(1)
	main.begin(soft)
	wait(0.3)
	for e in soft.events:
		ear.strum(e.frets, false, 0.2)
		wait(0.7)
	ok("轻轻弹也听得到", pr.marks.count("good") == soft.events.size(), pr.marks.count("good"))
	for i in 200:
		if main.state == main.RESULT:
			break
		await create_timer(0.02).timeout
	ok("弹完出成绩", main.state == main.RESULT and main.result.get("score") == 100, main.result)

	main.begin(Sheet.lesson(0))
	wait(3.0)
	ok("不出声不会往下走", pr.idx == 0 and pr.marks.count("") == pr.marks.size())
	play([0, 0, 0, 0])
	ok("没按实说得出是哪根弦", pr.idx == 0 and pr.note.text.begins_with("1 弦没按实"), pr.note)
	play([0, 0, 0, 2])
	ok("按错格说得出第几格", pr.note.text.begins_with("1 弦按到第 2 格"), pr.note)
	play([2, 0, 1, 0])
	ok("弹成 F 听得出来", "F" in pr.note.text and pr.idx == 0, pr.note)
	play([0, 0, 0, 3])
	ok("改对后往下走", pr.idx == 1 and pr.marks[0] == "fixed", pr.note)

	var s := Sheet.lesson(2)
	var r := along(s, 0.0)
	ok("跟节奏准时", r.score >= 95, [r.score, pr.marks])
	r = along(s, 0.25)
	ok("跟节奏晚了", pr.marks.count("late") >= s.events.size() - 2, pr.marks)
	r = along(s, 0.0, true)
	ok("跟节奏没弹", r.score == 0 and pr.marks.count("miss") == s.events.size(), pr.marks)

	main.go(main.IMPORT)
	main.box.text = main.EXAMPLE
	main.start_import()
	ok("导入后直接开练", main.state == main.PLAY and main.song.title == "小星星" and main.song.events.size() > 20, main.song.title)
	var p := "user://test_gbk.txt" # 「歌名：测试 / [C]你好」的 GBK 编码
	var f := FileAccess.open(p, FileAccess.WRITE)
	f.store_buffer(PackedByteArray([0xB8, 0xE8, 0xC3, 0xFB, 0xA3, 0xBA, 0xB2, 0xE2, 0xCA, 0xD4, 10, 0x5B, 0x43, 0x5D, 0xC4, 0xE3, 0xBA, 0xC3]))
	f.close()
	main.read_file(p)
	DirAccess.remove_absolute(p)
	ok("GBK 编码的老 txt", main.draft.title == "测试" and main.draft.events.size() == 4, main.draft)
	main.read_file("没有这张图.png")
	while "正在认图" in main.tell.text:
		await process_frame
	ok("打不开的图说得清楚", "没认出和弦" in main.tell.text, main.tell.text)
	main.go(main.IMPORT)
	main.box.text = "e|-0-----0-|\nB|-1---1---|\nG|-0-0-----|\nD|-2-------|\nA|-3-------|\nE|---------|"
	main.start_import()
	wait(0.3)
	for e in main.song.events:
		play(e.frets)
	ok("吉他谱里的和弦和单音都能练", pr.marks == ["good", "good", "good", "good"], pr.marks)
	main.go(main.TUNE)
	for c in [[69.2, 0, 20], [72.15, 3, 15], [68.7, 0, -30]]: # 1 弦：空弦偏高、按第 3 格、空弦偏低
		ear.tuner = {midi = c[0]}
		main._target = 3
		main.tuning(0.1)
		ok("调音认得按第几格", main._heard.fret == c[1] and roundi(main._heard.off) == c[2], main._heard)
	ear.tuner = {}
	main._target = -1
	main.go(main.IMPORT)
	main.result = {score = 50, chords = {"C": [1, 2]}, advice = "", drill = ["C", "G7"]}
	main.drill()
	ok("单独练换和弦", main.state == main.PLAY and main.song.events.size() == 24, main.song.events.size())
	var t := Time.get_ticks_usec()
	pr.play([0, 0, 0, 3])
	print("虚拟琴一次扫弦耗时 %.1f 毫秒" % ((Time.get_ticks_usec() - t) / 1000.0))
	t = Time.get_ticks_usec()
	for i in 60:
		ear.step(1.0 / 60.0)
	print("听 1 秒声音耗时 %.1f 毫秒" % ((Time.get_ticks_usec() - t) / 1000.0))
	print("全部通过" if bad == 0 else "失败 %d" % bad)
	quit(mini(bad, 1))
