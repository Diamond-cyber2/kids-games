/* Room-code play for the five extra games on the public site: same panel look
   as the first three games, host-authoritative state from online5.js. */
(function () {
  'use strict';
  var K = window.KGOnline, R = window.KGRoom;
  if (!K || !R) { return; }
  var $ = function (id) { return document.getElementById(id); };

  var GAMES = ['mole', 'math', 'colors', 'letters', 'paint'];
  var VIEW = { mole: 'view-mole', math: 'view-math', colors: 'view-colors', letters: 'view-letters', paint: 'view-paint' };
  var SOLO = {
    mole: ['mole-start', 'mole-result'],
    math: ['math-start', 'math-result'],
    colors: ['colors-start', 'colors-result'],
    letters: ['letters-start', 'letters-result'],
    paint: ['paint-clear']
  };
  var VERSUS = { math: 1, letters: 1 };
  var HINT = {
    mole: 'الخلد بيطلع عندكم الاتنين في نفس الوقت، واللي يضرب الأول بياخد النقطة — والنقط بتتحسب ليكم سوا.',
    math: 'بالإجابة على الدور: كل واحد بيجاوب سؤال، واللي يوصل ٥ نقط الأول يكسب.',
    colors: 'البالونات واحدة عندكم الاتنين، والنقط بتتحسب ليكم سوا.',
    letters: 'بالإجابة على الدور: كل واحد بيختار الصورة الصح، واللي يوصل ٥ نقط الأول يكسب.',
    paint: 'بتلوّنوا الفراشة سوا: إنت عليك الجناحين الشمال، وصاحبك عليه اليمين.'
  };

  var ON = { room: null, game: null, role: null, phase: 'idle', peer: false, code: '', note: '', state: null, timers: [], colour: K.PAINTS[0] };

  /* ---------- panel ---------- */
  function btn(cls, on, g, label, extra) {
    return '<button type="button" class="btn ' + cls + '" data-on5="' + on + '" data-g="' + g + '"' + (extra || '') + '>' + label + '</button>';
  }

  function panelHtml(g) {
    if (ON.game !== g || ON.phase === 'idle') {
      return btn('btn-secondary', 'open', g, 'العب مع صاحبك على تليفونين 📱');
    }
    if (ON.phase === 'choose') {
      return '<div class="onbox"><p class="onhint">' + HINT[g] + '</p>' +
        '<div class="onrow">' + btn('btn-primary', 'create', g, 'اعمل غرفة') + btn('btn-secondary', 'join', g, 'ادخل بكود') + '</div>' +
        '<button type="button" class="onback" data-on5="leave" data-g="' + g + '">إلغاء</button></div>';
    }
    if (ON.phase === 'entry') {
      return '<div class="onbox"><p class="onhint">اكتب الكود اللي صاحبك بعته.</p>' +
        '<div class="onrow"><input class="oncode" id="on5-code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" aria-label="كود الغرفة">' +
        btn('btn-primary', 'go', g, 'ادخل') + '</div>' +
        '<button type="button" class="onback" data-on5="leave" data-g="' + g + '">إلغاء</button></div>';
    }
    if (ON.phase === 'connecting') {
      return '<div class="onbox"><p class="onhint">بندوّر على الغرفة…</p>' +
        '<button type="button" class="onback" data-on5="leave" data-g="' + g + '">إلغاء</button></div>';
    }
    if (ON.phase === 'waiting') {
      return '<div class="onbox"><p class="onhint">الكود بتاعك:</p><div class="onbigcode">' + ON.code + '</div>' +
        '<p class="onhint">قول الكود لصاحبك أو ابعتهوله.</p>' +
        '<div class="onrow">' + btn('btn-primary', 'share', g, 'ابعته') + btn('btn-secondary', 'leave', g, 'اقفل الغرفة') + '</div></div>';
    }
    if (ON.phase === 'error') {
      return '<div class="onbox"><p class="onhint">' + (ON.note || 'حصلت مشكلة.') + '</p>' +
        '<div class="onrow">' + btn('btn-primary', 'open', g, 'جرّب تاني') + btn('btn-secondary', 'leave', g, 'إلغاء') + '</div></div>';
    }
    var who = ON.role === 'host' ? 'إنت صاحب الغرفة' : 'إنت اللي دخلت';
    var peerTxt = ON.peer ? 'صاحبك معاك ✓' : 'مستني صاحبك…';
    var html = '<div class="onlinebar' + (ON.peer ? '' : ' is-off') + '"><span class="ondot' + (ON.peer ? ' is-on' : '') + '"></span>' +
      '<span class="onwho">' + who + ' · كود ' + ON.code + ' · ' + peerTxt + '</span>' +
      '<button type="button" class="onback" data-on5="leave" data-g="' + g + '">اطلع</button></div>';
    var s = ON.state;
    if (s && VERSUS[g]) {
      var my = ON.role === 'host' ? 'X' : 'O';
      var rival = my === 'X' ? 'O' : 'X';
      html += '<p class="onnote">إنت <b>' + s.score[my] + '</b> · صاحبك <b>' + s.score[rival] + '</b></p>';
      if (s.over) {
        html += '<p class="onnote">' + (s.over === my ? 'إنت كسبت 🎉' : 'صاحبك كسب 🎉') + '</p>' +
          '<div class="onrow">' + btn('btn-primary', 'again', g, 'جولة جديدة') + '</div>';
      } else {
        html += '<p class="onnote">' + (s.turn === my ? 'دورك.' : 'دور صاحبك…') + '</p>';
      }
    }
    if (g === 'paint' && ON.phase === 'live') {
      html += '<p class="onnote">إنت عليك الجناحين الشمال، وصاحبك عليه اليمين.</p>' +
        '<div class="onrow">' + btn('btn-secondary', 'clear', g, 'امسح نصيبك') + '</div>';
    }
    if (ON.note) { html += '<p class="onnote">' + ON.note + '</p>'; }
    return html;
  }

  function mountPanels() {
    for (var i = 0; i < GAMES.length; i++) {
      var g = GAMES[i];
      if ($('on5-' + g)) { continue; }
      var view = $(VIEW[g]);
      if (!view) { continue; }
      var box = document.createElement('div');
      box.className = 'online';
      box.id = 'on5-' + g;
      var anchor = view.querySelector('.stats') || view.querySelector('.swatches') || view.querySelector('.question');
      view.insertBefore(box, anchor || view.firstChild);
      box.innerHTML = panelHtml(g);
    }
  }

  function hideSolo(g, hide) {
    var ids = SOLO[g] || [], i, el;
    for (i = 0; i < ids.length; i++) { el = $(ids[i]); if (el) { el.hidden = hide; } }
    if (VERSUS[g]) {
      var stats = $(VIEW[g]) && $(VIEW[g]).querySelector('.stats');
      if (stats) { stats.hidden = hide; }
    }
  }

  function render(g) {
    var box = $('on5-' + g);
    if (!box) { return; }
    box.innerHTML = panelHtml(g);
    if (ON.game === g && ON.phase === 'live') {
      hideSolo(g, true);
      if (ON.state) { draw(g); }
    } else {
      hideSolo(g, false);
    }
  }

  function renderAll() { for (var i = 0; i < GAMES.length; i++) { render(GAMES[i]); } }

  /* ---------- drawing the shared state ---------- */
  function draw(g) {
    if (g === 'mole') { drawMole(); }
    else if (g === 'colors') { drawColors(); }
    else if (g === 'math') { drawMath(); }
    else if (g === 'letters') { drawLetters(); }
    else if (g === 'paint') { drawPaint(); }
  }

  function drawMole() {
    var s = ON.state, look = (K.MOLE_CHARS && K.MOLE_CHARS[s.ch]) || { icon: '🐹', tint: '#fff2d6' }, html = '';
    for (var i = 0; i < K.HOLES; i++) {
      var up = !s.over && s.at === i;
      html += '<button type="button" class="hole' + (up ? ' is-up' : '') + '" data-hole="' + i + '" aria-label="' +
        (up ? 'الخلد هنا، دوس عليه' : 'حفرة فاضية') + '"><span class="pit" aria-hidden="true"></span>' +
        (up ? '<span class="molemark">' + look.icon + '</span>' : '') + '</button>';
    }
    $('mole-board').innerHTML = html;
    $('mole-board').style.background = look.tint;
    var box = $('mole-chars');
    if (box) {
      var btns = box.querySelectorAll('[data-mole]');
      for (var k = 0; k < btns.length; k++) { btns[k].classList.toggle('is-on', btns[k].getAttribute('data-mole') === (s.ch || 'mole')); }
    }
    $('mole-score').textContent = s.score;
    $('mole-time').textContent = s.left;
  }

  function drawColors() {
    var s = ON.state, html = '';
    for (var i = 0; i < s.cells.length; i++) {
      var p = K.PALETTE[s.cells[i]];
      html += '<button type="button" class="balloon" data-cell="' + i + '" style="background-color:' + p.hex +
        '" aria-label="بالون ' + p.name + '"></button>';
    }
    $('colors-board').innerHTML = html;
    $('colors-dot').style.background = K.PALETTE[s.target].hex;
    $('colors-name').textContent = K.PALETTE[s.target].name;
    $('colors-score').textContent = s.score;
    $('colors-time').textContent = s.left;
  }

  function drawMath() {
    var s = ON.state, my = ON.role === 'host' ? 'X' : 'O', html = '', off = s.turn !== my || Boolean(s.over);
    $('math-question').textContent = s.q.a + ' ' + (s.q.plus ? '+' : '−') + ' ' + s.q.b + ' = ؟';
    for (var i = 0; i < s.q.options.length; i++) {
      var v = s.q.options[i];
      html += '<button type="button" class="option" data-answer="' + v + '"' + (off ? ' disabled' : '') + '>' + v + '</button>';
    }
    $('math-options').innerHTML = html;
  }

  function drawLetters() {
    var s = ON.state, my = ON.role === 'host' ? 'X' : 'O', html = '', off = s.turn !== my || Boolean(s.over);
    $('letters-letter').textContent = s.q.letter;
    for (var i = 0; i < s.q.options.length; i++) {
      var o = s.q.options[i];
      html += '<button type="button" class="letteropt" data-word="' + o[0] + '"' + (off ? ' disabled' : '') +
        ' aria-label="' + o[0] + '"><span class="em">' + o[1] + '</span><span class="wd">' + o[0] + '</span></button>';
    }
    $('letters-board').innerHTML = html;
  }

  function drawPaint() {
    var s = ON.state, my = ON.role === 'host' ? 'X' : 'O';
    var regions = document.querySelectorAll('#paint-svg .paint-region');
    for (var i = 0; i < regions.length; i++) {
      var r = regions[i].getAttribute('data-r');
      regions[i].style.fill = s.fills[r] || '';
      regions[i].style.opacity = K.PAINT_OWN[my].indexOf(r) === -1 ? '0.55' : '1';
    }
    var html = '';
    for (var k = 0; k < K.PAINTS.length; k++) {
      html += '<button type="button" class="swatch' + (K.PAINTS[k] === ON.colour ? ' is-on' : '') +
        '" data-on5="colour" data-g="paint" data-c="' + K.PAINTS[k] + '" style="background-color:' + K.PAINTS[k] +
        '" aria-label="لون ' + (k + 1) + '"></button>';
    }
    $('paint-swatches').innerHTML = html;
  }

  /* ---------- state flow ---------- */
  function withMark(act, mark) {
    var out = {}, k;
    for (k in act) { if (Object.prototype.hasOwnProperty.call(act, k)) { out[k] = act[k]; } }
    out.mark = mark;
    return out;
  }

  function stopTimers() {
    for (var i = 0; i < ON.timers.length; i++) { window.clearInterval(ON.timers[i]); window.clearTimeout(ON.timers[i]); }
    ON.timers = [];
  }

  function startHostTimers(g) {
    stopTimers();
    if (ON.role !== 'host') { return; }
    if (g === 'mole') {
      ON.timers.push(window.setInterval(function () { hostAct({ pop: true }); }, 800));
      ON.timers.push(window.setInterval(function () { hostAct({ tick: true }); }, 1000));
    } else if (g === 'colors') {
      ON.timers.push(window.setInterval(function () { hostAct({ tick: true }); }, 1000));
    }
  }

  function pushState() {
    if (ON.room && ON.state) { ON.room.send({ t: 'state', g: ON.game, s: ON.state }); }
  }

  function hostAct(act) {
    if (ON.role !== 'host' || !ON.state) { return; }
    var res = K.act(ON.game, ON.state, withMark(act, 'X'));
    if (res.next === ON.state) { return; }
    ON.state = res.next;
    if (res.note) { ON.note = res.note; }
    if (ON.state.over) { stopTimers(); }
    pushState();
    render(ON.game);
  }

  function guestAct(act) {
    if (ON.room) { ON.room.send({ t: 'act', g: ON.game, a: act }); }
  }

  function myAct(act) {
    if (ON.phase !== 'live' || !ON.state) { return; }
    if (ON.role === 'host') { hostAct(act); } else { guestAct(act); }
  }

  /* ---------- room plumbing ---------- */
  function reset() {
    stopTimers();
    if (ON.room) { try { ON.room.close(); } catch (e) {} }
    if (ON.game) { hideSolo(ON.game, false); }
    ON.room = null; ON.state = null; ON.phase = 'idle'; ON.game = null; ON.role = null;
    ON.peer = false; ON.code = ''; ON.note = '';
  }

  function leave() {
    var g = ON.game;
    if (ON.room) { try { ON.room.send({ t: 'bye' }); } catch (e) {} }
    reset();
    renderAll();
    if (g && ON.state === null) { drawNothing(g); }
  }

  function drawNothing() { /* the solo render already owns the board again */ }

  function openChoose(g) {
    reset();
    ON.game = g; ON.phase = 'choose'; ON.note = '';
    renderAll();
  }

  function fail(text) {
    var g = ON.game;
    reset();
    ON.game = g; ON.phase = 'error'; ON.note = text;
    renderAll();
  }

  function wire(room, g) {
    room.onPeer = function (online) {
      ON.peer = online;
      if (!online && ON.state) { ON.note = 'صاحبك فصل، مستنيينه يرجع.'; }
      if (online) { ON.note = ''; }
      render(g);
    };
    room.onDrop = function () { relayDrop(g); };
  }

  function create(g) {
    ON.game = g; ON.role = 'host'; ON.phase = 'connecting'; ON.note = ''; ON.peer = false;
    renderAll();
    var room = new R.Room();
    ON.room = room;
    wire(room, g);
    room.onMessage = function (msg) { hostMessage(g, msg); };
    room.create().then(function (r) {
      if (ON.room !== room) { return; }
      ON.code = r.code; ON.phase = 'waiting';
      render(g);
    }).catch(function () {
      if (ON.room !== room) { return; }
      fail('مش قادر أوصل بالسيرفر. اتأكد من النت وجرّب تاني.');
    });
  }

  function join(g) {
    var input = $('on5-code');
    var code = (input && input.value ? input.value : '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (code.length !== 4) { ON.phase = 'entry'; ON.note = 'الكود ٤ حروف.'; render(g); return; }
    ON.game = g; ON.role = 'guest'; ON.code = code; ON.phase = 'connecting'; ON.note = ''; ON.peer = false;
    renderAll();
    var room = new R.Room();
    ON.room = room;
    wire(room, g);
    room.onMessage = function (msg) { guestMessage(g, msg); };
    room.join(code).then(function () {
      if (ON.room !== room) { return; }
    }).catch(function () {
      if (ON.room !== room) { return; }
      fail('مفيش غرفة بالكود ده. اتأكد من الكود وجرّب تاني.');
    });
  }

  function relayDrop(g) {
    if (!ON.room) { return; }
    ON.note = 'الاتصال قطع، بنحاول نرجع…';
    render(g);
    var room = ON.room, role = ON.role, code = ON.code;
    window.setTimeout(function () {
      if (ON.room !== room) { return; }
      var again = new R.Room();
      ON.room = again;
      again.onPeer = room.onPeer;
      again.onMessage = room.onMessage;
      again.onDrop = function () { relayDrop(g); };
      var open = role === 'host' ? again.create() : again.join(code);
      open.then(function () {
        if (ON.room !== again) { return; }
        ON.note = '';
        if (role === 'host' && ON.state) { again.send({ t: 'state', g: g, s: ON.state }); }
        render(g);
      }).catch(function () {
        if (ON.room !== again) { return; }
        fail('الاتصال بالسيرفر وقف. اقفل الغرفة وابدأوا من جديد.');
      });
    }, 1500);
  }

  function hostMessage(g, msg) {
    if (msg.t === 'join') {
      if (!ON.state) {
        ON.state = K.start(g);
        ON.phase = 'live';
        startHostTimers(g);
      }
      ON.peer = true;
      pushState();
      render(g);
      return;
    }
    if (msg.t === 'act') {
      if (msg.g !== g || !ON.state) { return; }
      var res = K.act(g, ON.state, withMark(msg.a || {}, 'O'));
      if (res.next === ON.state) { return; }
      ON.state = res.next;
      if (res.note) { ON.note = res.note; }
      if (ON.state.over) { stopTimers(); }
      pushState();
      render(g);
      return;
    }
    if (msg.t === 'bye') { ON.peer = false; ON.note = 'صاحبك خرج من الغرفة.'; render(g); }
  }

  function guestMessage(g, msg) {
    if (msg.t === 'state') {
      if (msg.g !== g) { fail('الغرفة دي معمولة للعبة تانية.'); return; }
      ON.state = msg.s; ON.phase = 'live'; ON.peer = true; ON.note = '';
      render(g);
      return;
    }
    if (msg.t === 'bye') { ON.phase = 'error'; ON.note = 'صاحب الغرفة خرج.'; render(g); }
  }

  function share() {
    var link = location.href.split('#')[0] + '#/' + ON.game;
    var text = 'تعالى نلعب سوا! كود الغرفة: ' + ON.code + '\n' + link;
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    ON.note = 'الكود: ' + ON.code + ' — ابعت الكود لصاحبك.';
    render(ON.game);
  }

  /* ---------- taps ---------- */
  function guard(id, g, handler) {
    var el = $(id);
    if (!el || el.__on5) { return; }
    el.__on5 = true;
    el.addEventListener('click', function (e) {
      if (ON.phase !== 'live' || ON.game !== g || !ON.state) { return; }
      e.stopPropagation();
      e.preventDefault();
      handler(e);
    }, true);
  }

  function wireBoards() {
    guard('mole-board', 'mole', function (e) {
      var b = e.target.closest('button[data-hole]');
      if (!b) { return; }
      myAct({ hit: Number(b.getAttribute('data-hole')) });
    });
    guard('colors-board', 'colors', function (e) {
      var b = e.target.closest('button[data-cell]');
      if (!b) { return; }
      myAct({ pop: Number(b.getAttribute('data-cell')) });
    });
    guard('math-options', 'math', function (e) {
      var b = e.target.closest('button[data-answer]');
      if (!b || b.disabled) { return; }
      myAct({ pick: Number(b.getAttribute('data-answer')) });
    });
    guard('letters-board', 'letters', function (e) {
      var b = e.target.closest('button[data-word]');
      if (!b || b.disabled) { return; }
      myAct({ pick: b.getAttribute('data-word') });
    });
    guard('paint-svg', 'paint', function (e) {
      var region = e.target.closest('.paint-region');
      if (!region) { return; }
      var r = region.getAttribute('data-r');
      var my = ON.role === 'host' ? 'X' : 'O';
      if (K.PAINT_OWN[my].indexOf(r) === -1) { return; }
      myAct({ r: r, c: ON.colour });
    });
  }

  /* the mole picker belongs to this module when a room is open: take it before
     the solo handler in the page script sees it */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('#mole-chars [data-mole]');
    if (!b) { return; }
    if (ON.phase !== 'live' || ON.game !== 'mole' || !ON.state) { return; }
    e.stopPropagation();
    e.preventDefault();
    var pick = b.getAttribute('data-mole');
    if (K.MOLE_CHARS && !K.MOLE_CHARS[pick]) { return; }
    myAct({ ch: pick });
  }, true);

  /* ---------- panel clicks ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-on5]');
    if (!b) { return; }
    var act = b.getAttribute('data-on5'), g = b.getAttribute('data-g') || ON.game;
    if (act === 'open') { openChoose(g); }
    else if (act === 'leave') { leave(); }
    else if (act === 'create') { create(g); }
    else if (act === 'join') { ON.phase = 'entry'; ON.note = ''; render(g); window.setTimeout(function () { var i = $('on5-code'); if (i) { i.focus(); } }, 30); }
    else if (act === 'go') { join(g); }
    else if (act === 'share') { share(); }
    else if (act === 'again') { myAct({ restart: true }); }
    else if (act === 'clear') { myAct({ clear: true }); }
    else if (act === 'colour') { ON.colour = b.getAttribute('data-c'); render(g); }
  });

  /* ---------- routing ---------- */
  function currentView() {
    var key = (location.hash || '').replace(/^#\/?/, '').replace(/\/$/, '');
    return VIEW[key] || null;
  }

  function onRoute() {
    mountPanels();
    var view = currentView();
    if (ON.game && ON.phase !== 'idle' && view !== VIEW[ON.game]) { leave(); return; }
    renderAll();
  }

  mountPanels();
  wireBoards();
  window.addEventListener('hashchange', onRoute);
  window.addEventListener('load', onRoute);
  onRoute();
})();
