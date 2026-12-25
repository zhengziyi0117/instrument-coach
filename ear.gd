extends Node
## 耳朵：听出什么时候拨了弦、每根弦是不是该有的音。
## 麦克风和虚拟琴走同一条链路，所以两种方式判定完全一致。

signal struck(result: Dictionary) ## 拨弦后约 0.2 秒给出 {peaks, before, ago}

const Chords := preload("res://chords.gd")
const DEC := 4 ## 先降到约 12 kHz，尤克里里的基音都在 1100 Hz 以下
const N := 2048 ## 分析窗约 170 毫秒，分辨率约 6 Hz，够分开相邻半音
const SKIP := 0.045 ## 秒，跳过拨弦瞬间的噪声
const LATENCY := 0.05 ## 秒，声卡延迟。跟节奏时总说你「晚了」就调大
const PURE := 0.8 ## 0..1，声音要多像弦才算数。说话被当成琴声就调大，拨了弦没反应就调小
const LOW := 55
const HIGH := 96

var use_mic := false
var offline := false ## 测试用
var level := 0.0 ## 当前音量 0..1，给界面画音量条
var tuner := {} ## 单音音高 {midi, cents}，调音用；没有声音时为空
var want_tuner := false
var deaf := 0.0 ## 麦克风没有数据的秒数。没授权时系统给的是纯零

var _rate := 48000.0
var _ring := PackedFloat32Array() ## 降采样后的声音
var _carry := PackedFloat32Array()
var _clock := 0 ## 已处理的降采样样本数
var _hits: Array = [] ## 等待分析的拨弦时刻
var _env: Array = [] ## 最近若干个 10 毫秒块的响度
var _quiet := 0.001 ## 自适应底噪
var _last := -99999
var _string := -99999 ## 最近一次确实是拨弦的时刻
var _track: Array = [] ## 调音时最近 0.2 秒的 [时刻, 音高]
var _seen := false
var _sim := PackedFloat32Array() ## 虚拟琴排队等着被听的声音
var _wav := []
var _made := {} ## 拼好的扫弦，同一个和弦不用重算

static var _cos := PackedFloat32Array()
static var _sin := PackedFloat32Array()
static var _win := PackedFloat32Array()


func _process(delta: float) -> void:
	if not offline:
		step(delta)


func open_mic() -> void:
	OS.request_permission("macos.permission.RECORD_AUDIO_MICROPHONE")
	AudioServer.set_input_device_active(false) # 授权后要重启输入流才有数据
	AudioServer.set_input_device_active(true)
	deaf = 0.0
	_seen = false


func step(delta: float) -> void:
	var x := PackedFloat32Array()
	if use_mic:
		_rate = AudioServer.get_input_mix_rate()
		var fr := AudioServer.get_input_frames(AudioServer.get_input_frames_available())
		x.resize(fr.size())
		var peak := 0.0
		for i in fr.size():
			x[i] = (fr[i].x + fr[i].y) * 0.5
			peak = maxf(peak, absf(x[i]))
		_seen = _seen or peak > 0.0
		deaf = 0.0 if _seen and fr.size() > 0 else deaf + delta
	else:
		_rate = 48000.0
		deaf = 0.0
		var n := int(delta * _rate)
		x = _sim.slice(0, n)
		_sim = _sim.slice(n)
		var have := x.size()
		x.resize(n)
		for i in n:
			x[i] += randf_range(-0.0006, 0.0006)
	feed(x)


