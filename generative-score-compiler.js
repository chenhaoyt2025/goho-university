import { buildTrackSampleTable } from './generative-music-code.js';
import { scoreSchema, startScoreWorker } from './generative-score-worker.js';

const schema = scoreSchema();
const workerScript = `(${startScoreWorker})((${scoreSchema})(), ${buildTrackSampleTable});`;
let active = 0;

// The iframe runs only this relay. Score text travels exclusively as message data.
function startRelay() {
  addEventListener('message', function init(event) {
    if (event.source !== parent) return;
    removeEventListener('message', init);
    const [reply] = event.ports;
    const { script, source } = event.data;
    try {
      const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
      const worker = new Worker(url);
      const timer = setTimeout(() => {
        worker.terminate();
        reply.postMessage({ error: 'Score compilation timed out.' });
      }, 2500);
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        worker.terminate();
        channel.port1.close();
        reply.postMessage(data, data.sampleTable ? [data.sampleTable.table.buffer] : []);
      };
      worker.onerror = () => {
        worker.terminate();
        clearTimeout(timer);
        reply.postMessage({ error: 'Score worker failed to start or execute.' });
      };
      worker.postMessage(source, [channel.port2]);
      URL.revokeObjectURL(url);
    } catch (error) {
      reply.postMessage({ error: String(error.message).slice(0, 512) });
    }
  });
}

function readResult(data, lineCount) {
  if (typeof data?.error === 'string') throw new Error(data.error.slice(0, 512));
  if (typeof data?.json !== 'string' || data.json.length > 2000000) throw new Error('Invalid score result.');
  const raw = JSON.parse(data.json);
  const compiled = schema.parameters(raw);
  const budget = schema.budget();
  if (!Array.isArray(raw.events) || raw.events.length !== compiled.bars) throw new Error('Invalid bar count.');
  compiled.events = raw.events.map(bar => {
    budget.startBar();
    if (!Array.isArray(bar) || bar.length > 256) throw new Error('Invalid bar events.');
    return bar.map(({ kind, args, line }) => {
      args = schema.eventArgs(kind, args);
      budget.add(kind, args);
      if (line !== null) schema.number(line, 'source line', 0, lineCount - 1, true);
      return { kind, args, line };
    });
  });
  if (compiled.xyEnabled) {
    const { phaseCount, motionCount, beatCount, table, peak } = data.sampleTable;
    if (phaseCount !== 512 || motionCount !== 8 || beatCount !== 4 ||
        !(table instanceof Float32Array) || table.length !== 512 * 8 * 4 * 3 ||
        table.buffer.byteLength !== table.byteLength || !table.every(v => Number.isFinite(v) && Math.abs(v) <= 1)) {
      throw new Error('Invalid XY table.');
    }
    compiled.sampleTable = { phaseCount, motionCount, beatCount, table, peak: schema.number(peak, 'peak', 0, 100) };
  }
  return compiled;
}

/** Compile a complete source document to playback data. Rejects on any failed bar or frame. */
export async function compileScore(source) {
  if (typeof source !== 'string' || !source.length || source.length > 131072) {
    throw new Error('Expected 1–131072 characters of score source.');
  }
  if (active >= 2) throw new Error('Score compiler is busy.');
  const lineCount = source.split(/\r\n|[\r\n\u2028\u2029]/).length;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.title = 'Score compiler';
  const nonce = Array.from(crypto.getRandomValues(new Uint32Array(4)), v => v.toString(16).padStart(8, '0')).join('');
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' 'unsafe-eval'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"><script nonce="${nonce}">(${startRelay})();</script>`;
  const channel = new MessageChannel();
  let timeout;
  active++;
  try {
    return await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Score compilation timed out.')), 4000);
      channel.port1.onmessage = ({ data }) => {
        try { resolve(readResult(data, lineCount)); } catch (error) { reject(error); }
      };
      channel.port1.onmessageerror = () => reject(new Error('Unreadable worker reply.'));
      frame.onload = () => {
        try { frame.contentWindow.postMessage({ script: workerScript, source }, '*', [channel.port2]); }
        catch (error) { reject(error); }
      };
      document.documentElement.append(frame);
    });
  } finally {
    clearTimeout(timeout);
    frame.onload = null;
    frame.remove();
    channel.port1.close();
    channel.port2.close();
    active--;
  }
}
