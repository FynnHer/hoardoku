/**
 * The band. Shuffles six sections (a slow air and a quick reel among them), picks who plays the tune, and lets the
 * sea have the stage to itself now and then so hours of play don't wear it out.
 * All sections share one key and last equally long; each file rings on into the next section.
 */
const SECTIONS = {
  harbour: ['fiddle', 'whistle'],
  fairwind: ['concertina', 'fiddle'],
  deepwater: ['cello', 'whistle'],
  lagoon: ['whistle', 'fiddle'],
  moonwatch: ['cello', 'concertina'],
  tavern: ['mandolin', 'whistle'],
};
const WITH_DRUMS = ['harbour', 'fairwind', 'deepwater']; // the drum track is in 6/8
const SECTION_SECONDS = 80 / 3; // 32 beats at 72 a minute
const PREPARE_AHEAD = 8;

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);

export function createMusic(ctx, output, load) {
  let running = false;
  let run = 0;
  let timer = 0;
  let nextAt = 0;
  let preparing = false;
  let left = 0; // sections until the next rest
  let count = 0;
  let recent = [];
  const lastLead = {};
  let progress = 0;
  let sea = null;
  let nextCall = 0;
  const playing = new Set();

  function plan() {
    const first = count === 0;
    const section = first ? 'harbour' : pick(Object.keys(SECTIONS).filter((s) => !recent.includes(s)));
    const leads = SECTIONS[section];
    const lead = leads.find((l) => l !== lastLead[section] && lastLead[section]) ?? pick(leads);
    const solo = !first && Math.random() < 0.2; // backing alone, a breather
    const drums = WITH_DRUMS.includes(section) && count > 0 && Math.random() < 0.25 + 0.6 * progress;
    recent = [section, ...recent].slice(0, 3);
    lastLead[section] = lead;
    return [
      [`${section}-bed`, 1],
      !solo && [`${section}-${lead}`, between(0.8, 1)],
      drums && ['percussion', 0.9],
    ].filter(Boolean);
  }

  function source(buffer, gain, at, fade = 0) {
    const node = ctx.createBufferSource();
    const level = ctx.createGain();
    node.buffer = buffer;
    level.gain.value = gain;
    if (fade) {
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(gain, at + fade);
    }
    node.connect(level).connect(output);
    node.start(at);
    const voice = { node, level };
    playing.add(voice);
    node.onended = () => {
      playing.delete(voice);
      level.disconnect();
    };
    return voice;
  }

  async function prepare() {
    preparing = true;
    const mine = run;
    try {
      if (left === 0) left = 4 + Math.floor(Math.random() * 3);
      const parts = plan();
      const buffers = await Promise.all(parts.map(([name]) => load(`music/${name}.mp3`)));
      if (mine !== run) return;
      const at = Math.max(nextAt, ctx.currentTime + 0.1);
      parts.forEach(([, gain], i) => source(buffers[i], gain, at, count === 0 ? 1.5 : 0));
      count++;
      left--;
      nextAt = at + SECTION_SECONDS + (left === 0 ? between(20, 55) : 0);
    } catch (error) {
      console.warn('Music could not load, trying again later.', error);
      if (mine === run) nextAt = ctx.currentTime + 30;
    } finally {
      if (mine === run) preparing = false;
    }
  }

  /** Waves are filtered noise that swells on its own slow, uneven clock. No file needed. */
  function startSea() {
    const seconds = 7;
    const buffer = ctx.createBuffer(2, seconds * ctx.sampleRate, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      let smooth = 0;
      for (let i = 0; i < data.length; i++) {
        smooth = 0.96 * smooth + 0.04 * (Math.random() * 2 - 1);
        data[i] = smooth * 3;
      }
      // blend the end into the start, so the loop has no click
      const blend = Math.floor(ctx.sampleRate * 0.5);
      for (let i = 0; i < blend; i++) {
        const k = i / blend;
        const end = data.length - blend + i;
        data[end] = data[end] * Math.sqrt(1 - k) + data[i] * Math.sqrt(k);
      }
      buffer.loopFrom = blend / ctx.sampleRate;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    noise.loopStart = buffer.loopFrom;
    noise.loopEnd = seconds;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, ctx.currentTime);
    level.gain.linearRampToValueAtTime(1, ctx.currentTime + 4);
    level.connect(output);
    const nodes = [noise];
    for (const [frequency, base, depth, rate] of [[420, 0.05, 0.035, 0.083], [1500, 0.028, 0.026, 0.117]]) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = 0.5;
      const swell = ctx.createGain();
      swell.gain.value = base;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount).connect(swell.gain);
      noise.connect(filter).connect(swell).connect(level);
      lfo.start();
      nodes.push(lfo);
    }
    noise.start();
    nextCall = ctx.currentTime + between(12, 25);
    return { nodes, level };
  }

  async function farSound() {
    nextCall = ctx.currentTime + between(25, 70);
    const mine = run;
    const buffer = await load(`sfx/${pick(['gull1', 'gull2', 'creak1', 'creak2'])}.mp3`).catch(() => null);
    if (buffer && mine === run) source(buffer, between(0.12, 0.3), ctx.currentTime + 0.05).node.playbackRate.value = between(0.88, 1.1);
  }

  function step() {
    if (ctx.state !== 'running') return;
    if (!preparing && nextAt - ctx.currentTime < PREPARE_AHEAD) prepare();
    if (ctx.currentTime > nextCall) farSound();
  }

  function fadeOut(level, seconds) {
    const now = ctx.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(0, now, seconds / 4);
    return now + seconds;
  }

  return {
    start() {
      if (running) return;
      running = true;
      run++;
      preparing = false;
      count = 0;
      left = 0;
      nextAt = ctx.currentTime + 0.3;
      sea = startSea();
      timer = setInterval(step, 1000);
      step();
    },
    stop(seconds = 0.8) {
      if (!running) return;
      running = false;
      run++;
      clearInterval(timer);
      for (const { node, level } of playing) node.stop(fadeOut(level, seconds));
      const end = fadeOut(sea.level, seconds);
      sea.nodes.forEach((n) => n.stop(end));
    },
    /** 0 to 1: how much of the map is solved. Drums join more often towards the end. */
    setProgress(value) {
      progress = value;
    },
    get playing() {
      return playing.size;
    },
  };
}