## 吃进一段原始声音
func feed(x: PackedFloat32Array) -> void:
	_carry.append_array(x)
	var m := _carry.size() / DEC
	var y := PackedFloat32Array()
	y.resize(m)
	for i in m:
		var o := i * DEC
		y[i] = (_carry[o] + _carry[o + 1] + _carry[o + 2] + _carry[o + 3]) * 0.25
	_carry = _carry.slice(m * DEC)
	var r := _rate / DEC
	var block := int(r * 0.01)
	_ring.append_array(y)
	_clock += m
	# 每 10 毫秒看一次响度有没有突然跳起来
	while _clock - _done >= block:
		var from := _ring.size() - (_clock - _done)
		_done += block
		if from < 0:
			continue
		var e := 0.0
		for i in range(from, from + block): # 滤掉 180 Hz 以下，空调声、碰桌子不算拨弦
			_hp = 0.91 * (_hp + _ring[i] - _prev)
			_prev = _ring[i]
			e += _hp * _hp
		e = sqrt(e / block)
		if _env.size() >= 8 and e > _env.min() * 2.0 + _quiet * 1.5 and e > _quiet * 3.0 and _done - _last > r * 0.13:
			_last = _done
			_hits.append(_done - block)
		_env.append(e)
		if _env.size() > 8:
			_env.pop_front()
		_quiet = minf(_quiet * 1.0005, clampf(e, 0.0003, 0.002)) # 变安静时立刻跟下去；涨得慢且有上限，否则一直弹会把琴声当成底噪
		level = maxf(level * 0.93, clampf(inverse_lerp(-60.0, -8.0, linear_to_db(e + 0.00001)), 0.0, 1.0))
	if _ring.size() > N * 5:
		_ring = _ring.slice(_ring.size() - N * 5)
	while _hits.size() and _clock - _hits[0] >= int(r * SKIP) + N:
		var at: int = _hits.pop_front()
		var s := _ring.size() - (_clock - at)
		var before := {}
		if s - N - 60 >= 0:
			before = peaks(_ring.slice(s - N - 60, s - 60), r)
		var a := s + int(r * SKIP)
		if a >= 0:
			var now := peaks(_ring.slice(a, a + N), r)
			if now.pure >= PURE: # 说话、咳嗽、敲桌子不算
				_string = at
				struck.emit({peaks = now, before = before, ago = (_clock - at) / r + LATENCY})
	if want_tuner:
		tuner = steady(r)


var _done := 0
var _hp := 0.0
var _prev := 0.0


## 频谱里的尖峰 → {MIDI 半音: 强度}，最强的为 1。不在半音附近的不要。
## pure：最强 8 个尖峰占总能量多少。弦的音高稳，能量集中成细线；人声会滑，能量是糊的
static func peaks(x: PackedFloat32Array, r: float) -> Dictionary:
	var mag := spectrum(x)
	var out := {}
	var top := 0.0
	var lo := int(440.0 * pow(2.0, (LOW - 69.5) / 12.0) / r * N)
	var hi := mini(int(440.0 * pow(2.0, (HIGH - 68.5) / 12.0) / r * N), N / 2 - 2)
	for k in range(lo, hi):
		if mag[k] > mag[k - 1] and mag[k] >= mag[k + 1]:
			var a := mag[k - 1]
			var b := mag[k]
			var c := mag[k + 1]
			var f := (k + 0.5 * (a - c) / (a - 2.0 * b + c)) * r / N
			var m := 69.0 + 12.0 * log(f / 440.0) / log(2.0)
			var p := roundi(m)
			if absf(m - p) < 0.45:
				out[p] = maxf(out.get(p, 0.0), b)
				top = maxf(top, b)
	for p in out:
		out[p] /= maxf(top, 1e-9)
	out["top"] = top
	var tops := []
	var all := 0.0
	for k in range(int(150.0 / r * N), int(2500.0 / r * N)):
		all += mag[k] * mag[k]
		if mag[k] > mag[k - 1] and mag[k] >= mag[k + 1]:
			tops.append(mag[k - 1] * mag[k - 1] + mag[k] * mag[k] + mag[k + 1] * mag[k + 1])
	tops.sort()
	out["pure"] = tops.slice(-8).reduce(func(a, b): return a + b, 0.0) / maxf(all, 1e-12)
	return out


## 加窗 FFT，返回幅度谱
static func spectrum(x: PackedFloat32Array) -> PackedFloat32Array:
	if _cos.is_empty():
		_cos.resize(N / 2)
		_sin.resize(N / 2)
		_win.resize(N)
		for i in N / 2:
			_cos[i] = cos(TAU * i / N)
			_sin[i] = -sin(TAU * i / N)
		for i in N:
			_win[i] = 0.5 - 0.5 * cos(TAU * i / N)
	var re := PackedFloat32Array()
	var im := PackedFloat32Array()
	re.resize(N)
	im.resize(N)
	var j := 0
	for i in N:
		re[j] = x[i] * _win[i]
		var bit := N >> 1
		while bit and j & bit:
			j ^= bit
			bit >>= 1
		j |= bit
	var size := 2
	while size <= N:
		var half := size >> 1
		var hop := N / size
		for s in range(0, N, size):
			for k in half:
				var c := _cos[k * hop]
				var d := _sin[k * hop]
				var u := s + k
				var v := u + half
				var tr := re[v] * c - im[v] * d
				var ti := re[v] * d + im[v] * c
				re[v] = re[u] - tr
				im[v] = im[u] - ti
				re[u] += tr
				im[u] += ti
		size <<= 1
	var out := PackedFloat32Array()
	out.resize(N / 2)
	for i in N / 2:
		out[i] = sqrt(re[i] * re[i] + im[i] * im[i]) * 4.0 / N
	return out


