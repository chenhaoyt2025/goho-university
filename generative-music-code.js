const mathNames = new Set([
  'abs', 'acos', 'acosh', 'asin', 'asinh', 'atan', 'atan2', 'atanh', 'cbrt', 'ceil', 'clz32',
  'cos', 'cosh', 'exp', 'expm1', 'floor', 'fround', 'hypot', 'imul', 'log', 'log10', 'log1p',
  'log2', 'max', 'min', 'pow', 'round', 'sign', 'sin', 'sinh', 'sqrt', 'tan', 'tanh', 'trunc',
  'PI', 'E', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT1_2', 'SQRT2',
]);
const tokenPattern = /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[A-Za-z_$][\w$]*|===|!==|<=|>=|&&|\|\||\*\*|[+\-*/%(),.?:<>!{};=]/iy;
const precedence = new Map([['||', 1], ['&&', 2], ['===', 3], ['!==', 3], ['<', 4], ['<=', 4], ['>', 4], ['>=', 4], ['+', 5], ['-', 5], ['*', 6], ['/', 6], ['%', 6], ['**', 7]]);

function tokenize(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    if (/\s/.test(source[index])) { index += 1; continue; }
    if (source[index] === '/' && source[index + 1] === '/') {
      index = source.indexOf('\n', index);
      if (index < 0) break;
      continue;
    }
    if (source[index] === '/' && source[index + 1] === '*') {
      const close = source.indexOf('*/', index + 2);
      if (close < 0) throw new Error('Unclosed comment in formula.');
      index = close + 2;
      continue;
    }
    tokenPattern.lastIndex = index;
    const match = tokenPattern.exec(source);
    if (!match) throw new Error(`Unsupported formula character: ${source[index]}`);
    tokens.push(match[0]);
    index = tokenPattern.lastIndex;
  }
  return tokens;
}

function parseExpression(tokens, variables) {
  let cursor = 0;
  const peek = () => tokens[cursor];
  const take = () => tokens[cursor++];
  const expect = (token) => {
    if (take() !== token) throw new Error(`Expected "${token}" in XY formula.`);
  };
  const primary = () => {
    const token = take();
    if (token === undefined) throw new Error('Incomplete XY formula.');
    if (token === '(') {
      const value = binary(0);
      expect(')');
      return value;
    }
    if (token === '+' || token === '-' || token === '!') return { type: 'unary', op: token, value: primary() };
    if (/^(?:\d|\.\d)/.test(token)) return { type: 'number', value: Number(token) };
    if (token === 'Math') {
      expect('.');
      const name = take();
      if (!mathNames.has(name || '') || name === 'random') throw new Error('Only approved deterministic Math functions/constants can be used.');
      if (peek() === '(') {
        take();
        const args = [];
        if (peek() !== ')') {
          do {
            args.push(binary(0));
            if (peek() !== ',') break;
            take();
          } while (true);
        }
        expect(')');
        return { type: 'call', name, args };
      }
      if (!['PI', 'E', 'LN2', 'LN10', 'LOG2E', 'LOG10E', 'SQRT1_2', 'SQRT2'].includes(name)) throw new Error('Math member must be an approved function or constant.');
      return { type: 'constant', name };
    }
    if (!/^[A-Za-z_$]/.test(token) || !variables.has(token)) throw new Error(`Unknown or unsupported formula variable: ${token}`);
    return { type: 'variable', name: token };
  };
  const postfix = () => {
    let node = primary();
    while (peek() === '**') {
      take();
      node = { type: 'binary', op: '**', left: node, right: primary() };
    }
    return node;
  };
  const binary = (minimum) => {
    let left = postfix();
    while (precedence.has(peek()) && precedence.get(peek()) >= minimum) {
      const op = take();
      const level = precedence.get(op);
      const right = binary(level + (op === '**' ? 0 : 1));
      left = { type: 'binary', op, left, right };
    }
    if (minimum === 0 && peek() === '?') {
      take();
      const yes = binary(0);
      expect(':');
      left = { type: 'conditional', test: left, yes, no: binary(0) };
    }
    return left;
  };
  const ast = binary(0);
  if (cursor !== tokens.length) throw new Error(`Unexpected token in XY formula: ${tokens[cursor]}`);
  return ast;
}

function evaluate(node, scope) {
  if (node.type === 'number') return node.value;
  if (node.type === 'variable') return scope[node.name];
  if (node.type === 'constant') return Math[node.name];
  if (node.type === 'call') return Math[node.name](...node.args.map((arg) => evaluate(arg, scope)));
  if (node.type === 'unary') {
    const value = evaluate(node.value, scope);
    return node.op === '-' ? -value : node.op === '+' ? value : !value;
  }
  if (node.type === 'conditional') return evaluate(node.test, scope) ? evaluate(node.yes, scope) : evaluate(node.no, scope);
  const left = evaluate(node.left, scope);
  if (node.op === '&&') return left && evaluate(node.right, scope);
  if (node.op === '||') return left || evaluate(node.right, scope);
  const right = evaluate(node.right, scope);
  switch (node.op) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case '/': return left / right;
    case '%': return left % right;
    case '**': return left ** right;
    case '<': return left < right;
    case '<=': return left <= right;
    case '>': return left > right;
    case '>=': return left >= right;
    case '===': return left === right;
    case '!==': return left !== right;
    default: throw new Error(`Unsupported operator ${node.op}`);
  }
}

