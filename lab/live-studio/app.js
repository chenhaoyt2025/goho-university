(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const editor = el('editor');
  const workshop = `// %% 时钟
setup({ bpm: 118, bars: 8, level: 0.8 })

// %% FM 音色 · 改 ratio 或 index，运行这个块
synth("wire", ({ctx, out, time, hz, duration, params, start}) => {
  const carrier = ctx.createOscillator()
  const mod = ctx.createOscillator()
  const depth = ctx.createGain()
  const amp = ctx.createGain()
  carrier.frequency.value = hz
  mod.frequency.value = hz * (params.ratio ?? 2)
  depth.gain.setValueAtTime(hz * (params.index ?? 1.8), time)
  depth.gain.exponentialRampToValueAtTime(1, time + duration)
  mod.connect(depth).connect(carrier.frequency)
  amp.gain.setValueAtTime(0, time)
  amp.gain.linearRampToValueAtTime(0.17, time + 0.008)
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.15)
  carrier.connect(amp).connect(out)
  start(mod, time, time + duration + 0.16)
  start(carrier, time, time + duration + 0.16)
})

// %% 鼓组
pattern("drums", (s, bar) => {
  s.hits("kick", [0, 4, 8, 12], 0.8)
  s.hits("hat", euclid(7, 16, bar % 2), 0.5)
})

// %% 旋律 · 改音列或击点数
pattern("wireline", (s, bar) => {
  const notes = [48, 55, 62, 63, 67, 58]
  euclid(5, 16, 2).forEach((step, i) => {
    s.tone(step, seq(notes, i + bar), 1.7, "wire", {ratio: 2.01})
  })
})

// %% 效果 · 改截止频率
fx("lowpass", ({ctx, input, output}) => {
  const filter = ctx.createBiquadFilter()
  filter.frequency.value = 2800
  input.connect(filter).connect(output)
})
`;
  const pieces = new Map();
  pieces.set('workshop', {title:'FM 工坊', genre:'Live coding', source:workshop});
  for (const t of tracks) {
    const settings = { bpm:t.bpm, bars:t.bars, level:t.level, seed:t.seed, room:t.room, echo:t.echo, swing:t.swing ?? 0 };
    const body = t.arrange.toString().replace(/^arrange\(s, bar\)\s*/, '').replace(/^    /gm, '');
    const source = '// %% 时钟与混音\nsetup(' + JSON.stringify(settings, null, 2) +
      ')\n\n// %% 编曲\npattern("main", (s, bar) => ' + body + ')\n';
    pieces.set(t.id, {title:t.title, genre:t.genre, source});
  }

  const storeKey = 'goho-live-studio-v1';
  const drafts = new Map();
  let selected = 'workshop', context, transport, master, revision = 0;
  const volumeGain = () => +el('volume').value === -60 ? 0 : 10 ** (+el('volume').value / 20);
  el('volume').oninput = () => {
    el('db').textContent = +el('volume').value === -60 ? '静音' : el('volume').value + ' dB';
    if (master) master.gain.setTargetAtTime(volumeGain(), context.currentTime, 0.015);
  };
  function message(text, error = false) {
    el('message').textContent = text;
    el('message').classList.toggle('error', error);
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey) || '[]');
    for (const [id, title, source] of saved) {
      if (typeof source !== 'string' || typeof title !== 'string') continue;
      if (!pieces.has(id)) pieces.set(id, { title, genre:'我的作品', source });
      drafts.set(id, source);
    }
  } catch { /* File origins may disable local storage. File export still works. */ }

  function persist() {
    drafts.set(selected, editor.value);
    try { localStorage.setItem(storeKey, JSON.stringify(Array.from(drafts, ([id, source]) => [id, pieces.get(id).title, source]))); }
    catch { message('浏览器无法保存草稿，可导出代码保留修改。', true); }
  }
  function select(id) {
    selected = id;
    const piece = pieces.get(id);
    editor.value = drafts.get(id) ?? piece.source;
    el('title').textContent = piece.title;
    el('genre').textContent = piece.genre;
    for (const button of el('pieces').children) button.querySelector('button').setAttribute('aria-current', String(id === button.dataset.id));
  }
  function addButton(id, piece) {
    const button = document.createElement('button');
    button.dataset.id = id;
    button.append(document.createTextNode(piece.title));
    const subtitle = document.createElement('small');
    subtitle.textContent = piece.genre;
    button.append(subtitle);
    button.onclick = () => select(id);
    const row = document.createElement('div');
    row.className = 'piece';
    row.dataset.id = id;
    const play = document.createElement('button');
    play.className = 'audition';
    play.textContent = '▶';
    play.setAttribute('aria-label', '播放 ' + piece.title);
    play.onclick = () => { select(id); run(false); };
    row.append(button, play);
    el('pieces').append(row);
  }
  for (const [id, p] of pieces) addButton(id, p);
  select(selected);
  editor.oninput = persist;

  function addPiece(title, source) {
    const id = 'piece-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    const piece = { title, source, genre:'我的作品' };
    pieces.set(id, piece);
    addButton(id, piece);
    select(id);
    persist();
  }
  el('new').onclick = () => {
    const name = prompt('作品名称', '新作品');
    if (name?.trim()) addPiece(name.trim(), '// %% 时钟\nsetup({ bpm: 110 })\n\n// %% 乐句\npattern("bass", (s, bar) => {\n  s.hits("kick", [0, 8], 0.8)\n  s.tone(2, seq([36, 39, 43, 41], bar), 4, "sub")\n})\n');
  };
  el('save').onclick = () => {
    const url = URL.createObjectURL(new Blob([editor.value], { type:'text/javascript' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = pieces.get(selected).title + '.js';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  el('open').onclick = () => el('file').click();
  el('file').onchange = async () => {
    const file = el('file').files[0];
    if (!file) return;
    try { addPiece(file.name.replace(/\.(js|txt)$/i, ''), await file.text()); }
    catch (e) { message(e.message, true); }
    el('file').value = '';
  };
  function notify(type, data, bar) {
    if (type === 'error') {
      message(data.message, true);
      if (!transport.latest) { el('clock').textContent = '已停止'; el('voices').textContent = ''; }
      return;
    }
    if (type === 'applied') {
      message('已运行 · ' + pieces.get(data.id).title);
      el('voices').textContent = '声部　' + [...data.score.patterns.keys()].map(n =>
        (data.score.muted.has(n) || (data.score.solo && data.score.solo !== n)) ? n + ' (静音)' : n).join('  /  ');
    }
    el('clock').textContent = pieces.get(data.id).title + ' · ' + data.score.bpm + ' BPM · 小节 ' + (bar % data.score.bars + 1);
  }
  function region() {
    const begin = editor.selectionStart, end = editor.selectionEnd;
    if (begin !== end) return editor.value.slice(begin, end);
    const marks = [...editor.value.matchAll(/^\s*\/\/\s*%%[^\n]*$/gm)].map(match => match.index);
    return editor.value.slice(marks.filter(pos => pos <= begin).pop() ?? 0, marks.find(pos => pos > begin));
  }
  async function run(part) {
    const ticket = ++revision;
    const id = selected;
    try {
      const previous = transport?.latest;
      if (part && previous?.id !== id) throw new Error('请先运行这首作品的全曲，再单独运行代码块。');
      const score = compileScore(part ? region() : editor.value, part ? previous.score : null);
      context ??= new AudioContext();
      await context.resume();
      if (ticket !== revision) return;
      if (!transport) {
        master = context.createGain();
        master.gain.value = volumeGain();
        const ceiling = context.createWaveShaper();
        ceiling.curve = Float32Array.from({length: 2049}, (_, i) => {
          const x = i / 1024 - 1;
          const a = Math.abs(x);
          return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
        });
        master.connect(ceiling).connect(context.destination);
        transport = createTransport(context, master, notify);
      }
      if (transport.latest) message('等待小节边界 · ' + pieces.get(id).title);
      transport.offer(score, id);
    } catch (e) { if (ticket === revision) message(e.message, true); }
  }
  function stop() {
    revision++;
    transport?.stop();
    el('clock').textContent = '已停止';
    el('voices').textContent = '';
    message('已停止全部声部');
  }
  el('run').onclick = () => run(false);
  el('block').onclick = () => run(true);
  el('stop').onclick = stop;
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'Enter') { e.preventDefault(); run(!e.shiftKey); }
      if (e.code === 'Period') { e.preventDefault(); stop(); }
    } else if (e.target === editor && e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
      persist();
    }
  });
})();