# ---------- 判定 ----------

## 对照应该按的品格，逐根弦给结论。frets 里 -1 表示这根弦不弹。
## 返回 {ok, strings: [{state, fret}], heard}；state："good" 对 / "open" 没按实，响的是空弦 / "wrong" 按错格 / "weak" 没怎么响 / "off" 不用弹
static func judge(hit: Dictionary, frets: Array) -> Dictionary:
	if frets.count(-1) >= 3:
		return judge_note(hit, frets)
	var pk: Dictionary = hit.peaks
	var want := Chords.pitches(frets)
	var st := []
	for i in 4:
		st.append({state = "off" if frets[i] < 0 else "good", fret = frets[i]})
	var extra := []
	for p in pk:
		if p is String or pk[p] < 0.16 or p > 84:
			continue
		if p in want or p - 12 in want or p - 19 in want or p - 24 in want:
			continue
		extra.append(p)
	extra.sort_custom(func(a, b): return pk[a] > pk[b])
	# 多出来的音归到最可能的那根弦：先看是不是某根该按的弦在响空弦，再看是不是按偏了
	for p in extra:
		var best := -1
		var far := 99
		for i in 4:
			if frets[i] > 0 and p == Chords.OPEN[i] and st[i].state == "good":
				best = i
				far = 0
				break
			var f: int = p - Chords.OPEN[i]
			if frets[i] >= 0 and f >= 0 and absi(f - frets[i]) < far and absi(f - frets[i]) <= 3 and st[i].state == "good":
				best = i
				far = absi(f - frets[i])
		if best >= 0:
			var f: int = p - Chords.OPEN[best]
			st[best] = {state = "open" if f == 0 and frets[best] > 0 else "wrong", fret = f}
	for i in 4:
		if st[i].state == "good" and pk.get(want[i], 0.0) < 0.045:
			st[i].state = "weak"
	var bad := st.filter(func(s): return s.state in ["open", "wrong"]).size()
	var weak := st.filter(func(s): return s.state == "weak").size()
	var out := {ok = bad == 0 and extra.is_empty() and weak <= 1, strings = st, heard = ""}
	if bad >= 2 or (not out.ok and bad == 0):
		out.heard = guess(pk)
	return out


## 单音：看拨弦前后新冒出来的最强的音
static func judge_note(hit: Dictionary, frets: Array) -> Dictionary:
	var i := 0
	while frets[i] < 0:
		i += 1
	var pk: Dictionary = hit.peaks
	var old: Dictionary = hit.before
	var fresh := {}
	var top := 0.0
	for p in pk:
		if p is String:
			continue
		# 之前就在响的音会衰减，扣掉它剩下的部分
		var v: float = pk[p] * pk.top - old.get(p, 0.0) * old.get("top", 0.0) * 0.75
		if v > 0.0:
			fresh[p] = v
			top = maxf(top, v)
	var want: int = Chords.OPEN[i] + frets[i]
	var st := [{state = "off", fret = -1}, {state = "off", fret = -1}, {state = "off", fret = -1}, {state = "off", fret = -1}]
	var ok: bool = fresh.get(want, 0.0) > top * 0.35
	var got := want
	if not ok:
		for p in fresh:
			if fresh[p] == top:
				got = p
		if fresh.get(got - 12, 0.0) > top * 0.12: # 八度泛音有时比基音还响
			got -= 12
		ok = got == want
	var f: int = got - Chords.OPEN[i]
	st[i] = {state = "good" if ok else ("open" if f == 0 else "wrong"), fret = f}
	return {ok = ok, strings = st, heard = "" if ok else where(got)}


## 音高 → 最靠近琴头的弹法，说给人听
static func where(p: int) -> String:
	var best := ""
	var low := 99
	for i in 4:
		var f: int = p - Chords.OPEN[i]
		if f >= 0 and f < low:
			low = f
			best = "%d 弦%s" % [4 - i, "空弦" if f == 0 else "第 %d 格" % f]
	return best