function parseSampleBody(body) {
  const tokens = tokenize(body);
  const cursor = { index: 0 };
  const peek = () => tokens[cursor.index];
  const take = () => tokens[cursor.index++];
  const expect = (token) => {
    if (take() !== token) throw new Error(`Expected "${token}" in sample function.`);
  };
  const variables = new Set(['angle', 'motion', 'beat', 'strand']);
  const declarations = [];
  while (peek() === 'const') {
    take();
    const name = take();
    if (!/^[A-Za-z_$][\w$]*$/.test(name || '') || variables.has(name)) throw new Error('Use a new const name for each local formula value.');
    expect('=');
    const expressionTokens = [];
    let nesting = 0;
    while (cursor.index < tokens.length) {
      const token = take();
      if (token === '(') nesting += 1;
      if (token === ')') nesting -= 1;
      if (token === ';' && nesting === 0) break;
      expressionTokens.push(token);
    }
    if (tokens[cursor.index - 1] !== ';') throw new Error('Each const declaration must end with a semicolon.');
    declarations.push({ name, ast: parseExpression(expressionTokens, variables) });
    variables.add(name);
  }
  expect('return');
  expect('{');
  const values = {};
  while (peek() !== '}') {
    const axis = take();
    if (!['x', 'y', 'z'].includes(axis)) throw new Error('Return only x, y and optional z values from sample().');
    expect(':');
    const expressionTokens = [];
    let nesting = 0;
    while (cursor.index < tokens.length) {
      const token = peek();
      if ((token === ',' || token === '}') && nesting === 0) break;
      take();
      if (token === '(') nesting += 1;
      if (token === ')') nesting -= 1;
      expressionTokens.push(token);
    }
    values[axis] = parseExpression(expressionTokens, variables);
    if (peek() === ',') take();
    else break;
  }
  expect('}');
  if (peek() === ';') take();
  if (cursor.index !== tokens.length) throw new Error('sample() may contain local const values followed by one return object.');
  if (!values.x || !values.y) throw new Error('sample() must return both x and y values.');
  return (angle, motion, beat, strand = 0) => {
    const scope = { angle, motion, beat, strand };
    for (const declaration of declarations) scope[declaration.name] = evaluate(declaration.ast, scope);
    return { x: evaluate(values.x, scope), y: evaluate(values.y, scope), z: values.z ? evaluate(values.z, scope) : 0 };
  };
}

function normaliseSampleFunctionSource(source) {
  const text = String(source || '').trim();
  return text.replace(/^sample\s*\(/, 'function sample(');
}

function findFunctionRange(source, name) {
  const text = String(source || '');
  const marker = new RegExp(`function\\s+${name}\\s*\\(`).exec(text);
  if (!marker) return null;
  const start = marker.index;
  const open = text.indexOf('{', start);
  if (open < 0) return null;
  let depth = 0;
  let quote = '';
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = open; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') { blockComment = false; index += 1; }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '/' && next === '/') { lineComment = true; index += 1; continue; }
    if (char === '/' && next === '*') { blockComment = true; index += 1; continue; }
    if (char === '"' || char === "'" || char === '`') { quote = char; continue; }
    if (char === '{') depth += 1;
    if (char === '}' && --depth === 0) return { start, end: index + 1, source: text.slice(start, index + 1) };
  }
  return null;
}

export function extractGenerativeSampleSource(source) {
  const range = findFunctionRange(source, 'sample');
  return range ? normaliseSampleFunctionSource(range.source) : '';
}

export function stripGenerativeSampleSource(source) {
  const range = findFunctionRange(source, 'sample');
  if (!range) return String(source || '').trim();
  return `${String(source).slice(0, range.start)}__GOHO_SAMPLE_FUNCTION__${String(source).slice(range.end)}`.trim();
}

/** Compile a deliberately small, side-effect-free XY formula for live audio use. */
export function compileGenerativeSampleSource(source) {
  const normalised = normaliseSampleFunctionSource(source);
  const match = normalised.match(/^function\s+sample\s*\(\s*angle\s*,\s*motion\s*,\s*beat\s*,\s*strand\s*=\s*0\s*\)\s*\{([\s\S]*)\}\s*;?$/);
  if (!match) throw new Error('Keep the sample(angle, motion, beat, strand = 0) function and its X/Y return value.');
  const sample = parseSampleBody(match[1]);
  for (const motion of [0, 0.8, 2.1]) {
    for (const beat of [0, 0.5, 1]) {
      for (let index = 0; index < 64; index += 1) {
        const point = sample(index * Math.PI / 32, motion, beat, 0);
        if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)
          || Math.abs(point.x) > 100 || Math.abs(point.y) > 100) {
          throw new Error('The XY formula must return finite X/Y values within ±100.');
        }
      }
    }
  }
  return sample;
}

export function buildTrackSampleTable(sample, { phaseCount = 512, motionCount = 8, beatCount = 4 } = {}) {
  const table = new Float32Array(phaseCount * motionCount * beatCount * 3);
  let peak = 0;
  let offset = 0;
  for (let motionIndex = 0; motionIndex < motionCount; motionIndex += 1) {
    const motion = motionIndex * 8 / motionCount;
    for (let beatIndex = 0; beatIndex < beatCount; beatIndex += 1) {
      const beat = beatIndex / Math.max(1, beatCount - 1);
      for (let phaseIndex = 0; phaseIndex < phaseCount; phaseIndex += 1) {
        const point = sample(phaseIndex * Math.PI * 2 / phaseCount, motion, beat, 0);
        const x = Number(point?.x); const y = Number(point?.y); const z = Number(point?.z) || 0;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 100) {
          throw new Error('The XY formula must return finite X/Y/Z values within ±100.');
        }
        table[offset++] = x; table[offset++] = y; table[offset++] = z;
        peak = Math.max(peak, Math.abs(x), Math.abs(y));
      }
    }
  }
  const gain = peak > 1e-6 ? 0.72 / peak : 0;
  for (let index = 0; index < table.length; index += 1) table[index] *= gain;
  return { table, phaseCount, motionCount, beatCount, peak };
}
