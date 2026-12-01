// Definitions are copied before evaluation, so a rejected edit cannot replace the playing score.
function compileScore(code, previous) {
  const score = {
    bpm: 120, bars: 32, swing: 0, seed: 1, level: 0.85, room: 1.4, echo: 3,
    ...previous,
    patterns: new Map(previous?.patterns), synths: new Map(previous?.synths),
    effects: new Map(previous?.effects), muted: new Set(previous?.muted), solo: previous?.solo ?? null,
  };
  const ranges = { bpm: [20, 400], bars: [1, 4096], swing: [0, 0.9], seed: [0, 4294967295],
    level: [0, 2], room: [0.05, 8], echo: [0, 16] };
  function setup(values) {
    for (const [key, value] of Object.entries(values)) {
      const range = ranges[key];
      if (!range || !Number.isFinite(value) || value < range[0] || value > range[1] ||
          (['bars', 'seed'].includes(key) && !Number.isInteger(value))) throw new Error('无效设置 ' + key + ' = ' + value);
      score[key] = value;
    }
  }
  const define = (map) => (name, fn) => {
    if (typeof name !== 'string' || !name.trim() || typeof fn !== 'function') throw new Error('定义需要名称和函数');
    map.set(name, fn);
  };
  const api = {
    setup, pattern: define(score.patterns), synth: define(score.synths), fx: define(score.effects),
    mute(name, muted = true) { if (muted) score.muted.add(name); else score.muted.delete(name); },
    solo(name = null) { score.solo = name; },
    remove(name) { score.patterns.delete(name); score.muted.delete(name); if (score.solo === name) score.solo = null; },
    seq(values, index) { return values[((index % values.length) + values.length) % values.length]; },
    euclid(hits, steps = 16, rotation = 0) {
      if (!Number.isInteger(steps) || steps < 1 || steps > 1024 || !Number.isInteger(hits) || hits < 0 || hits > steps)
        throw new Error('euclid 的击数和步数无效');
      return Array.from({ length: steps }, (_, i) => i).filter(i => (((i - rotation) * hits % steps) + steps) % steps < hits);
    },
  };
  new Function(...Object.keys(api), '"use strict";\n' + code)(...Object.values(api));
  if (!score.patterns.size) throw new Error('请先定义一个 pattern');
  return score;
}

function createTransport(ctx, destination, notify) {
  let current = null, pending = null, timer = null, bar = 0, nextTime = 0;
  const retiring = new Map();

  function dispose(version) {
    if (!version) return;
    version.gate.disconnect();
    version.player.stop();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    for (const [old, timeout] of retiring) { clearTimeout(timeout); dispose(old); }
    retiring.clear();
    dispose(current);
    dispose(pending);
    current = pending = null;
    bar = 0;
  }

  function tick() {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now > nextTime && current) {
      const span = barTime(current.score);
      const skipped = Math.ceil((now - nextTime) / span);
      nextTime += skipped * span;
      bar += skipped;
    }
    if (nextTime > now + 0.12) return;
    if (pending) {
      const next = pending;
      pending = null;
      try {
        const pieceBar = current?.id === next.id ? bar : 0;
        next.player.schedule(pieceBar % next.score.bars, nextTime);
        bar = pieceBar;
        const old = current;
        current = next;
        if (old) {
          // A held note from the previous bar can outlive an edit to a different part.
          const tailEnd = old.id === next.id
            ? Math.min(nextTime + 12, Math.max(nextTime, old.player.lastRelease) + old.score.room)
            : nextTime;
          old.gate.gain.setValueAtTime(1, tailEnd);
          old.gate.gain.linearRampToValueAtTime(0, tailEnd + 0.018);
          const timeout = setTimeout(() => { dispose(old); retiring.delete(old); }, (tailEnd - now + 0.06) * 1000);
          retiring.set(old, timeout);
        }
        next.gate.gain.setValueAtTime(0, nextTime);
        next.gate.gain.linearRampToValueAtTime(1, nextTime + 0.012);
        notify('applied', next, bar);
      } catch (error) {
        dispose(next);
        notify('error', error);
        if (!current) { stop(); return; }
        scheduleCurrent();
      }
    } else if (current) scheduleCurrent();
    if (current) {
      notify('bar', current, bar);
      bar++;
      nextTime += barTime(current.score);
    }
  }
  function scheduleCurrent() {
    try { current.player.schedule(bar % current.score.bars, nextTime, error => notify('error', error)); }
    catch (error) { stop(); notify('error', error); }
  }
  return {
    get latest() { return pending || current; },
    offer(score, id) {
      const gate = ctx.createGain();
      gate.gain.value = 0;
      const player = makePlayer(ctx, gate, score);
      gate.connect(destination);
      dispose(pending);
      pending = { gate, player, score, id };
      if (timer === null) {
        nextTime = ctx.currentTime + 0.06;
        timer = setInterval(tick, 24);
        tick();
      }
    },
    stop,
  };
}
