/* Two-phone play for the other five games (whack-a-mole, quick maths, colour
   hunter, letter-and-word, butterfly colouring). Pure state machines only: the
   host owns the state, the guest sends acts, both sides render the same object.
   Shared by the public site and the app build, like room.js. */
(function (root) {
  'use strict';

  var PALETTE = [
    { name: 'أحمر', hex: '#e63946' },
    { name: 'أزرق', hex: '#3fa9f5' },
    { name: 'أخضر', hex: '#3fbf5f' },
    { name: 'أصفر', hex: '#ffcc33' }
  ];
  var PAINTS = ['#e63946', '#ff8a3d', '#ffcc33', '#3fbf5f', '#3fa9f5', '#9b6ef3', '#ff5d8f', '#8d5524'];
  var HOLES = 9;

  /* the look of each game, chosen at the start; both phones in a room share it */
  var MAZE_CHARS = {
    mouse: { icon: '🐭', goal: '🧀', tint: '#ffe9f1', name: 'فأر ورا جبنة' },
    rabbit: { icon: '🐰', goal: '🥕', tint: '#ffe9d9', name: 'أرنب ورا جزرة' },
    cow: { icon: '🐮', goal: '🌿', tint: '#e3f7dd', name: 'بقرة ورا برسيم' },
    cat: { icon: '🐱', goal: '🐟', tint: '#e3f0ff', name: 'قطة ورا سمكة' }
  };
  var MOLE_CHARS = {
    mole: { icon: '🐹', tint: '#fff2d6', name: 'خلد' },
    frog: { icon: '🐸', tint: '#ddf6d8', name: 'ضفدع' },
    chick: { icon: '🐤', tint: '#fff6c9', name: 'كتكوت' }
  };
  var CARD_SETS = {
    fruit: { name: 'فواكه', faces: ['🍎', '🍌', '🍇', '🍓', '🍉', '🍑', '🍍', '🥝'] },
    animals: { name: 'حيوانات', faces: ['🐶', '🐱', '🐰', '🐼', '🦁', '🐸', '🐵', '🐷'] },
    cars: { name: 'مواصلات', faces: ['🚗', '🚌', '🚲', '✈️', '🚀', '🚂', '🚕', '🛵'] }
  };
  var XO_SETS = {
    rose: { name: 'وردي وأزرق', x: '#ff5d8f', o: '#3fa9f5' },
    green: { name: 'أخضر وبرتقالي', x: '#3fbf5f', o: '#ff8a3d' },
    violet: { name: 'بنفسجي وذهبي', x: '#9b6ef3', o: '#ffcc33' }
  };
  var CELLS = 16;
  var TARGET = 5;
  var PAINT_OWN = { X: ['w1', 'w3'], O: ['w2', 'w4'] };
  var PAINT_NEUTRAL = ['body', 'head'];

  var LETTER_WORDS = [
    { l: 'أ', items: [['أسد', '🦁'], ['أرنب', '🐰'], ['أناناس', '🍍']] },
    { l: 'ب', items: [['بطة', '🦆'], ['برتقال', '🍊'], ['بيت', '🏠']] },
    { l: 'ت', items: [['تفاح', '🍎'], ['تمساح', '🐊'], ['تاج', '👑']] },
    { l: 'ج', items: [['جمل', '🐪'], ['جزرة', '🥕'], ['جبنة', '🧀']] },
    { l: 'د', items: [['دب', '🐻'], ['ديك', '🐓'], ['دلفين', '🐬']] },
    { l: 'س', items: [['سمكة', '🐟'], ['سيارة', '🚗'], ['ساعة', '⌚']] },
    { l: 'ف', items: [['فيل', '🐘'], ['فراولة', '🍓'], ['فراشة', '🦋']] },
    { l: 'ق', items: [['قمر', '🌙'], ['قلم', '✏️'], ['قطة', '🐱']] },
    { l: 'ك', items: [['كلب', '🐶'], ['كتاب', '📖'], ['كرة', '⚽']] },
    { l: 'ن', items: [['نحلة', '🐝'], ['نجمة', '⭐'], ['نمر', '🐯']] },
    { l: 'ع', items: [['عصفور', '🐦'], ['عنب', '🍇'], ['عين', '👁️']] },
    { l: 'م', items: [['موز', '🍌'], ['مفتاح', '🔑'], ['مظلة', '☂️']] }
  ];

  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(list) {
    var copy = list.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = rnd(i + 1), t = copy[i]; copy[i] = copy[j]; copy[j] = t;
    }
    return copy;
  }
  function who(a) { return a && a.mark === 'O' ? 'O' : 'X'; }
  function other(m) { return m === 'X' ? 'O' : 'X'; }

  function makeMath() {
    var plus = Math.random() < 0.5;
    var a = 2 + rnd(9);
    var b = plus ? 2 + rnd(9) : 1 + rnd(a - 1);
    var answer = plus ? a + b : a - b;
    var values = [answer];
    while (values.length < 4) {
      var delta = 1 + rnd(4);
      var candidate = Math.random() < 0.5 ? answer - delta : answer + delta;
      if (candidate >= 0 && values.indexOf(candidate) === -1) { values.push(candidate); }
    }
    return { a: a, b: b, plus: plus, answer: answer, options: shuffle(values) };
  }

  function makeLetters() {
    var li = rnd(LETTER_WORDS.length);
    var group = LETTER_WORDS[li];
    var correct = group.items[rnd(group.items.length)];
    var pool = [];
    for (var i = 0; i < LETTER_WORDS.length; i++) {
      if (i === li) { continue; }
      for (var j = 0; j < LETTER_WORDS[i].items.length; j++) { pool.push(LETTER_WORDS[i].items[j]); }
    }
    shuffle(pool);
    return { letter: group.l, correct: correct[0], options: shuffle([correct, pool[0], pool[1]]) };
  }

  var GAMES = {
    mole: {
      start: function () { return { ch: 'mole', at: rnd(HOLES), score: 0, left: 30, over: false }; },
      act: function (s, a) {
        if (a.ch) { return { next: { ch: MOLE_CHARS[a.ch] ? a.ch : 'mole', at: s.at, score: s.score, left: s.left, over: s.over }, note: '' }; }
        if (s.over) { return { next: s, note: '' }; }
        if (a.tick) {
          var left = Math.max(0, s.left - 1);
          var over = left === 0;
          return { next: { ch: s.ch || 'mole', at: over ? -1 : s.at, score: s.score, left: left, over: over }, note: over ? 'خلص الوقت. جبتوا ' + s.score + ' نقطة سوا 🎉' : '' };
        }
        if (a.pop) { return { next: { ch: s.ch || 'mole', at: rnd(HOLES), score: s.score, left: s.left, over: false }, note: '' }; }
        if (a.hit !== undefined && a.hit !== null) {
          if (Number(a.hit) !== s.at) { return { next: s, note: '' }; }
          return { next: { ch: s.ch || 'mole', at: rnd(HOLES), score: s.score + 1, left: s.left, over: false }, note: '' };
        }
        return { next: s, note: '' };
      }
    },
    colors: {
      start: function () {
        var cells = [];
        for (var i = 0; i < CELLS; i++) { cells.push(rnd(PALETTE.length)); }
        return { cells: cells, target: rnd(PALETTE.length), score: 0, left: 30, over: false };
      },
      act: function (s, a) {
        if (s.over) { return { next: s, note: '' }; }
        if (a.tick) {
          var left = Math.max(0, s.left - 1);
          var over = left === 0;
          return { next: { cells: s.cells, target: s.target, score: s.score, left: left, over: over }, note: over ? 'خلص الوقت. جبتوا ' + s.score + ' نقطة سوا 🎉' : '' };
        }
        if (a.pop !== undefined && a.pop !== null) {
          var idx = Number(a.pop);
          if (!(idx >= 0 && idx < CELLS)) { return { next: s, note: '' }; }
          var cells = s.cells.slice();
          if (cells[idx] !== s.target) {
            return { next: { cells: cells, target: s.target, score: Math.max(0, s.score - 1), left: s.left, over: false }, note: '' };
          }
          var choices = [];
          for (var k = 0; k < PALETTE.length; k++) { if (k !== s.target) { choices.push(k); } }
          cells[idx] = choices[rnd(choices.length)];
          return { next: { cells: cells, target: s.target, score: s.score + 1, left: s.left, over: false }, note: '' };
        }
        return { next: s, note: '' };
      }
    },
    math: {
      start: function () { return { q: makeMath(), turn: 'X', score: { X: 0, O: 0 }, over: '' }; },
      act: function (s, a) {
        if (s.over) { return { next: s, note: '' }; }
        if (a.restart) { return { next: GAMES.math.start(), note: '' }; }
        var by = who(a);
        if (by !== s.turn) { return { next: s, note: '' }; }
        var score = { X: s.score.X, O: s.score.O };
        if (Number(a.pick) === s.q.answer) {
          score[by] += 1;
          if (score[by] >= TARGET) {
            return { next: { q: s.q, turn: s.turn, score: score, over: by }, note: (by === 'X' ? 'إنت كسبت ' : 'صاحبك كسب ') + TARGET + '–' + score[other(by)] + ' 🎉' };
          }
          return { next: { q: makeMath(), turn: other(by), score: score, over: '' }, note: '' };
        }
        return { next: { q: s.q, turn: other(by), score: score, over: '' }, note: 'الإجابة غلط، الدور اتغيّر.' };
      }
    },
    letters: {
      start: function () { return { q: makeLetters(), turn: 'X', score: { X: 0, O: 0 }, over: '' }; },
      act: function (s, a) {
        if (s.over) { return { next: s, note: '' }; }
        if (a.restart) { return { next: GAMES.letters.start(), note: '' }; }
        var by = who(a);
        if (by !== s.turn) { return { next: s, note: '' }; }
        var score = { X: s.score.X, O: s.score.O };
        if (String(a.pick) === s.q.correct) {
          score[by] += 1;
          if (score[by] >= TARGET) {
            return { next: { q: s.q, turn: s.turn, score: score, over: by }, note: (by === 'X' ? 'إنت كسبت ' : 'صاحبك كسب ') + TARGET + '–' + score[other(by)] + ' 🎉' };
          }
          return { next: { q: makeLetters(), turn: other(by), score: score, over: '' }, note: '' };
        }
        return { next: { q: s.q, turn: other(by), score: score, over: '' }, note: 'غلط، الدور اتغيّر.' };
      }
    },
    paint: {
      start: function () { return { fills: {} }; },
      act: function (s, a) {
        var by = who(a);
        var fills = {}, k;
        for (k in s.fills) { if (Object.prototype.hasOwnProperty.call(s.fills, k)) { fills[k] = s.fills[k]; } }
        if (a.clear) {
          for (var i = 0; i < PAINT_OWN[by].length; i++) { delete fills[PAINT_OWN[by][i]]; }
          return { next: { fills: fills }, note: '' };
        }
        var region = String(a.r || '');
        var colour = String(a.c || '');
        if (PAINT_OWN[by].indexOf(region) === -1 && PAINT_NEUTRAL.indexOf(region) === -1) { return { next: s, note: '' }; }
        if (PAINTS.indexOf(colour) === -1) { return { next: s, note: '' }; }
        fills[region] = colour;
        return { next: { fills: fills }, note: '' };
      }
    }
  };

  function has(game) { return Object.prototype.hasOwnProperty.call(GAMES, game); }
  function start(game) { return has(game) ? GAMES[game].start() : null; }
  function act(game, state, a) {
    if (!has(game) || !state) { return { next: state, note: '' }; }
    return GAMES[game].act(state, a || {});
  }

  root.KGOnline = {
    has: has, start: start, act: act,
    PALETTE: PALETTE, PAINTS: PAINTS, LETTER_WORDS: LETTER_WORDS,
    MAZE_CHARS: MAZE_CHARS, MOLE_CHARS: MOLE_CHARS, CARD_SETS: CARD_SETS, XO_SETS: XO_SETS,
    PAINT_OWN: PAINT_OWN, PAINT_NEUTRAL: PAINT_NEUTRAL, HOLES: HOLES, CELLS: CELLS, TARGET: TARGET
  };
})(typeof window !== 'undefined' ? window : globalThis);
