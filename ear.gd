extends Node
## 耳朵：听出什么时候拨了弦、每根弦是不是该有的音。
## 麦克风和虚拟琴走同一条链路，所以两种方式判定完全一致。

signal struck(result: Dictionary) ## 拨弦后约 0.2 秒给出 {peaks, before, ago}

const DEC := 4 ## 先降到约 12 kHz，这些乐器的基音都够用
const SKIP := 0.045 ## 秒，跳过拨弦瞬间的噪声
const LATENCY := 0.05 ## 秒，声卡延迟。跟节奏时总说你「晚了」就调大
const OVER := [0, 12, 19, 24, 28, 31] ## 一根弦除了基音还会响这些泛音，高几个半音
const PURE := 0.8 ## 0..1，声音要多像弦才算数。说话被当成琴声就调大，拨了弦没反应就调小

var inst: Node3D ## 正在听哪件乐器
var N := 2048 ## 分析窗。2048 约 170 毫秒，分辨率约 6 Hz，够分开尤克里里的相邻半音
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
var _hits: Array = [] ## 等待分析的拨弦 [第一根弦响的时刻, 最后一根弦响的时刻]
var _env: Array = [] ## 最近若干个 10 毫秒块的响度
var _highs: Array = [] ## 同样 8 块的高频响度
var _loud := 0.0 ## 这一下最响时的高频响度
var _quiet := 0.001 ## 自适应底噪
var _last := -99999
var _string := -99999 ## 最近一次确实是拨弦的时刻
var _track: Array = [] ## 调音时最近 0.2 秒的 [时刻, 音高]
var _seen := false
var _sim := PackedFloat32Array() ## 虚拟琴排队等着被听的声音
var _made := {} ## 拼好的扫弦，同一个和弦不用重算

var _cos := PackedFloat32Array()
var _sin := PackedFloat32Array()
var _win := PackedFloat32Array()


## 换一件乐器来听
func use(x: Node3D) -> void:
	inst = x
	N = x.window
	_cos.clear()
	_made.clear()
	_sim.clear()
	_hits.clear()
	_track.clear()
	tuner = {}


static func hz(midi: float) -> float:
	return 440.0 * pow(2.0, (midi - 69.0) / 12.0)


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
		var h := 0.0
		for i in range(from, from + block): # 滤掉 180 Hz 以下，空调声、碰桌子不算拨弦
			_hp = 0.91 * (_hp + _ring[i] - _prev)
			_prev = _ring[i]
			e += _hp * _hp
			_mid = 0.6 * (_mid + _hp - _prev_hp) # 再滤两道，只剩拨弦那一下的脆响
			_prev_hp = _hp
			_top = 0.35 * (_top + _mid - _prev_mid)
			_prev_mid = _mid
			h += _top * _top
		e = sqrt(e / block)
		h = sqrt(h / block)
		var gap := r * 0.13 * N / 2048.0
		if _env.size() < 8:
			pass
		elif _done - _last <= gap:
			_loud = maxf(_loud, h)
			var up := h / maxf(_highs[-1], _highs[-2])
			if N > 2048 and up > 1.15 and h > _loud * 0.3: # 六根弦扫得慢，后面的还在接着响：算同一下
				_last = maxi(_last, _done - int(gap - r * 0.13))
				if up > 1.3 and _hits: # 等最后一根也响了再分析
					_hits[-1][1] = _done - block
		elif e > _quiet * 3.0:
			var hit: bool = e > _env.min() * 2.0 + _quiet * 1.5
			var at := _done - block
			if N > 2048: # 低音弦余音长，一个周期比 10 毫秒还长，响度和高频都会一跳一跳的；真拨了弦，高频会连着两块都高
				hit = minf(h, _highs[-1]) > _highs.min() * (1.4 if hit else 1.6)
				at -= block
			if hit:
				_last = _done
				_loud = h
				_hits.append([at, at])
		_env.append(e)
		_highs.append(h)
		if _env.size() > 8:
			_env.pop_front()
			_highs.pop_front()
		_quiet = minf(_quiet * 1.0005, clampf(e, 0.0003, 0.002)) # 变安静时立刻跟下去；涨得慢且有上限，否则一直弹会把琴声当成底噪
		level = maxf(level * 0.93, clampf(inverse_lerp(-60.0, -8.0, linear_to_db(e + 0.00001)), 0.0, 1.0))
	if _ring.size() > N * 5:
		_ring = _ring.slice(_ring.size() - N * 5)
	while _hits.size() and _clock - _hits[0][1] >= int(r * SKIP) + N:
		var from: int = _hits[0][1]
		var at: int = _hits.pop_front()[0]
		var s := _ring.size() - (_clock - at)
		var before := {}
		if s - N - 60 >= 0:
			before = peaks(_ring.slice(s - N - 60, s - 60), r)
		var a := s + from - at + int(r * SKIP)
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
var _mid := 0.0
var _prev_hp := 0.0
var _top := 0.0
var _prev_mid := 0.0


