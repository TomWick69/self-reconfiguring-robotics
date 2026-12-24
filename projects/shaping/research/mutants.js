/* Would the tests of the auditor notice a mistake in the auditor?
 *
 * This program makes the mistakes. It changes tests/audit.js in one place at a time: an operator,
 * a number, a condition, a statement or a name. Each changed auditor then has to face
 * tests/audit-cases.js, which ought to fail.
 *
 * node research/mutants.js        lists all changes
 * node research/mutants.js 598    makes one of them and shows what the tests say */
'use strict';
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  vm = require('node:vm'),
  { spawnSync } = require('node:child_process'),
  ts = require('typescript');
const tests = path.resolve(__dirname, '../tests'),
  source = fs.readFileSync(path.join(tests, 'audit.js'), 'utf8'),
  /** Long enough for the tests on a busy computer. Whoever needs more goes round in circles. */
  PATIENCE = 90000;

const OPERATORS = {
    '<': ['<=', '>='],
    '<=': ['<', '>'],
    '>': ['>=', '<='],
    '>=': ['>', '<'],
    '===': ['!=='],
    '!==': ['==='],
    '+': ['-'],
    '-': ['+'],
    '*': ['+'],
    '/': ['*'],
    '%': ['*'],
    '&&': ['||'],
    '||': ['&&'],
    '+=': ['-=', '='],
  },
  /** Names that a tired programmer could mix up. */
  NAMES = Object.fromEntries(
    (
      'from to, begin end, start target, u v, a b, i j, ex ey, px py, ax bx, ay by, min max, ' +
      'some every, slides wraps, support floor, rests booked'
    )
      .split(', ')
      .map((pair) => pair.split(' '))
      .flatMap(([a, b]) => [
        [a, b],
        [b, a],
      ])
      .concat([
        ['x', 'y'],
        ['y', 'z'],
        ['z', 'x'],
        ['ticks', 'n'],
        ['far', 'id'],
        ['now', 'before'],
      ]),
  ),
  CODES = new Set(
    'input time teleport clearance collision support backbone floor balance target metrics'.split(
      ' ',
    ),
  );

/** Whether a name is only introduced here, so that a change would rename it. */
const introduced = ({ parent, ...node }) =>
  [ts.isVariableDeclaration, ts.isParameter, ts.isBindingElement, ts.isPropertyAssignment].some(
    (is) => is(parent) && parent.name.pos === node.pos,
  ) ||
  ts.isFunctionDeclaration(parent) ||
  ts.isClassDeclaration(parent);

let list;
/** All changes. The place is given by the first and the last character. */
function changes() {
  if (list) return list;
  const tree = ts.createSourceFile('audit.js', source, ts.ScriptTarget.Latest, true),
    found = new Map(),
    text = (node) => node.getText(tree),
    short = (code) => code.replace(/\s+/g, ' ').slice(0, 80);
  const put = (node, code, kind) => {
    const [start, end] = [node.getStart(tree), node.end],
      line = tree.getLineAndCharacterOfPosition(start).line + 1,
      whole = source.slice(0, start) + code + source.slice(end);
    try {
      new vm.Script(whole);
    } catch {
      return;
    }
    if (text(node) !== code)
      found.set(whole, { line, kind, was: short(text(node)), now: short(code), whole });
  };
  const visit = (node) => {
    // Texts for people may say what they like.
    if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) return;
    if (ts.isBinaryExpression(node)) {
      const { left, right, operatorToken: sign } = node;
      for (const other of OPERATORS[text(sign)] ?? []) put(sign, other, 'operator');
      if (['&&', '||'].includes(text(sign)))
        for (const side of [left, right]) put(node, text(side), 'one side only');
    } else if (ts.isPrefixUnaryExpression(node)) put(node, text(node.operand), 'sign dropped');
    else if (ts.isNumericLiteral(node))
      for (const d of [1, -1])
        if (Number(text(node)) + d >= 0) put(node, String(Number(text(node)) + d), 'number');
    if (text(node) === 'true') put(node, 'false', 'flag');
    if (text(node) === 'false') put(node, 'true', 'flag');
    if (ts.isStringLiteral(node) && CODES.has(node.text) && ts.isCallExpression(node.parent))
      put(node, "'wrong'", 'error code');
    if (ts.isIfStatement(node))
      for (const answer of ['true', 'false']) put(node.expression, answer, 'condition');
    if (ts.isConditionalExpression(node))
      for (const way of [node.whenTrue, node.whenFalse]) put(node, text(way), 'condition');
    if (ts.isExpressionStatement(node) && !ts.isStringLiteral(node.expression))
      put(node, ';', 'statement dropped');
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression } = node.expression;
      if (['filter', 'reverse', 'slice'].includes(name.text))
        put(node, text(expression), 'call dropped');
    }
    if (ts.isIdentifier(node) && Object.hasOwn(NAMES, node.text) && !introduced(node)) {
      const other = NAMES[node.text];
      put(
        node,
        ts.isShorthandPropertyAssignment(node.parent) ? node.text + ': ' + other : other,
        'name',
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return (list = [...found.values()]);
}

/** Let the tests run on one changed auditor. */
function face(i) {
  const { whole, ...change } = changes()[i],
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mutant-'));
  fs.writeFileSync(path.join(folder, 'audit.js'), whole);
  fs.copyFileSync(path.join(tests, 'audit-cases.js'), path.join(folder, 'audit-cases.js'));
  // A change may also fill the memory without end.
  const { status, error, stdout, stderr } = spawnSync(
    process.execPath,
    ['--max-old-space-size=900', path.join(folder, 'audit-cases.js')],
    { encoding: 'utf8', timeout: PATIENCE, killSignal: 'SIGKILL' },
  );
  fs.rmSync(folder, { recursive: true });
  const outcome =
    status === 0
      ? 'missed'
      : /** @type {any} */ (error)?.code === 'ETIMEDOUT'
        ? 'hangs'
        : stderr.includes('AssertionError')
          ? 'noticed'
          : 'crashes';
  return { row: { change: i, ...change, outcome }, said: stdout + stderr };
}

module.exports = { changes, face };
if (require.main === module) {
  if (process.argv[2]) {
    const { row, said } = face(Number(process.argv[2]));
    console.log(row, '\n' + said);
  } else {
    changes().forEach(({ line, kind, was, now }, i) =>
      console.log(`${i} · line ${line} · ${kind} · ${was}  ->  ${now}`),
    );
  }
}
