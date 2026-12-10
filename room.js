/* Room transport for the two-phone games: a tiny MQTT 3.1.1 over WebSocket
   client (QoS 0, no dependencies) plus the room/host protocol on top of it.
   Works in a browser and in Node 22 (global WebSocket). */
(function (root) {
  'use strict';

  /* ---------- minimal MQTT ---------- */
  var TE = new TextEncoder();
  var TD = new TextDecoder();

  function encStr(s) {
    var b = TE.encode(s), out = new Uint8Array(b.length + 2);
    out[0] = (b.length >> 8) & 255; out[1] = b.length & 255;
    out.set(b, 2);
    return out;
  }
  function varint(n) {
    var out = [];
    do { var d = n % 128; n = Math.floor(n / 128); if (n > 0) { d = d | 128; } out.push(d); } while (n > 0);
    return out;
  }
  function join(parts) {
    var len = 0, i;
    for (i = 0; i < parts.length; i++) { len += parts[i].length; }
    var out = new Uint8Array(len), at = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], at); at += parts[i].length; }
    return out;
  }
  function packet(type, flags, body) {
    var rl = varint(body.length), head = new Uint8Array(1 + rl.length);
    head[0] = (type << 4) | flags;
    head.set(rl, 1);
    return join([head, body]);
  }

  function Mqtt(url, opts) {
    this.url = url;
    this.opts = opts || {};
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.pid = 1;
    this.onMessage = null;
    this.onClose = null;
    this.pingTimer = null;
    this.dead = false;
  }

  Mqtt.prototype.connect = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
      var settled = false;
      function fail(why) {
        if (settled) { return; }
        settled = true;
        try { if (self.ws) { self.ws.close(); } } catch (e) {}
        reject(new Error(why));
      }
      var ws;
      try { ws = new WebSocket(self.url, ['mqtt']); } catch (e) { fail('blocked'); return; }
      self.ws = ws;
      ws.binaryType = 'arraybuffer';
      var timer = setTimeout(function () { fail('timeout'); }, 9000);

      ws.onopen = function () {
        var o = self.opts;
        var flags = 0x02, keep = o.keepalive || 30;
        if (o.username) { flags |= 0x80; }
        if (o.password) { flags |= 0x40; }
        var parts = [encStr('MQTT'), new Uint8Array([4, flags, keep >> 8, keep & 255]), encStr(o.clientId)];
        if (o.username) { parts.push(encStr(o.username)); }
        if (o.password) { parts.push(encStr(o.password)); }
        ws.send(packet(1, 0, join(parts)));
        self.pingTimer = setInterval(function () {
          try { ws.send(new Uint8Array([0xC0, 0x00])); } catch (e) {}
        }, 20000);
      };
      ws.onmessage = function (ev) { self._read(new Uint8Array(ev.data)); };
      ws.onclose = function () {
        clearTimeout(timer); clearInterval(self.pingTimer);
        if (!settled) { fail('closed'); }
        if (self.onClose && !self.dead) { self.onClose(); }
      };
      ws.onerror = function () { fail('error'); };
      self._onConnack = function () {
        clearTimeout(timer);
        if (settled) { return; }
        settled = true;
        resolve(true);
      };
    });
  };

  Mqtt.prototype._read = function (chunk) {
    var buf = new Uint8Array(this.buf.length + chunk.length);
    buf.set(this.buf, 0); buf.set(chunk, this.buf.length);
    this.buf = buf;
    for (;;) {
      if (this.buf.length < 2) { return; }
      var type = this.buf[0] >> 4, i = 1, mult = 1, len = 0, d;
      do {
        if (i >= this.buf.length) { return; }
        d = this.buf[i++]; len += (d & 127) * mult; mult *= 128;
      } while (d & 128);
      if (this.buf.length < i + len) { return; }
      var body = this.buf.slice(i, i + len);
      this.buf = this.buf.slice(i + len);
      if (type === 2) { if (this._onConnack) { this._onConnack(); } }
      else if (type === 3) { this._publish(body); }
    }
  };

  Mqtt.prototype._publish = function (body) {
    if (body.length < 2) { return; }
    var tlen = (body[0] << 8) | body[1];
    var topic = TD.decode(body.slice(2, 2 + tlen));
    var payload = TD.decode(body.slice(2 + tlen));
    if (this.onMessage) { this.onMessage(topic, payload); }
  };

  Mqtt.prototype.subscribe = function (topic) {
    if (!this.ws || this.ws.readyState !== 1) { return; }
    var pid = this.pid++;
    this.ws.send(packet(8, 2, join([new Uint8Array([pid >> 8, pid & 255]), encStr(topic), new Uint8Array([0])])));
  };

  Mqtt.prototype.publish = function (topic, text) {
    if (!this.ws || this.ws.readyState !== 1) { return false; }
    this.ws.send(packet(3, 0, join([encStr(topic), TE.encode(text)])));
    return true;
  };

  Mqtt.prototype.close = function () {
    this.dead = true;
    clearInterval(this.pingTimer);
    try { if (this.ws) { this.ws.send(new Uint8Array([0xE0, 0x00])); this.ws.close(); } } catch (e) {}
  };

  /* ---------- relays ---------- */
  /* Both are public, account-free MQTT brokers over secure WebSocket.
     The first one listens on 443, which also works inside sandboxed frames. */
  var RELAYS = [
    { url: 'wss://public.cloud.shiftr.io', username: 'public', password: 'public' },
    { url: 'wss://broker.emqx.io:8084/mqtt' }
  ];

  var LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  var PREFIX = 'kids-games-eg/';

  function randomCode() {
    var out = '';
    for (var i = 0; i < 4; i++) { out += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length)); }
    return out;
  }
  function randomId() {
    return Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 6);
  }

  /* ---------- room ---------- */
  function Room() {
    this.role = null;          // 'host' | 'guest'
    this.code = null;
    this.id = randomId();
    this.client = null;
    this.relay = null;
    this.peerSeen = 0;
    this.peerOnline = false;
    this.closed = false;
    this.pingTimer = null;
    this.watchTimer = null;
    this.onMessage = null;     // (msg) => void, only from the peer
    this.onPeer = null;        // (online: bool) => void
    this.onDrop = null;        // () => void, relay connection lost
  }

  Room.prototype.topic = function () { return PREFIX + this.code; };

  Room.prototype._open = function (code, role) {
    var self = this;
    this.role = role;
    this.code = code;
    this.closed = false;
    this.peerSeen = 0;

    function attempt(i) {
      if (i >= RELAYS.length) { return Promise.reject(new Error('no relay')); }
      var relay = RELAYS[i];
      var client = new Mqtt(relay.url, {
        clientId: 'kg-' + self.id,
        username: relay.username,
        password: relay.password,
        keepalive: 30
      });
      client.onMessage = function (topic, payload) { self._incoming(payload); };
      client.onClose = function () {
        if (self.closed) { return; }
        if (self.onDrop) { self.onDrop(); }
      };
      return client.connect().then(function () {
        self.client = client;
        self.relay = relay;
        client.subscribe(self.topic());
        self._startTimers();
        return { code: code, role: role };
      }).catch(function () {
        try { client.close(); } catch (e) {}
        return attempt(i + 1);
      });
    }
    return attempt(0);
  };

  Room.prototype._startTimers = function () {
    var self = this;
    this.pingTimer = setInterval(function () { self.send({ t: 'ping' }); }, 5000);
    this.watchTimer = setInterval(function () {
      var online = (Date.now() - self.peerSeen) < 16000;
      if (online !== self.peerOnline) {
        self.peerOnline = online;
        if (self.onPeer) { self.onPeer(online); }
      }
    }, 2000);
  };

  Room.prototype.create = function () {
    var self = this;
    var code = randomCode();
    return this._open(code, 'host').catch(function () { throw new Error('no relay'); });
  };

  Room.prototype.join = function (code) {
    var self = this;
    return this._open(code, 'guest').then(function (r) {
      // knock until the host answers (the host re-sends its state on every knock)
      var tries = 0;
      return new Promise(function (resolve, reject) {
        self.send({ t: 'join' });
        var knock = setInterval(function () {
          if (self.closed) { clearInterval(knock); return; }
          if (self.peerOnline) { clearInterval(knock); resolve(r); return; }
          tries++;
          if (tries > 6) { clearInterval(knock); self.close(); reject(new Error('no room')); return; }
          self.send({ t: 'join' });
        }, 1500);
      });
    });
  };

  Room.prototype._incoming = function (payload) {
    if (this.closed) { return; }
    var msg;
    try { msg = JSON.parse(payload); } catch (e) { return; }
    if (!msg || msg.from === this.id) { return; }
    // only the other side's messages matter
    if (msg.role === this.role) { return; }
    if (msg.t === 'ping') { this._touch(); return; }
    this._touch();
    if (this.onMessage) { this.onMessage(msg); }
  };

  Room.prototype._touch = function () {
    this.peerSeen = Date.now();
    if (!this.peerOnline) {
      this.peerOnline = true;
      if (this.onPeer) { this.onPeer(true); }
    }
  };

  Room.prototype.send = function (msg) {
    if (!this.client || this.closed) { return false; }
    msg.from = this.id;
    msg.role = this.role;
    msg.code = this.code;
    return this.client.publish(this.topic(), JSON.stringify(msg));
  };

  Room.prototype.close = function () {
    this.closed = true;
    clearInterval(this.pingTimer);
    clearInterval(this.watchTimer);
    if (this.client) { try { this.client.close(); } catch (e) {} }
    this.client = null;
    this.peerOnline = false;
  };

  root.KGRoom = { Room: Room, Mqtt: Mqtt, RELAYS: RELAYS, LETTERS: LETTERS, randomCode: randomCode };
})(typeof window !== 'undefined' ? window : globalThis);