## 频谱里的尖峰 → {MIDI 半音: 强度}，最强的为 1。不在半音附近的不要。
## pure：最强的几个尖峰（一根弦算两个，至少 8 个）占总能量多少。弦的音高稳，能量集中成细线；人声会滑，能量是糊的
func peaks(x: PackedFloat32Array, r: float) -> Dictionary:
	var mag := spectrum(x)
	var out := {}
	var top := 0.0
	var low: int = inst.low if inst.low else inst.open.min() - 5
	var high: int = inst.high if inst.high else inst.open.max() + 27
	var lo := maxi(1, int(hz(low - 0.5) / r * N))
	var hi := mini(int(hz(high + 0.5) / r * N), N / 2 - 2)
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
	for k in range(maxi(1, int(hz(low) * 0.765 / r * N)), int(2500.0 / r * N)):
		all += mag[k] * mag[k]
		if mag[k] > mag[k - 1] and mag[k] >= mag[k + 1]:
			tops.append(mag[k - 1] * mag[k - 1] + mag[k] * mag[k] + mag[k + 1] * mag[k + 1])
	tops.sort()
	out["pure"] = tops.slice(-8 if inst.keyed else -maxi(8, inst.open.size() * 2)).reduce(func(a, b): return a + b, 0.0) / maxf(all, 1e-12)
	return out


## 加窗 FFT，返回幅度谱
func spectrum(x: PackedFloat32Array) -> PackedFloat32Array:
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
## 返回 {ok, strings: [{state, fret}], heard}；state："good" 对 / "open" 没按实，响的是空弦 / "wrong" 按错格 / "weak" 没怎么响 / "off" 不用弹 / "more" 不用弹却响了
func judge(hit: Dictionary, frets: Array) -> Dictionary:
	if inst.is_single(frets):
		return judge_note(hit, frets)
	var pk: Dictionary = hit.peaks
	var want: Array = inst.pitches(frets)
	var st := []
	var open: Array = inst.open
	for i in open.size():
		st.append({state = "off" if frets[i] < 0 else "good", fret = frets[i]})
	var extra := []
	var all := range(open.size()).map(func(i): return want[i] if frets[i] >= 0 else open[i]) # 连不用弹的空弦也算上
	var over := func(p: int, by: Array) -> bool: return OVER.any(func(h): return p - h in by) # 是不是 by 里哪个音的泛音
	for p in pk:
		if p is String or pk[p] < 0.16 or p > open.max() + 15 or p in want:
			continue
		if over.call(p, want) and not range(open.size()).any(func(i): return frets[i] > 0 and absi(p - want[i]) == 1 and pk.get(want[i], 0.0) > 0.045 and pk[p] > pk[want[i]] * 2.5): # 泛音不会比旁边该响的音大这么多，那是按偏了
			continue
		if p < 48 and minf(pk.get(p + 12, 0.0), pk.get(p + 19, 0.0)) < 0.04: # 100 赫兹上下没有泛音的，是琴箱自己在嗡，不是弦
			continue
		if p >= 48 and p < 60 and pk[p] < 0.25 and not inst.keyed and (over.call(p + 12, all) or pk.get(p + 12, 0.0) < pk[p] * 0.2): # 200 赫兹上下：不响，又看不出有自己的八度，是琴箱和旁边的弦跟着嗡
			continue
		extra.append(p)
	extra.sort() # 从低到高看，先认出基音，再把它的泛音划掉
	var two := func(p: int) -> float: return pk.get(p, 0.0) + pk.get(p + 12, 0.0) # 连八度一起比，不容易被别的弦的泛音骗
	for i in open.size(): # 不用弹的弦也扫到了：按得没错，提醒一声就行。除非那个音更像是某根该按的弦在响空弦，或者按偏了一格
		if frets[i] >= 0 or inst.keyed:
			continue
		var rest := extra.filter(func(p): return not p - open[i] in OVER or range(open.size()).any(func(k): return frets[k] > 0 and two.call(p) > two.call(want[k]) * (1.0 if p == open[k] else 2.5 if absi(p - want[k]) == 1 else 99.0)))
		if rest.size() < extra.size():
			st[i] = {state = "more", fret = 0}
			extra = rest
	# 多出来的音归到最可能的那根弦。从低音弦认起：它响空弦或偏一格时，听到的多半是八度和十二度，别赖到细弦头上
	var from := [] # 已经找到的，响错的音
	var known := func(p: int) -> bool: return from.any(func(q): return p - q in OVER)
	for i in open.size():
		for q in [open[i], want[i] - 1, want[i] + 1]:
			if frets[i] <= 0 or st[i].state != "good":
				continue
			var up := [q + 12, q + 19].filter(func(p): return p in extra).size()
			var more: float = pk.get(q, 0.0) - pk.get(want[i], 0.0) # 它比该响的那个音还响
			if (q in extra and not known.call(q) or up > 0 and more > 0.0) if q == open[i] else (up == 2 and more >= 0.0):
				st[i] = {state = "open" if q == open[i] else "wrong", fret = q - open[i]}
				from.append(q)
	for p in extra: # 剩下的算到离得最近的那根头上
		if known.call(p):
			continue
		var best := -1
		var far := 4
		for i in open.size():
			var f: int = p - open[i]
			if frets[i] >= 0 and (f >= 0 or inst.keyed) and absi(f - frets[i]) < far and st[i].state == "good":
				best = i
				far = absi(f - frets[i])
		if best >= 0:
			st[best] = {state = "wrong", fret = p - open[best]}
			from.append(p)
	for i in open.size():
		# 110 赫兹以下笔记本麦克风基本听不到，看它的泛音有没有响
		if st[i].state == "good" and (OVER.slice(0, 3) if want[i] < 45 else [0]).all(func(h): return pk.get(want[i] + h, 0.0) < 0.045):
			st[i].state = "weak"
	var bad := st.filter(func(s): return s.state in ["open", "wrong"]).size()
	var weak := st.filter(func(s): return s.state == "weak").size()
	var out := {ok = bad == 0 and extra.is_empty() and weak <= 1, strings = st, heard = ""}
	if bad >= 2 or (bad == 0 and extra.size()): # 只是有几根没响，不算弹成了别的和弦
		out.heard = guess(pk)
	return out


