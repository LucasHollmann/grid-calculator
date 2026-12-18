// Motor de fórmulas e grade reativa do Grid Calculator.
// Sem dependências externas; exposto em window.GC para uso por app.js.
(function () {
  'use strict';

  const COLS = 20;
  const ROWS = 20;
  const COL_LETTERS = 'ABCDEFGHIJKLMNOPQRST';

  function colIndexToLetter(i) {
    return COL_LETTERS[i];
  }
  function colLetterToIndex(letter) {
    return COL_LETTERS.indexOf(letter.toUpperCase());
  }
  function cellId(colIndex, rowIndex) {
    return `${colIndexToLetter(colIndex)}${rowIndex + 1}`;
  }
  function parseCellId(id) {
    const m = /^([A-Ta-t])(\d+)$/.exec(id);
    if (!m) return null;
    const col = colLetterToIndex(m[1]);
    const row = parseInt(m[2], 10) - 1;
    if (row < 0 || row >= ROWS) return null;
    return { col, row };
  }
  const CELL_REF_RE = /^[A-Ta-t](1\d|20|[1-9])$/;
  function isCellRefToken(text) {
    return CELL_REF_RE.test(text);
  }

  // ---------------------------------------------------------------------
  // Tokenizer
  // ---------------------------------------------------------------------
  function tokenize(src) {
    const tokens = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        i++;
        continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        let start = i;
        while (i < n && /[0-9]/.test(src[i])) i++;
        if (src[i] === '.') {
          i++;
          while (i < n && /[0-9]/.test(src[i])) i++;
        }
        if (src[i] === 'e' || src[i] === 'E') {
          let look = i + 1;
          if (src[look] === '+' || src[look] === '-') look++;
          if (/[0-9]/.test(src[look] || '')) {
            i = look;
            while (i < n && /[0-9]/.test(src[i])) i++;
          }
        }
        tokens.push({ type: 'NUMBER', value: parseFloat(src.slice(start, i)) });
        continue;
      }
      if (/[A-Za-z]/.test(c)) {
        let start = i;
        while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++;
        tokens.push({ type: 'IDENT', value: src.slice(start, i) });
        continue;
      }
      if ('+-*/^%(),'.includes(c)) {
        tokens.push({ type: c, value: c });
        i++;
        continue;
      }
      throw new FormulaError(`Caractere inesperado: "${c}"`);
    }
    tokens.push({ type: 'EOF', value: null });
    return tokens;
  }

  class FormulaError extends Error {}

  // ---------------------------------------------------------------------
  // Parser (recursive descent) -> AST
  // ---------------------------------------------------------------------
  const FUNCTIONS = new Set([
    'SQRT', 'ABS', 'ROUND', 'FLOOR', 'CEIL', 'MIN', 'MAX', 'POW',
    'LOG', 'LOG10', 'LN', 'EXP', 'SIN', 'COS', 'TAN',
    'DATE', 'TODAY', 'DATEADD', 'DAYS',
  ]);
  const CONSTANTS = new Set(['PI', 'E']);

  function parse(tokens) {
    let pos = 0;
    function peek() {
      return tokens[pos];
    }
    function next() {
      return tokens[pos++];
    }
    function expect(type) {
      const t = next();
      if (t.type !== type) {
        throw new FormulaError(`Esperava "${type}" mas encontrou "${t.value ?? t.type}"`);
      }
      return t;
    }

    function parseExpression() {
      let node = parseTerm();
      for (;;) {
        const t = peek();
        if (t.type === '+' || t.type === '-') {
          next();
          const right = parseTerm();
          node = { kind: 'Binary', op: t.type, left: node, right };
        } else break;
      }
      return node;
    }

    function parseTerm() {
      let node = parsePower();
      for (;;) {
        const t = peek();
        if (t.type === '*' || t.type === '/') {
          next();
          const right = parsePower();
          node = { kind: 'Binary', op: t.type, left: node, right };
        } else break;
      }
      return node;
    }

    function parsePower() {
      const base = parseUnary();
      if (peek().type === '^') {
        next();
        const exp = parsePower(); // right-associative
        return { kind: 'Binary', op: '^', left: base, right: exp };
      }
      return base;
    }

    function parseUnary() {
      const t = peek();
      if (t.type === '-' || t.type === '+') {
        next();
        const operand = parseUnary();
        return { kind: 'Unary', op: t.type, operand };
      }
      return parsePostfix();
    }

    function parsePostfix() {
      let node = parsePrimary();
      while (peek().type === '%') {
        next();
        node = { kind: 'Percent', operand: node };
      }
      return node;
    }

    function parsePrimary() {
      const t = peek();
      if (t.type === 'NUMBER') {
        next();
        return { kind: 'Num', value: t.value };
      }
      if (t.type === '(') {
        next();
        const inner = parseExpression();
        expect(')');
        return inner;
      }
      if (t.type === 'IDENT') {
        next();
        const name = t.value;
        if (peek().type === '(') {
          next();
          const args = [];
          if (peek().type !== ')') {
            args.push(parseExpression());
            while (peek().type === ',') {
              next();
              args.push(parseExpression());
            }
          }
          expect(')');
          const upper = name.toUpperCase();
          if (!FUNCTIONS.has(upper)) {
            throw new FormulaError(`Função desconhecida: ${name}`);
          }
          return { kind: 'Call', name: upper, args };
        }
        if (isCellRefToken(name)) {
          const norm = name[0].toUpperCase() + name.slice(1);
          return { kind: 'CellRef', id: norm };
        }
        const upper = name.toUpperCase();
        if (CONSTANTS.has(upper)) {
          return { kind: 'Const', name: upper };
        }
        if (FUNCTIONS.has(upper)) {
          throw new FormulaError(`Função "${name}" precisa de parênteses, ex.: ${name}()`);
        }
        throw new FormulaError(`Identificador desconhecido: ${name}`);
      }
      throw new FormulaError(`Expressão inválida próxima de "${t.value ?? t.type}"`);
    }

    if (peek().type === 'EOF') {
      throw new FormulaError('Fórmula vazia');
    }
    const ast = parseExpression();
    expect('EOF');
    return ast;
  }

  function parseFormula(text) {
    const trimmed = text.trim();
    const withoutEquals = trimmed.startsWith('=') ? trimmed.slice(1) : trimmed;
    return parse(tokenize(withoutEquals));
  }

  // ---------------------------------------------------------------------
  // Static analysis: collect cell references from an AST
  // ---------------------------------------------------------------------
  function collectRefs(ast, out) {
    out = out || new Set();
    switch (ast.kind) {
      case 'CellRef':
        out.add(ast.id);
        break;
      case 'Binary':
        collectRefs(ast.left, out);
        collectRefs(ast.right, out);
        break;
      case 'Unary':
      case 'Percent':
        collectRefs(ast.operand, out);
        break;
      case 'Call':
        ast.args.forEach((a) => collectRefs(a, out));
        break;
      default:
        break;
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // Date helpers: dates are represented internally as integer day-counts
  // (days since the Unix epoch, UTC) to make arithmetic trivial.
  // ---------------------------------------------------------------------
  const MS_PER_DAY = 86400000;
  function makeDateDays(y, m, d) {
    const ms = Date.UTC(y, m - 1, d);
    if (Number.isNaN(ms)) throw new FormulaError('Data inválida');
    return Math.round(ms / MS_PER_DAY);
  }
  function todayDays() {
    const now = new Date();
    return makeDateDays(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  function formatDateDays(days) {
    const d = new Date(days * MS_PER_DAY);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = d.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  // ---------------------------------------------------------------------
  // Values: { type: 'number'|'date', value: number }
  // ---------------------------------------------------------------------
  function numVal(v) {
    if (!Number.isFinite(v)) throw new FormulaError('Resultado numérico inválido');
    return { type: 'number', value: v };
  }
  function dateVal(v) {
    return { type: 'date', value: v };
  }

  function requireNumber(v, context) {
    if (v.type !== 'number') {
      throw new FormulaError(`Era esperado um número em ${context}, mas o valor é uma data`);
    }
    return v.value;
  }

  function applyBinary(op, l, r) {
    if (l.type === 'number' && r.type === 'number') {
      switch (op) {
        case '+': return numVal(l.value + r.value);
        case '-': return numVal(l.value - r.value);
        case '*': return numVal(l.value * r.value);
        case '/':
          if (r.value === 0) throw new FormulaError('Divisão por zero');
          return numVal(l.value / r.value);
        case '^': return numVal(Math.pow(l.value, r.value));
        default: throw new FormulaError(`Operador desconhecido: ${op}`);
      }
    }
    // At least one operand is a date.
    if (op === '+') {
      if (l.type === 'date' && r.type === 'number') return dateVal(Math.round(l.value + r.value));
      if (l.type === 'number' && r.type === 'date') return dateVal(Math.round(r.value + l.value));
      throw new FormulaError('Não é possível somar duas datas');
    }
    if (op === '-') {
      if (l.type === 'date' && r.type === 'number') return dateVal(Math.round(l.value - r.value));
      if (l.type === 'date' && r.type === 'date') return numVal(l.value - r.value);
      throw new FormulaError('Não é possível subtrair uma data de um número');
    }
    throw new FormulaError(`Operador "${op}" não é válido para datas`);
  }

  function evalAst(ast, resolveRef) {
    switch (ast.kind) {
      case 'Num':
        return numVal(ast.value);
      case 'Const':
        if (ast.name === 'PI') return numVal(Math.PI);
        if (ast.name === 'E') return numVal(Math.E);
        throw new FormulaError(`Constante desconhecida: ${ast.name}`);
      case 'CellRef':
        return resolveRef(ast.id);
      case 'Unary': {
        const v = evalAst(ast.operand, resolveRef);
        const n = requireNumber(v, 'operação unária');
        return numVal(ast.op === '-' ? -n : n);
      }
      case 'Percent': {
        const v = evalAst(ast.operand, resolveRef);
        const n = requireNumber(v, '"%"');
        return numVal(n / 100);
      }
      case 'Binary': {
        const l = evalAst(ast.left, resolveRef);
        const r = evalAst(ast.right, resolveRef);
        return applyBinary(ast.op, l, r);
      }
      case 'Call':
        return evalCall(ast, resolveRef);
      default:
        throw new FormulaError(`Nó de AST desconhecido: ${ast.kind}`);
    }
  }

  function evalArgsAsNumbers(ast, resolveRef, min, max) {
    const vals = ast.args.map((a) => evalAst(a, resolveRef));
    if (vals.length < min || (max != null && vals.length > max)) {
      throw new FormulaError(`${ast.name}() espera ${min === max ? min : `${min}-${max ?? '∞'}`} argumento(s)`);
    }
    return vals.map((v) => requireNumber(v, `${ast.name}()`));
  }

  function evalCall(ast, resolveRef) {
    const name = ast.name;
    switch (name) {
      case 'SQRT': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        if (x < 0) throw new FormulaError('Raiz de número negativo');
        return numVal(Math.sqrt(x));
      }
      case 'ABS': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.abs(x));
      }
      case 'ROUND': {
        const nums = evalArgsAsNumbers(ast, resolveRef, 1, 2);
        const digits = nums.length > 1 ? nums[1] : 0;
        const factor = Math.pow(10, digits);
        return numVal(Math.round(nums[0] * factor) / factor);
      }
      case 'FLOOR': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.floor(x));
      }
      case 'CEIL': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.ceil(x));
      }
      case 'MIN': {
        const nums = evalArgsAsNumbers(ast, resolveRef, 1, null);
        return numVal(Math.min(...nums));
      }
      case 'MAX': {
        const nums = evalArgsAsNumbers(ast, resolveRef, 1, null);
        return numVal(Math.max(...nums));
      }
      case 'POW': {
        const [x, y] = evalArgsAsNumbers(ast, resolveRef, 2, 2);
        return numVal(Math.pow(x, y));
      }
      case 'LOG': {
        const nums = evalArgsAsNumbers(ast, resolveRef, 1, 2);
        if (nums[0] <= 0) throw new FormulaError('Logaritmo de número não positivo');
        if (nums.length === 2) return numVal(Math.log(nums[0]) / Math.log(nums[1]));
        return numVal(Math.log10(nums[0]));
      }
      case 'LOG10': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        if (x <= 0) throw new FormulaError('Logaritmo de número não positivo');
        return numVal(Math.log10(x));
      }
      case 'LN': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        if (x <= 0) throw new FormulaError('Logaritmo de número não positivo');
        return numVal(Math.log(x));
      }
      case 'EXP': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.exp(x));
      }
      case 'SIN': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.sin(x));
      }
      case 'COS': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.cos(x));
      }
      case 'TAN': {
        const [x] = evalArgsAsNumbers(ast, resolveRef, 1, 1);
        return numVal(Math.tan(x));
      }
      case 'DATE': {
        const [y, m, d] = evalArgsAsNumbers(ast, resolveRef, 3, 3);
        return dateVal(makeDateDays(y, m, d));
      }
      case 'TODAY': {
        if (ast.args.length !== 0) throw new FormulaError('TODAY() não recebe argumentos');
        return dateVal(todayDays());
      }
      case 'DATEADD': {
        if (ast.args.length !== 2) throw new FormulaError('DATEADD(data, dias) espera 2 argumentos');
        const base = evalAst(ast.args[0], resolveRef);
        const days = evalAst(ast.args[1], resolveRef);
        if (base.type !== 'date') throw new FormulaError('DATEADD: primeiro argumento deve ser uma data');
        const n = requireNumber(days, 'DATEADD()');
        return dateVal(Math.round(base.value + n));
      }
      case 'DAYS': {
        if (ast.args.length !== 2) throw new FormulaError('DAYS(data1, data2) espera 2 argumentos');
        const a = evalAst(ast.args[0], resolveRef);
        const b = evalAst(ast.args[1], resolveRef);
        if (a.type !== 'date' || b.type !== 'date') {
          throw new FormulaError('DAYS() espera duas datas');
        }
        return numVal(b.value - a.value);
      }
      default:
        throw new FormulaError(`Função desconhecida: ${name}`);
    }
  }

  // ---------------------------------------------------------------------
  // Pretty printer (used to show raw formula and "resolved" formula with
  // references substituted by their current values).
  // ---------------------------------------------------------------------
  const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };
  function printAst(ast, leafFormatter) {
    function go(node) {
      switch (node.kind) {
        case 'Num':
          return { text: formatNumber(node.value), prec: 10 };
        case 'Const':
          return { text: node.name === 'PI' ? 'π' : 'e', prec: 10 };
        case 'CellRef':
          return { text: leafFormatter(node.id), prec: 10 };
        case 'Unary': {
          const operand = go(node.operand);
          const text = `${node.op}${wrap(operand, 5)}`;
          return { text, prec: 5 };
        }
        case 'Percent': {
          const operand = go(node.operand);
          return { text: `${wrap(operand, 9)}%`, prec: 9 };
        }
        case 'Call': {
          const args = node.args.map((a) => go(a).text).join(', ');
          const label = node.name === 'TODAY' ? 'TODAY' : node.name;
          return { text: `${label}(${args})`, prec: 10 };
        }
        case 'Binary': {
          const p = PREC[node.op];
          const l = go(node.left);
          const r = go(node.right);
          const leftText = node.op === '^' ? wrap(l, p + 1) : wrap(l, p);
          const rightText = node.op === '^' ? wrap(r, p) : wrap(r, p + 1);
          return { text: `${leftText} ${node.op} ${rightText}`, prec: p };
        }
        default:
          return { text: '?', prec: 10 };
      }
    }
    function wrap(node, minPrec) {
      return node.prec < minPrec ? `(${node.text})` : node.text;
    }
    return go(ast).text;
  }

  function formatNumber(n) {
    if (Object.is(n, -0)) n = 0;
    if (Number.isInteger(n)) return String(n);
    return parseFloat(n.toFixed(10)).toString();
  }

  function formatValue(v) {
    if (!v) return '';
    if (v.type === 'number') return formatNumber(v.value);
    if (v.type === 'date') return formatDateDays(v.value);
    return '';
  }

  // ---------------------------------------------------------------------
  // Grid: reactive dependency graph of cells
  // ---------------------------------------------------------------------
  class Grid {
    constructor() {
      this.cells = new Map();
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const id = cellId(c, r);
          this.cells.set(id, this.emptyCell());
        }
      }
    }

    emptyCell() {
      return {
        formula: '',
        ast: null,
        type: 'empty',
        value: null,
        error: null,
        deps: new Set(),
        dependents: new Set(),
      };
    }

    get(id) {
      return this.cells.get(id);
    }

    // Returns {ok:true} or {ok:false, message}
    setFormula(id, formulaText) {
      const cell = this.cells.get(id);
      if (!cell) return { ok: false, message: 'Célula inválida' };
      const trimmed = (formulaText || '').trim();

      if (trimmed === '') {
        this.clearCell(id);
        return { ok: true };
      }

      let ast;
      try {
        ast = parseFormula(trimmed);
      } catch (e) {
        cell.formula = trimmed;
        cell.ast = null;
        cell.type = 'error';
        cell.value = null;
        cell.error = e instanceof FormulaError ? e.message : String(e);
        this.unlinkDeps(id);
        this.recalcSubgraph(id);
        return { ok: true };
      }

      const refs = collectRefs(ast);
      if (refs.has(id)) {
        return { ok: false, message: 'Uma célula não pode referenciar a si mesma' };
      }
      for (const refId of refs) {
        if (!this.cells.has(refId)) {
          return { ok: false, message: `Referência inválida: ${refId}` };
        }
      }
      if (this.wouldCreateCycle(id, refs)) {
        return { ok: false, message: 'Essa fórmula criaria uma referência circular' };
      }

      this.unlinkDeps(id);
      cell.formula = trimmed;
      cell.ast = ast;
      cell.deps = refs;
      for (const refId of refs) {
        this.cells.get(refId).dependents.add(id);
      }
      this.recalcSubgraph(id);
      return { ok: true };
    }

    clearCell(id) {
      const cell = this.cells.get(id);
      this.unlinkDeps(id);
      cell.formula = '';
      cell.ast = null;
      cell.type = 'empty';
      cell.value = null;
      cell.error = null;
      this.recalcSubgraph(id);
    }

    unlinkDeps(id) {
      const cell = this.cells.get(id);
      for (const depId of cell.deps) {
        const dep = this.cells.get(depId);
        if (dep) dep.dependents.delete(id);
      }
      cell.deps = new Set();
    }

    // Would adding edges id -> refs (id depends on each ref) create a cycle?
    // A cycle exists if `id` is reachable from any ref by following
    // dependency edges (ref -> ref.deps -> ...).
    wouldCreateCycle(id, refs) {
      const visited = new Set();
      const stack = [...refs];
      while (stack.length) {
        const cur = stack.pop();
        if (cur === id) return true;
        if (visited.has(cur)) continue;
        visited.add(cur);
        const cell = this.cells.get(cur);
        if (!cell) continue;
        for (const d of cell.deps) stack.push(d);
      }
      return false;
    }

    // Recalculate `id` and every cell that (transitively) depends on it,
    // in topological order.
    recalcSubgraph(startId) {
      const affected = new Set();
      const queue = [startId];
      while (queue.length) {
        const cur = queue.shift();
        if (affected.has(cur)) continue;
        affected.add(cur);
        const cell = this.cells.get(cur);
        for (const dep of cell.dependents) queue.push(dep);
      }

      const inDegree = new Map();
      for (const id of affected) inDegree.set(id, 0);
      for (const id of affected) {
        const cell = this.cells.get(id);
        for (const dep of cell.dependents) {
          if (affected.has(dep)) inDegree.set(dep, (inDegree.get(dep) || 0) + 1);
        }
      }

      const ready = [...affected].filter((id) => inDegree.get(id) === 0);
      const order = [];
      while (ready.length) {
        const id = ready.shift();
        order.push(id);
        const cell = this.cells.get(id);
        for (const dep of cell.dependents) {
          if (!affected.has(dep)) continue;
          inDegree.set(dep, inDegree.get(dep) - 1);
          if (inDegree.get(dep) === 0) ready.push(dep);
        }
      }

      // `startId` has no in-edges from within `affected` (its own deps live
      // outside the dependents-closure), so it is always first in `order`.
      for (const id of order) {
        this.evaluateCell(id);
      }
    }

    evaluateCell(id) {
      const cell = this.cells.get(id);
      if (!cell.ast) {
        if (cell.formula === '') {
          cell.type = 'empty';
          cell.value = null;
          cell.error = null;
        }
        return;
      }
      try {
        const refTypes = new Map();
        for (const refId of cell.deps) {
          const dep = this.cells.get(refId);
          if (dep.type === 'error') {
            throw new FormulaError(`${refId} contém um erro`);
          }
          if (dep.type === 'empty') continue;
          refTypes.set(dep.type, (refTypes.get(dep.type) || 0) + 1);
        }
        if (refTypes.size > 1) {
          throw new FormulaError('Fórmula combina referências de tipos diferentes (número e data)');
        }

        const resolveRef = (refId) => {
          const dep = this.cells.get(refId);
          if (dep.type === 'empty') {
            throw new FormulaError(`Célula ${refId} está vazia`);
          }
          return { type: dep.type, value: dep.value };
        };

        const result = evalAst(cell.ast, resolveRef);
        cell.type = result.type;
        cell.value = result.value;
        cell.error = null;
      } catch (e) {
        cell.type = 'error';
        cell.value = null;
        cell.error = e instanceof FormulaError ? e.message : String(e);
      }
    }

    // Raw formula with references shown as cell ids, e.g. "A1 + B1".
    rawDisplay(id) {
      const cell = this.cells.get(id);
      if (!cell.ast) return cell.formula;
      return printAst(cell.ast, (refId) => refId);
    }

    // Resolved formula with references substituted by their current value,
    // e.g. "2 + 3". Pairs with the final result to build "2 + 3 = 5".
    resolvedDisplay(id) {
      const cell = this.cells.get(id);
      if (!cell.ast) return cell.formula;
      return printAst(cell.ast, (refId) => {
        const dep = this.cells.get(refId);
        if (dep.type === 'empty') return '∅';
        if (dep.type === 'error') return '#ERRO';
        return formatValue({ type: dep.type, value: dep.value });
      });
    }

    displayValue(id) {
      const cell = this.cells.get(id);
      if (cell.type === 'empty') return '';
      if (cell.type === 'error') return '#ERRO';
      return formatValue({ type: cell.type, value: cell.value });
    }
  }

  window.GC = {
    COLS,
    ROWS,
    COL_LETTERS,
    colIndexToLetter,
    colLetterToIndex,
    cellId,
    parseCellId,
    isCellRefToken,
    Grid,
    FormulaError,
    formatNumber,
    formatDateDays,
    makeDateDays,
  };
})();