## 听起来最像哪个和弦
static func guess(pk: Dictionary) -> String:
	var best := ""
	var top := 0.0
	for name in Chords.TABLE:
		var want := Chords.pitches(Chords.digits(Chords.TABLE[name][0]))
		var s := 0.0
		for p in pk:
			if p is String or p > 76:
				continue
			var v: float = minf(pk[p], 0.6)
			s += v if p in want else (0.0 if p - 12 in want else -v)
		for p in want:
			if pk.get(p, 0.0) < 0.05:
				s -= 0.3
		if s > top:
			top = s
			best = name
	return best


# ---------- 调音 ----------

## 只认拨弦之后、已经稳住 0.2 秒的音高；说话的音高一直在滑，稳不住
func steady(r: float) -> Dictionary:
	var t := listen_one(r) if _clock - _string < r * 2.5 else {}
	if t.is_empty():
		_track.clear()
		return {}
	_track.append([_clock, t.midi])
	while _clock - _track[0][0] > r * 0.2:
		_track.pop_front()
	var m := _track.map(func(v): return v[1])
	m.sort()
	if _clock - _track[0][0] < r * 0.15 or m[-1] - m[0] > 0.12:
		return {}
	return {midi = m[m.size() / 2]}


## 最近一段声音的单音音高（YIN）
func listen_one(r: float) -> Dictionary:
	if _ring.size() < 1200 or level < 0.22:
		return {}
	var x := _ring.slice(_ring.size() - 1200)
	var lo := int(r / 700.0)
	var hi := int(r / 150.0)
	var w := x.size() - hi - 1
	var d := PackedFloat32Array()
	d.resize(hi + 2)
	d[0] = 1.0
	var acc := 0.0
	for t in range(1, hi + 1):
		var s := 0.0
		for j in range(0, w, 2):
			var e := x[j] - x[j + t]
			s += e * e
		acc += s
		d[t] = s * t / maxf(acc, 1e-12)
		if t > lo and d[t - 1] < 0.12 and d[t] >= d[t - 1]:
			var a := d[t - 2]
			var c := d[t]
			var lag := t - 1 + 0.5 * (a - c) / maxf(a - 2.0 * d[t - 1] + c, 1e-9)
			return {midi = 69.0 + 12.0 * log(r / lag / 440.0) / log(2.0)}
	return {}


# ---------- 虚拟琴 ----------

## 用真实录音拼出一次扫弦（或单音），排队送给耳朵
func strum(frets: Array, up := false, gain := 1.0) -> void:
	var key := str(frets, up, gain)
	if not _made.has(key):
		_made[key] = render(frets, up, gain, 0.016, [0, 0, 0, 0])
	var add: PackedFloat32Array = _made[key]
	for i in _sim.size(): # 重新拨弦会盖掉前一次的余音
		_sim[i] *= 0.25 * exp(-i / 4000.0)
	if _sim.size() < add.size():
		_sim.resize(add.size())
	for i in add.size():
		_sim[i] += add[i]


func render(frets: Array, up: bool, gain: float, gap: float, detune: Array, gains := [1.0, 1.0, 1.0, 1.0]) -> PackedFloat32Array:
	if _wav.is_empty():
		for n in ["067", "060", "064", "069"]:
			var s := AudioStreamWAV.load_from_file("res://assets/uke/%s.wav" % n)
			var raw := s.data
			var v := PackedFloat32Array()
			v.resize(mini(raw.size() / 2, 72000))
			for i in v.size():
				v[i] = raw.decode_s16(i * 2) / 32768.0
			_wav.append(v)
	var out := PackedFloat32Array()
	out.resize(60000)
	var order := 0
	for k in 4:
		var i := 3 - k if up else k
		if frets[i] < 0:
			continue
		var src: PackedFloat32Array = _wav[i]
		var rate := pow(2.0, (frets[i] * 100.0 - [-5.0, -30.0, -30.0, -14.0][i] + detune[i]) / 1200.0)
		var o := int(order * gap * 48000.0)
		order += 1
		var g: float = gain * gains[i] * 0.22
		for j in mini(out.size() - o, int((src.size() - 2) / rate)):
			var q := j * rate
			var n := int(q)
			out[o + j] += (src[n] + (src[n + 1] - src[n]) * (q - n)) * g
	return out