## 单音：看拨弦前后新冒出来的最强的音
func judge_note(hit: Dictionary, frets: Array) -> Dictionary:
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
	var want: int = inst.open[i] + frets[i]
	var st := frets.map(func(_f): return {state = "off", fret = -1})
	var ok: bool = fresh.get(want, 0.0) > top * 0.35
	var got := want
	if not ok:
		for p in fresh:
			if fresh[p] == top:
				got = p
		for d in [12, 19]: # 泛音有时比基音还响；笔记本麦克风听不到低音弦的基音，就靠它别的泛音认
			if got - d >= inst.open.min() and OVER.any(func(h): return fresh.get(got - d + h, 0.0) > top * 0.12 and not h - d in OVER):
				got -= d
				break
		ok = got == want
	var f: int = got - inst.open[i]
	st[i] = {state = "good" if ok else ("open" if f == 0 and not inst.keyed else "wrong"), fret = f}
	return {ok = ok, strings = st, heard = "" if ok else inst.where(got)}


## 听起来最像哪个和弦
func guess(pk: Dictionary) -> String:
	var best := ""
	var top := 0.0
	for name in inst.chords():
		var want: Array = inst.pitches(inst.find(name).frets).filter(func(p): return p >= 0)
		var s := 0.0
		for p in pk:
			if p is String or p > inst.open.max() + 7:
				continue
			var v: float = minf(pk[p], 0.6)
			s += v if p in want else (0.0 if OVER.any(func(h): return p - h in want) else -v)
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
	var lo := int(r / (hz(inst.open.max()) * 1.6))
	var hi := int(r / (hz(inst.open.min()) * 0.573))
	if _ring.size() < hi + 1120 or level < 0.22:
		return {}
	var x := _ring.slice(_ring.size() - hi - 1120)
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
		_made[key] = render(frets, up, gain, 0.016)
	var add: PackedFloat32Array = _made[key]
	for i in _sim.size(): # 重新拨弦会盖掉前一次的余音
		_sim[i] *= 0.25 * exp(-i / 4000.0)
	if _sim.size() < add.size():
		_sim.resize(add.size())
	for i in add.size():
		_sim[i] += add[i]


func render(frets: Array, up: bool, gain: float, gap: float, detune := [], gains := []) -> PackedFloat32Array:
	var out := PackedFloat32Array()
	out.resize(60000)
	var order := 0
	for k in frets.size():
		var i: int = frets.size() - 1 - k if up else k
		if frets[i] < 0:
			continue
		var n0: int = inst.pick(i)
		var src: PackedFloat32Array = inst.raw(n0)
		var rate: float = inst.ratio(i, frets[i] + (detune[i] / 100.0 if detune else 0.0)) * inst.wav(n0).mix_rate / 48000.0
		var o := int(order * gap * 48000.0)
		order += 1
		var g: float = gain * (gains[i] if gains else 1.0) * 0.22
		var long := mini(out.size() - o, int((src.size() - 2) / rate))
		for j in long:
			var q := j * rate
			var n := int(q)
			out[o + j] += (src[n] + (src[n + 1] - src[n]) * (q - n)) * g * minf(1.0, (long - j) / 7200.0) # 结尾渐弱，一刀切断会「啪」一声，被当成又弹了一下
	return out
