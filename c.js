/* Mini compilador e interpretador de C para fins didaticos.
   Cobre o conteudo das aulas iniciais: includes, main, funcoes, variaveis,
   printf/scanf, math.h, stdlib.h, locale.h, condicionais e repeticoes simples. */
(function (root) {
  "use strict";

  var KEYWORDS = ["int", "float", "double", "char", "void", "return", "if", "else", "while", "for", "do",
    "break", "continue", "unsigned", "signed", "long", "short", "const", "switch", "case", "default"];
  var TYPE_WORDS = ["int", "float", "double", "char", "void", "unsigned", "signed", "long", "short", "const"];

  var LIB = {
    printf: { h: "stdio.h", ret: "int" }, scanf: { h: "stdio.h", ret: "int" }, puts: { h: "stdio.h", ret: "int" },
    putchar: { h: "stdio.h", ret: "int" }, getchar: { h: "stdio.h", ret: "int" },
    sqrt: { h: "math.h", ret: "double" }, pow: { h: "math.h", ret: "double" }, fabs: { h: "math.h", ret: "double" },
    ceil: { h: "math.h", ret: "double" }, floor: { h: "math.h", ret: "double" }, round: { h: "math.h", ret: "double" },
    atoi: { h: "stdlib.h", ret: "int" }, atof: { h: "stdlib.h", ret: "double" }, abs: { h: "stdlib.h", ret: "int" },
    system: { h: "stdlib.h", ret: "int" },
    setlocale: { h: "locale.h", ret: "str" },
    strlen: { h: "string.h", ret: "int" }
  };
  var LIB_CONST = { LC_ALL: { h: "locale.h", v: 0, t: "int" }, LC_NUMERIC: { h: "locale.h", v: 4, t: "int" } };
  var KNOWN_HEADERS = ["stdio.h", "stdlib.h", "math.h", "locale.h", "string.h", "conio.h", "time.h", "ctype.h", "stdbool.h"];

  function CError(line, col, msg, extra) { this.line = line; this.col = col; this.msg = msg; this.extra = extra || {}; }

  /* ---------------- Lexer ---------------- */
  function lex(src, diags) {
    var toks = [], i = 0, line = 1, col = 1, n = src.length;
    function adv(k) { for (var j = 0; j < k; j++) { if (src[i] === "\n") { line++; col = 1; } else col++; i++; } }
    var lineStart = true;
    while (i < n) {
      var c = src[i];
      if (c === "\n") { adv(1); lineStart = true; continue; }
      if (c === " " || c === "\t" || c === "\r") { adv(1); continue; }
      if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") adv(1); continue; }
      if (c === "/" && src[i + 1] === "*") {
        var sl = line, sc = col; adv(2);
        while (i < n && !(src[i] === "*" && src[i + 1] === "/")) adv(1);
        if (i >= n) { throw new CError(sl, sc, "unterminated comment", { kind: "comment" }); }
        adv(2); continue;
      }
      if (c === "#" && lineStart) {
        var pl = line, pc = col, s = "";
        while (i < n && src[i] !== "\n") { s += src[i]; adv(1); }
        toks.push({ t: "pp", v: s.replace(/\/\/.*$/, "").trim(), line: pl, col: pc });
        continue;
      }
      lineStart = false;
      var startL = line, startC = col;
      if (/[A-Za-z_]/.test(c)) {
        var w = "";
        while (i < n && /[A-Za-z0-9_]/.test(src[i])) { w += src[i]; adv(1); }
        toks.push({ t: KEYWORDS.indexOf(w) >= 0 ? "kw" : "id", v: w, line: startL, col: startC });
        continue;
      }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1]))) {
        var num = "";
        while (i < n && /[0-9.]/.test(src[i])) { num += src[i]; adv(1); }
        if (i < n && /[eE]/.test(src[i]) && /[0-9+\-]/.test(src[i + 1])) { num += src[i]; adv(1); if (/[+\-]/.test(src[i])) { num += src[i]; adv(1); } while (i < n && /[0-9]/.test(src[i])) { num += src[i]; adv(1); } }
        var isF = /[.eE]/.test(num), suf = "";
        while (i < n && /[fFlLuU]/.test(src[i])) { suf += src[i].toLowerCase(); adv(1); }
        if (suf.indexOf("f") >= 0) isF = true;
        toks.push({ t: "num", v: parseFloat(num), f: isF, fl: suf.indexOf("f") >= 0, line: startL, col: startC });
        continue;
      }
      if (c === '"' || c === "'") {
        var q = c, val = ""; adv(1);
        while (i < n && src[i] !== q) {
          if (src[i] === "\n") { throw new CError(startL, startC, "missing terminating " + q + " character", { kind: "quote", q: q }); }
          if (src[i] === "\\") {
            var e = src[i + 1]; adv(2);
            var map = { n: "\n", t: "\t", "\\": "\\", '"': '"', "'": "'", "0": "\0", r: "\r", a: "", b: "\b" };
            if (map.hasOwnProperty(e)) val += map[e];
            else { val += e; diags.push(new CError(line, col - 2, "unknown escape sequence: '\\" + e + "'", { kind: "escape", warn: true })); }
          } else { val += src[i]; adv(1); }
        }
        if (i >= n) throw new CError(startL, startC, "missing terminating " + q + " character", { kind: "quote", q: q });
        adv(1);
        if (q === '"') {
          var last = toks[toks.length - 1];
          if (last && last.t === "str") { last.v += val; continue; }
          toks.push({ t: "str", v: val, line: startL, col: startC });
        } else toks.push({ t: "chr", v: val.length ? val.charCodeAt(0) : 0, line: startL, col: startC });
        continue;
      }
      var three = src.substr(i, 3), two = src.substr(i, 2);
      var ops3 = ["<<=", ">>="], ops2 = ["==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "->", "<<", ">>"];
      if (ops3.indexOf(three) >= 0) { toks.push({ t: "op", v: three, line: startL, col: startC }); adv(3); continue; }
      if (ops2.indexOf(two) >= 0) { toks.push({ t: "op", v: two, line: startL, col: startC }); adv(2); continue; }
      if ("+-*/%=<>!&|^~?:;,(){}[].".indexOf(c) >= 0) { toks.push({ t: "op", v: c, line: startL, col: startC }); adv(1); continue; }
      var shown = c; if (c.charCodeAt(0) > 127) { var b0 = unescape(encodeURIComponent(c)).charCodeAt(0); shown = "\\" + b0.toString(8); }
      throw new CError(startL, startC, "stray '" + shown + "' in program", { kind: "stray", ch: c });
    }
    toks.push({ t: "eof", v: "end of input", line: line, col: col });
    return toks;
  }

  /* ---------------- Parser ---------------- */
  function Parser(toks, diags) { this.toks = toks; this.p = 0; this.diags = diags; this.typedefs = {}; }
  Parser.prototype = {
    peek: function (k) { return this.toks[this.p + (k || 0)]; },
    next: function () { return this.toks[this.p++]; },
    prev: function () { return this.toks[this.p - 1] || this.toks[0]; },
    is: function (v, k) { var t = this.peek(k); return t && (t.t === "op" || t.t === "kw") && t.v === v; },
    accept: function (v) { if (this.is(v)) { this.p++; return true; } return false; },
    desc: function (t) {
      if (t.t === "eof") return "end of input";
      if (t.t === "id" || t.t === "kw") return "'" + t.v + "'";
      if (t.t === "num") return "numeric constant";
      if (t.t === "str") return "string constant";
      return "'" + t.v + "' token";
    },
    expect: function (v) {
      if (this.is(v)) return this.next();
      var t = this.peek();
      if (v === ";" || v === ")" || v === "]") {
        var pv = this.prev();
        if (t.t === "eof" && v === ";") throw new CError(pv.line, pv.col + String(pv.v).length, "expected ';' at end of input", { kind: "semi", want: v });
        throw new CError(pv.line, pv.col + (pv.t === "str" ? String(pv.v).length + 2 : String(pv.v).length), "expected '" + v + "' before " + this.desc(t), { kind: v === ";" ? "semi" : "paren", want: v });
      }
      if (t.t === "eof") throw new CError(t.line, t.col, "expected declaration or statement at end of input", { kind: "eof" });
      throw new CError(t.line, t.col, "expected '" + v + "' before " + this.desc(t), { kind: "expect", want: v });
    },
    isTypeStart: function (k) {
      var t = this.peek(k || 0);
      return t && t.t === "kw" && TYPE_WORDS.indexOf(t.v) >= 0;
    },
    parseType: function () {
      var words = [], line = this.peek().line;
      while (this.isTypeStart()) { var w = this.next().v; if (w !== "const" && w !== "signed") words.push(w); }
      var base;
      var has = function (w) { return words.indexOf(w) >= 0; };
      if (has("unsigned")) base = has("long") ? "ulong" : (has("char") ? "uchar" : (has("short") ? "ushort" : "unsigned"));
      else if (has("long") && has("double")) base = "double";
      else if (has("long")) base = "long";
      else if (has("short")) base = "short";
      else if (has("double")) base = "double";
      else if (has("float")) base = "float";
      else if (has("char")) base = "char";
      else if (has("void")) base = "void";
      else base = "int";
      var ptr = 0;
      while (this.accept("*")) ptr++;
      return { base: base, ptr: ptr, line: line };
    },
    program: function () {
      var prog = { includes: [], funcs: [], globals: [], protos: [] };
      while (this.peek().t !== "eof") {
        var t = this.peek();
        if (t.t === "pp") { this.next(); prog.includes.push(this.pp(t)); continue; }
        if (t.t === "id" && this.peek(1).t === "id") throw new CError(t.line, t.col, "unknown type name '" + t.v + "'", { kind: "type", name: t.v });
        if (t.t === "id" && this.is("(", 1)) {
          // funcao sem tipo (ex: main() { ... })
          this.diags.push(new CError(t.line, t.col, "return type defaults to 'int' [-Wimplicit-int]", { kind: "implicitint", warn: true }));
          this.toks.splice(this.p, 0, { t: "kw", v: "int", line: t.line, col: t.col });
          continue;
        }
        if (!this.isTypeStart()) throw new CError(t.line, t.col, "expected identifier or '(' before " + this.desc(t), { kind: "toplevel" });
        var type = this.parseType();
        var nameT = this.next();
        if (nameT.t !== "id") throw new CError(nameT.line, nameT.col, "expected identifier or '(' before " + this.desc(nameT), { kind: "toplevel" });
        if (this.is("(")) {
          this.next();
          var params = this.params();
          this.expect(")");
          if (this.accept(";")) { prog.protos.push({ name: nameT.v, ret: type, params: params, line: nameT.line }); continue; }
          if (!this.is("{")) { var tt = this.peek(); throw new CError(this.prev().line, this.prev().col + 1, "expected '{' before " + this.desc(tt), { kind: "brace" }); }
          var body = this.block();
          prog.funcs.push({ name: nameT.v, ret: type, params: params, body: body, line: nameT.line, endLine: this.prev().line });
        } else {
          this.p--;
          var d = this.declRest(type);
          prog.globals.push(d);
        }
      }
      return prog;
    },
    pp: function (t) {
      var m = /^#\s*include\s*([<"])\s*([^>"]+?)\s*[>"]/.exec(t.v);
      if (m) return { name: m[2], line: t.line, col: t.col, sys: m[1] === "<" };
      if (/^#\s*include/.test(t.v)) throw new CError(t.line, t.col, "#include expects \"FILENAME\" or <FILENAME>", { kind: "include" });
      if (/^#\s*define/.test(t.v) || /^#\s*pragma/.test(t.v)) return { name: null, line: t.line };
      var w = (/^#\s*(\w*)/.exec(t.v) || [])[1] || "";
      throw new CError(t.line, t.col, "invalid preprocessing directive #" + w, { kind: "directive", word: w });
    },
    params: function () {
      var ps = [];
      if (this.is(")")) return ps;
      if (this.is("void") && this.is(")", 1)) { this.next(); return ps; }
      do {
        if (!this.isTypeStart()) { var t = this.peek(); if (t.t === "id") throw new CError(t.line, t.col, "unknown type name '" + t.v + "'", { kind: "type", name: t.v }); throw new CError(t.line, t.col, "expected declaration specifiers or '...' before " + this.desc(t), { kind: "param" }); }
        var type = this.parseType();
        var nt = this.peek(), name = null;
        if (nt.t === "id") { this.next(); name = nt.v; }
        var arr = false;
        if (this.accept("[")) { if (this.peek().t === "num") this.next(); this.expect("]"); arr = true; }
        ps.push({ type: arr ? { base: type.base, ptr: type.ptr + 1 } : type, name: name, line: nt.line });
      } while (this.accept(","));
      return ps;
    },
    declRest: function (type) {
      var items = [], line = this.peek().line;
      do {
        var nt = this.next();
        if (nt.t !== "id") throw new CError(nt.line, nt.col, "expected identifier or '(' before " + this.desc(nt), { kind: "declname" });
        var arr = null, init = null, ptr = type.ptr;
        while (this.accept("*")) ptr++;
        if (this.accept("[")) {
          if (this.peek().t === "num") arr = this.next().v; else if (!this.is("]")) arr = this.expr();
          this.expect("]");
          if (arr === null) arr = -1;
        }
        if (this.accept("=")) {
          if (this.is("{")) {
            this.next(); var list = [];
            if (!this.is("}")) { do { if (this.is("}")) break; list.push(this.assign()); } while (this.accept(",")); }
            this.expect("}");
            init = { k: "list", items: list, line: nt.line };
          } else init = this.assign();
        }
        items.push({ name: nt.v, type: { base: type.base, ptr: ptr }, arr: arr, init: init, line: nt.line, col: nt.col });
      } while (this.accept(","));
      this.expect(";");
      return { k: "decl", items: items, line: line };
    },
    block: function () {
      var open = this.expect("{"), body = [];
      while (!this.is("}")) {
        if (this.peek().t === "eof") throw new CError(this.peek().line, this.peek().col, "expected declaration or statement at end of input", { kind: "eof", open: open.line });
        body.push(this.stmt());
      }
      this.next();
      return { k: "block", body: body, line: open.line };
    },
    stmt: function () {
      var t = this.peek();
      if (t.t === "pp") { this.next(); throw new CError(t.line, t.col, "#include must be at the top of the file", { kind: "ppinside" }); }
      if (this.is("{")) return this.block();
      if (this.isTypeStart()) { var ty = this.parseType(); return this.declRest(ty); }
      if (t.t === "id" && this.peek(1).t === "id" && !this.is("(", 1)) throw new CError(t.line, t.col, "unknown type name '" + t.v + "'", { kind: "type", name: t.v });
      if (t.t === "kw") {
        switch (t.v) {
          case "return": {
            this.next(); var e = null;
            if (!this.is(";")) e = this.expr();
            this.expect(";");
            return { k: "return", e: e, line: t.line };
          }
          case "if": {
            this.next(); this.expect("("); var c = this.expr(); this.expect(")");
            var th = this.stmt(), el = null;
            if (this.accept("else")) el = this.stmt();
            return { k: "if", c: c, th: th, el: el, line: t.line };
          }
          case "while": {
            this.next(); this.expect("("); var wc = this.expr(); this.expect(")");
            return { k: "while", c: wc, body: this.stmt(), line: t.line };
          }
          case "do": {
            this.next(); var db = this.stmt();
            if (!this.accept("while")) { var nx = this.peek(); throw new CError(nx.line, nx.col, "expected 'while' before " + this.desc(nx), { kind: "expect", want: "while" }); }
            this.expect("("); var dc = this.expr(); this.expect(")"); this.expect(";");
            return { k: "do", c: dc, body: db, line: t.line };
          }
          case "for": {
            this.next(); this.expect("(");
            var init = null;
            if (this.isTypeStart()) { var ft = this.parseType(); init = this.declRest(ft); }
            else { if (!this.is(";")) init = { k: "expr", e: this.expr(), line: t.line }; this.expect(";"); }
            var fc = null; if (!this.is(";")) fc = this.expr(); this.expect(";");
            var st = null; if (!this.is(")")) st = this.expr(); this.expect(")");
            return { k: "for", init: init, c: fc, step: st, body: this.stmt(), line: t.line };
          }
          case "break": this.next(); this.expect(";"); return { k: "break", line: t.line };
          case "continue": this.next(); this.expect(";"); return { k: "continue", line: t.line };
          case "switch": {
            this.next(); this.expect("("); var se = this.expr(); this.expect(")");
            this.expect("{"); var cases = [], cur = null;
            while (!this.is("}")) {
              if (this.peek().t === "eof") throw new CError(this.peek().line, this.peek().col, "expected declaration or statement at end of input", { kind: "eof" });
              if (this.accept("case")) { var cv = this.ternary(); this.expect(":"); cur = { v: cv, body: [] }; cases.push(cur); continue; }
              if (this.accept("default")) { this.expect(":"); cur = { def: true, body: [] }; cases.push(cur); continue; }
              var s = this.stmt(); if (!cur) { cur = { v: null, body: [] }; cases.push(cur); } cur.body.push(s);
            }
            this.next();
            return { k: "switch", e: se, cases: cases, line: t.line };
          }
          case "else": throw new CError(t.line, t.col, "'else' without a previous 'if'", { kind: "else" });
        }
      }
      if (this.accept(";")) return { k: "empty", line: t.line };
      var ex = this.expr();
      this.expect(";");
      return { k: "expr", e: ex, line: t.line };
    },
    expr: function () {
      var e = this.assign();
      while (this.is(",")) { var t = this.next(); e = { k: "comma", a: e, b: this.assign(), line: t.line }; }
      return e;
    },
    assign: function () {
      var l = this.ternary();
      var t = this.peek();
      if (t.t === "op" && ["=", "+=", "-=", "*=", "/=", "%="].indexOf(t.v) >= 0) {
        this.next();
        var r = this.assign();
        return { k: "assign", op: t.v, l: l, r: r, line: t.line, col: t.col };
      }
      return l;
    },
    ternary: function () {
      var c = this.bin(0);
      if (this.is("?")) { var t = this.next(); var a = this.expr(); this.expect(":"); var b = this.ternary(); return { k: "tern", c: c, a: a, b: b, line: t.line }; }
      return c;
    },
    bin: function (lvl) {
      var LV = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
      if (lvl >= LV.length) return this.unary();
      var l = this.bin(lvl + 1);
      for (;;) {
        var t = this.peek();
        if (t.t === "op" && LV[lvl].indexOf(t.v) >= 0) { this.next(); var r = this.bin(lvl + 1); l = { k: "bin", op: t.v, l: l, r: r, line: t.line, col: t.col }; }
        else return l;
      }
    },
    unary: function () {
      var t = this.peek();
      if (t.t === "op") {
        if (t.v === "(" && this.isTypeStart(1)) { this.next(); var ty = this.parseType(); this.expect(")"); return { k: "cast", type: ty, e: this.unary(), line: t.line }; }
        if (["-", "+", "!", "~", "&", "*"].indexOf(t.v) >= 0) { this.next(); return { k: "un", op: t.v, e: this.unary(), line: t.line, col: t.col }; }
        if (t.v === "++" || t.v === "--") { this.next(); return { k: "pre", op: t.v, e: this.unary(), line: t.line }; }
      }
      return this.postfix();
    },
    postfix: function () {
      var e = this.primary();
      for (;;) {
        var t = this.peek();
        if (this.is("(")) {
          this.next(); var args = [];
          if (!this.is(")")) { do { args.push(this.assign()); } while (this.accept(",")); }
          this.expect(")");
          e = { k: "call", f: e, args: args, line: t.line, col: t.col };
        } else if (this.is("[")) {
          this.next(); var ix = this.expr(); this.expect("]");
          e = { k: "index", a: e, i: ix, line: t.line };
        } else if (this.is("++") || this.is("--")) {
          this.next(); e = { k: "post", op: t.v, e: e, line: t.line };
        } else return e;
      }
    },
    primary: function () {
      var t = this.next();
      if (t.t === "num") return { k: "num", v: t.v, f: t.f, fl: t.fl, line: t.line, col: t.col };
      if (t.t === "str") return { k: "str", v: t.v, line: t.line, col: t.col };
      if (t.t === "chr") return { k: "num", v: t.v, chr: true, line: t.line, col: t.col };
      if (t.t === "id") return { k: "id", name: t.v, line: t.line, col: t.col };
      if (t.t === "op" && t.v === "(") { var e = this.expr(); this.expect(")"); return e; }
      if (t.t === "eof") throw new CError(t.line, t.col, "expected expression at end of input", { kind: "eof" });
      var pv = this.toks[this.p - 2] || t;
      throw new CError(t.line, t.col, "expected expression before " + this.desc(t), { kind: "exprexp", tok: t.v });
    }
  };

  /* ---------------- Analise semantica ---------------- */
  function typeName(t) {
    if (!t) return "int";
    if (typeof t === "string") return ({ int: "int", unsigned: "unsigned int", long: "long int", ulong: "long unsigned int", short: "short int", char: "char", float: "float", double: "double", str: "char *", void: "void", uchar: "unsigned char", ushort: "short unsigned int" })[t] || t;
    var base = typeName(t.base);
    if (t.arrOf) return base + " (*)[" + t.arrOf + "]";
    if (t.ptr) return base + " " + new Array(t.ptr + 1).join("*");
    return base;
  }
  function isIntT(b) { return ["int", "unsigned", "long", "ulong", "short", "char", "uchar", "ushort"].indexOf(b) >= 0; }
  function isFloatT(b) { return b === "float" || b === "double"; }

  function levenshtein(a, b) {
    var m = [], i, j;
    for (i = 0; i <= a.length; i++) { m[i] = [i]; }
    for (j = 0; j <= b.length; j++) m[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return m[a.length][b.length];
  }
  function suggest(name, list) {
    var best = null, bd = 99;
    list.forEach(function (c) { var d = levenshtein(name.toLowerCase(), c.toLowerCase()); if (d < bd && d <= Math.max(1, Math.floor(c.length / 3))) { bd = d; best = c; } });
    return best;
  }

  function analyze(prog, diags) {
    var headers = {};
    prog.includes.forEach(function (inc) {
      if (!inc.name) return;
      if (KNOWN_HEADERS.indexOf(inc.name) < 0) {
        var s = suggest(inc.name, KNOWN_HEADERS);
        throw new CError(inc.line, inc.col + 9, inc.name + ": No such file or directory", { kind: "nofile", name: inc.name, sug: s });
      }
      headers[inc.name] = true;
    });
    var funcs = {};
    prog.protos.forEach(function (f) { funcs[f.name] = f; });
    prog.funcs.forEach(function (f) {
      if (funcs[f.name] && funcs[f.name].body) throw new CError(f.line, 1, "redefinition of '" + f.name + "'", { kind: "redef", name: f.name });
      funcs[f.name] = f;
    });
    var funcState = { cur: null, reported: {} };
    var globals = {};
    prog.globals.forEach(function (d) { d.items.forEach(function (it) { globals[it.name] = { type: it.type, arr: it.arr, used: true, init: true, global: true }; }); });

    function err(line, col, msg, extra) { diags.push(new CError(line, col, msg, extra)); }
    function warn(line, col, msg, extra) { extra = extra || {}; extra.warn = true; diags.push(new CError(line, col, msg, extra)); }

    function lookup(scopes, name) {
      for (var i = scopes.length - 1; i >= 0; i--) if (scopes[i].hasOwnProperty(name)) return scopes[i][name];
      if (globals.hasOwnProperty(name)) return globals[name];
      return null;
    }
    function allNames(scopes) {
      var out = Object.keys(globals);
      scopes.forEach(function (s) { out = out.concat(Object.keys(s)); });
      return out;
    }

    function exprType(e, scopes) {
      if (!e) return { base: "int" };
      switch (e.k) {
        case "num": return { base: e.chr ? "char" : (e.f ? (e.fl ? "float" : "double") : "int"), lit: true };
        case "str": return { base: "char", ptr: 1, str: true };
        case "id": {
          var v = lookup(scopes, e.name);
          if (v) { if (v.arr !== null && v.arr !== undefined) return { base: v.type.base, ptr: (v.type.ptr || 0) + 1, arrOf: v.arr, isArr: true }; return v.type; }
          if (LIB_CONST[e.name]) return { base: "int" };
          return { base: "int" };
        }
        case "call": {
          var fn = e.f.name;
          if (funcs[fn]) return funcs[fn].ret;
          if (LIB[fn]) return LIB[fn].ret === "str" ? { base: "char", ptr: 1 } : { base: LIB[fn].ret };
          return { base: "int" };
        }
        case "bin": {
          if (["==", "!=", "<", ">", "<=", ">=", "&&", "||"].indexOf(e.op) >= 0) return { base: "int" };
          var a = exprType(e.l, scopes), b = exprType(e.r, scopes);
          if (a.ptr) return a; if (b.ptr) return b;
          if (a.base === "double" || b.base === "double") return { base: "double" };
          if (a.base === "float" || b.base === "float") return { base: "float" };
          if (a.base === "ulong" || b.base === "ulong") return { base: "ulong" };
          if (a.base === "long" || b.base === "long") return { base: "long" };
          if (a.base === "unsigned" || b.base === "unsigned") return { base: "unsigned" };
          return { base: "int" };
        }
        case "un": {
          var it = exprType(e.e, scopes);
          if (e.op === "&") { if (it.isArr) return { base: it.base, ptr: 1, arrOf: it.arrOf }; return { base: it.base, ptr: (it.ptr || 0) + 1 }; }
          if (e.op === "*") return { base: it.base, ptr: Math.max(0, (it.ptr || 0) - 1) };
          if (e.op === "!") return { base: "int" };
          if (it.base === "char" || it.base === "short") return { base: "int" };
          return it;
        }
        case "pre": case "post": return exprType(e.e, scopes);
        case "assign": return exprType(e.l, scopes);
        case "cast": return e.type;
        case "tern": return exprType(e.a, scopes);
        case "comma": return exprType(e.b, scopes);
        case "index": { var at = exprType(e.a, scopes); return { base: at.base, ptr: Math.max(0, (at.ptr || 0) - 1) }; }
      }
      return { base: "int" };
    }

    function promoted(t) {
      if (t.ptr) return t;
      if (t.base === "float") return { base: "double" };
      if (["char", "short", "uchar", "ushort"].indexOf(t.base) >= 0) return { base: "int" };
      return t;
    }

    function checkFormat(e, scopes, isScanf) {
      var a0 = e.args[0];
      if (!a0) { err(e.line, e.col, "too few arguments to function '" + e.f.name + "'", { kind: "fewargs", name: e.f.name }); return; }
      if (a0.k !== "str") return;
      var fmt = a0.v, re = /%[-+ #0]*(\d+|\*)?(\.\d+)?(hh|h|ll|l|L)?([diufFeEgGxXoscp%])/g, m, argi = 1;
      while ((m = re.exec(fmt))) {
        if (m[4] === "%") continue;
        var spec = "%" + (m[3] || "") + m[4], want;
        var len = m[3] || "";
        if (isScanf) {
          want = ({ d: "int", i: "int", u: "unsigned", f: len === "l" ? "double" : "float", e: "float", g: "float", c: "char", s: "char", x: "unsigned" })[m[4]] || "int";
          if (len === "l" && (m[4] === "d" || m[4] === "i")) want = "long";
          if (len === "l" && m[4] === "u") want = "ulong";
        } else {
          want = ({ d: "int", i: "int", u: "unsigned", f: "double", F: "double", e: "double", E: "double", g: "double", G: "double", c: "int", s: "str", x: "unsigned", X: "unsigned", o: "unsigned", p: "ptr" })[m[4]] || "int";
          if (len === "l" && (m[4] === "d" || m[4] === "i")) want = "long";
          if (len === "l" && (m[4] === "u" || m[4] === "x")) want = "ulong";
        }
        var arg = e.args[argi];
        var wantName = isScanf ? (m[4] === "s" ? "char *" : typeName(want) + " *") : (want === "str" ? "char *" : typeName(want));
        if (!arg) {
          warn(a0.line, a0.col, "format '" + spec + "' expects a matching '" + wantName + "' argument [-Wformat=]", { kind: "fmtmissing", spec: spec, want: wantName });
          argi++; continue;
        }
        var at = exprType(arg, scopes);
        var ok = true, gotName;
        if (isScanf) {
          if (m[4] === "s") { ok = (at.ptr === 1 && at.base === "char" && !at.arrOf) || (at.isArr && at.base === "char"); if (at.arrOf && !at.isArr) ok = false; }
          else ok = at.ptr === 1 && !at.arrOf && (at.base === want || (want === "char" && at.base === "char"));
          gotName = typeName(at);
          if (!ok && !at.ptr) {
            warn(arg.line, arg.col || 1, "format '" + spec + "' expects argument of type '" + wantName + "', but argument " + (argi + 1) + " has type '" + typeName(at) + "' [-Wformat=]", { kind: "scanfamp", spec: spec, name: arg.name });
            argi++; continue;
          }
        } else {
          var pt = promoted(at);
          if (want === "str") ok = at.ptr >= 1 && at.base === "char";
          else if (want === "ptr") ok = !!at.ptr;
          else if (at.ptr) ok = false;
          else if (want === "double") ok = isFloatT(pt.base);
          else if (want === "int" || want === "unsigned") ok = pt.base === "int" || pt.base === "unsigned";
          else if (want === "long" || want === "ulong") ok = pt.base === "long" || pt.base === "ulong";
          gotName = typeName(pt);
        }
        if (!ok) warn(arg.line, arg.col || 1, "format '" + spec + "' expects argument of type '" + wantName + "', but argument " + (argi + 1) + " has type '" + gotName + "' [-Wformat=]", { kind: isScanf ? "scanftype" : "fmttype", spec: spec, got: gotName });
        argi++;
      }
      if (argi < e.args.length) warn(a0.line, a0.col, "too many arguments for format [-Wformat-extra-args]", { kind: "fmtextra" });
    }

    function walkExpr(e, scopes, ctx) {
      if (!e) return;
      switch (e.k) {
        case "id": {
          var v = lookup(scopes, e.name);
          if (v) { v.used = true; if (!v.init && !ctx.lvalue && !v.global && v.arr == null && !v.reportedUninit && !ctx.addr) { v.reportedUninit = true; warn(e.line, e.col, "'" + e.name + "' is used uninitialized [-Wuninitialized]", { kind: "uninit", name: e.name }); } return; }
          if (LIB_CONST[e.name]) {
            if (!headers[LIB_CONST[e.name].h]) { if (!funcState.reported[e.name]) { funcState.reported[e.name] = true; err(e.line, e.col, "'" + e.name + "' undeclared (first use in this function)", { kind: "undeclconst", name: e.name, h: LIB_CONST[e.name].h }); } }
            return;
          }
          if (funcs[e.name] || LIB[e.name]) return;
          if (!funcState.reported[e.name]) {
            funcState.reported[e.name] = true;
            var s = suggest(e.name, allNames(scopes));
            err(e.line, e.col, "'" + e.name + "' undeclared (first use in this function)" + (s ? "; did you mean '" + s + "'?" : ""), { kind: "undecl", name: e.name, sug: s });
          }
          return;
        }
        case "call": {
          if (e.f.k !== "id") { walkExpr(e.f, scopes, {}); }
          else {
            var fn = e.f.name;
            if (lookup(scopes, fn)) { err(e.line, e.col, "called object '" + fn + "' is not a function or function pointer", { kind: "notfunc", name: fn }); }
            else if (funcs[fn]) {
              var f = funcs[fn];
              if (f.params.length !== e.args.length) err(e.line, e.col, (e.args.length < f.params.length ? "too few" : "too many") + " arguments to function '" + fn + "'", { kind: "argcount", name: fn, want: f.params.length, got: e.args.length });
            } else if (LIB[fn]) {
              if (!headers[LIB[fn].h]) err(e.line, e.col, "implicit declaration of function '" + fn + "' [-Wimplicit-function-declaration]", { kind: "implicit", name: fn, h: LIB[fn].h });
            } else {
              var s2 = suggest(fn, Object.keys(LIB).concat(Object.keys(funcs)));
              err(e.line, e.col, "implicit declaration of function '" + fn + "'" + (s2 ? "; did you mean '" + s2 + "'?" : "") + " [-Wimplicit-function-declaration]", { kind: "unknownfunc", name: fn, sug: s2 });
            }
            if (fn === "printf" || fn === "scanf") checkFormat(e, scopes, fn === "scanf");
            if (fn === "scanf") e.args.slice(1).forEach(function (a) { if (a.k === "un" && a.op === "&" && a.e.k === "id") { var vv = lookup(scopes, a.e.name); if (vv) vv.init = true; } else if (a.k === "id") { var v3 = lookup(scopes, a.name); if (v3 && v3.arr != null) v3.init = true; } });
          }
          e.args.forEach(function (a) { walkExpr(a, scopes, a.k === "un" && a.op === "&" ? { addr: true } : {}); });
          return;
        }
        case "assign":
          if (e.l.k !== "id" && e.l.k !== "index" && !(e.l.k === "un" && e.l.op === "*")) err(e.line, e.col, "lvalue required as left operand of assignment", { kind: "lvalue" });
          walkExpr(e.r, scopes, {});
          if (e.l.k === "id") {
            var lv = lookup(scopes, e.l.name);
            if (lv && lv.arr != null && e.r.k === "str") err(e.line, e.col, "assignment to expression with array type", { kind: "arrassign" });
            if (e.op !== "=") walkExpr(e.l, scopes, {});
            else walkExpr(e.l, scopes, { lvalue: true });
            if (lv) lv.init = true;
          } else walkExpr(e.l, scopes, { lvalue: true });
          return;
        case "un": walkExpr(e.e, scopes, e.op === "&" ? { addr: true } : {}); return;
        case "pre": case "post": walkExpr(e.e, scopes, {}); return;
        case "bin":
          walkExpr(e.l, scopes, {}); walkExpr(e.r, scopes, {});
          if (e.op === "/" && e.r.k === "num" && e.r.v === 0 && !e.r.f) warn(e.line, e.col, "division by zero [-Wdiv-by-zero]", { kind: "div0" });
          return;
        case "tern": walkExpr(e.c, scopes, {}); walkExpr(e.a, scopes, {}); walkExpr(e.b, scopes, {}); return;
        case "comma": walkExpr(e.a, scopes, {}); walkExpr(e.b, scopes, {}); return;
        case "cast": walkExpr(e.e, scopes, {}); return;
        case "index": walkExpr(e.a, scopes, { addr: true }); walkExpr(e.i, scopes, {}); return;
      }
    }

    function declare(scopes, it, isParam) {
      var top = scopes[scopes.length - 1];
      if (top.hasOwnProperty(it.name)) err(it.line, it.col || 1, "redeclaration of '" + it.name + "' with no linkage", { kind: "redecl", name: it.name });
      top[it.name] = { type: it.type, arr: it.arr, used: !!isParam, init: !!isParam || !!it.init || it.arr != null, line: it.line, col: it.col, param: isParam };
    }

    function closeScope(scope) {
      Object.keys(scope).forEach(function (n) {
        var v = scope[n];
        if (!v.used && !v.param) warn(v.line, v.col || 1, "unused variable '" + n + "' [-Wunused-variable]", { kind: "unused", name: n });
      });
    }

    var hasRet;
    function walkStmt(s, scopes) {
      if (!s) return;
      switch (s.k) {
        case "block": scopes.push({}); s.body.forEach(function (x) { walkStmt(x, scopes); }); closeScope(scopes.pop()); return;
        case "decl": s.items.forEach(function (it) {
          if (it.type.base === "void" && !it.type.ptr) err(it.line, it.col, "variable or field '" + it.name + "' declared void", { kind: "voidvar" });
          if (it.init) {
            if (it.init.k === "list") it.init.items.forEach(function (x) { walkExpr(x, scopes, {}); });
            else walkExpr(it.init, scopes, {});
            if (it.arr == null && !it.type.ptr && it.init.k === "str") warn(it.line, it.col, "initialization of '" + typeName(it.type) + "' from 'char *' makes integer from pointer without a cast [-Wint-conversion]", { kind: "strtoint", name: it.name });
            if (it.arr != null && it.arr > 0 && it.init.k === "str" && it.init.v.length > it.arr) warn(it.line, it.col, "initializer-string for array of 'char' is too long", { kind: "strlong", name: it.name });
          }
          declare(scopes, it, false);
        }); return;
        case "return": hasRet = true; walkExpr(s.e, scopes, {}); return;
        case "if": walkExpr(s.c, scopes, {}); walkStmt(s.th, scopes); walkStmt(s.el, scopes); return;
        case "while": case "do": walkExpr(s.c, scopes, {}); walkStmt(s.body, scopes); return;
        case "for": scopes.push({}); if (s.init) { if (s.init.k === "decl") walkStmt(s.init, scopes); else walkExpr(s.init.e, scopes, {}); } walkExpr(s.c, scopes, {}); walkExpr(s.step, scopes, {}); walkStmt(s.body, scopes); closeScope(scopes.pop()); return;
        case "switch": walkExpr(s.e, scopes, {}); scopes.push({}); s.cases.forEach(function (c) { c.body.forEach(function (x) { walkStmt(x, scopes); }); }); closeScope(scopes.pop()); return;
        case "expr": walkExpr(s.e, scopes, {}); return;
      }
    }

    prog.funcs.forEach(function (f) {
      funcState.cur = f; funcState.reported = {};
      var sc = {}; var scopes = [sc];
      f.params.forEach(function (p) { if (p.name) declare(scopes, { name: p.name, type: p.type, arr: null, line: p.line }, true); });
      hasRet = false;
      var count0 = diags.length;
      f.body.body.forEach(function (x) { walkStmt(x, scopes); });
      closeScope(sc);
      if (f.ret.base !== "void" && !f.ret.ptr && f.name !== "main" && !hasRet) warn(f.endLine, 1, "control reaches end of non-void function [-Wreturn-type]", { kind: "noreturn", name: f.name });
      var added = diags.slice(count0);
      if (added.length) added[0].fn = f.name;
      for (var i = count0; i < diags.length; i++) diags[i].fn = f.name;
    });

    if (!funcs.main || !funcs.main.body) {
      diags.push(new CError(0, 0, "undefined reference to `WinMain'", { kind: "winmain", link: true }));
    }
    prog.funcs.forEach(function (f) { if (!f.body) return; });
    // prototipos sem definicao usados
    Object.keys(funcs).forEach(function (n) { if (!funcs[n].body && n !== "main") funcs[n].protoOnly = true; });
    return { headers: headers, funcs: funcs };
  }

  function compile(src) {
    var diags = [];
    var prog = null, info = null;
    try {
      var toks = lex(src, diags);
      var P = new Parser(toks, diags);
      prog = P.program();
      info = analyze(prog, diags);
    } catch (e) {
      if (e instanceof CError) { diags.push(e); prog = null; }
      else throw e;
    }
    var errors = diags.filter(function (d) { return !d.extra.warn; });
    var warnings = diags.filter(function (d) { return d.extra.warn; });
    errors.forEach(function (d) { if (d.extra.kind === "unknownfunc" && prog) { /* erro de linkagem tambem existiria */ } });
    diags.sort(function (a, b) { if (a.extra.link) return 1; if (b.extra.link) return -1; return a.line - b.line || a.col - b.col; });
    return { ok: errors.length === 0 && !!prog, prog: prog, info: info, diags: diags, errors: errors.length, warnings: warnings.length };
  }

  /* ---------------- Traducoes ---------------- */
  function explain(d) {
    var k = d.extra.kind, x = d.extra;
    switch (k) {
      case "semi": return "Falta um ponto e vírgula | ; | no fim da instrução. Olhe a linha indicada e também a linha de cima: o erro costuma estar no fim da instrução anterior";
      case "paren": return "Falta fechar " + (x.want === ")" ? "um parêntese | ) |" : "um colchete | ] |") + ". Confira se cada abertura tem o seu fechamento";
      case "expect": return "O compilador esperava encontrar '" + x.want + "' neste ponto. Confira a digitação e se nada ficou faltando";
      case "eof": return "O arquivo terminou antes do esperado. Quase sempre é uma chave } que ficou faltando no fim da função";
      case "brace": return "Depois do cabeçalho da função deve vir a chave { abrindo o bloco";
      case "quote": return "Faltam as aspas de fechamento ( " + (x.q || '"') + " ). Todo texto precisa abrir e fechar aspas na mesma linha";
      case "comment": return "Um comentário /* foi aberto e não foi fechado com */";
      case "stray": return "Existe um caractere estranho no código ( " + x.ch + " ). Isso acontece muito ao copiar código de PDF ou do Word, que trocam as aspas por aspas curvas. Apague e digite de novo";
      case "type": return "O compilador não conhece o tipo '" + x.name + "'. Lembre que C diferencia maiúsculas de minúsculas: o certo é int, float, double ou char, tudo minúsculo";
      case "toplevel": return "Fora das funções só podem ficar os #include, as declarações e as funções. Confira se alguma instrução ficou fora das chaves { } da main";
      case "include": return "O #include precisa do nome da biblioteca entre < > , por exemplo #include <stdio.h>";
      case "directive": return "Diretiva desconhecida. As diretivas começam com # e a mais usada é #include";
      case "nofile": return "A biblioteca " + x.name + " não existe" + (x.sug ? " Você quis dizer " + x.sug + "?" : "") + " Confira a escrita, por exemplo stdio.h";
      case "implicit": return "Você usou " + x.name + " sem incluir a biblioteca. Coloque #include <" + x.h + "> no início do código";
      case "unknownfunc": return "A função '" + x.name + "' não existe" + (x.sug ? " Você quis dizer " + x.sug + "?" : " Confira a escrita");
      case "undecl": return "A variável '" + x.name + "' não foi declarada" + (x.sug ? " Você quis dizer " + x.sug + "?" : "") + " Toda variável precisa ser criada antes de usar, por exemplo: int " + x.name + ";";
      case "undeclconst": return "'" + x.name + "' faz parte da biblioteca " + x.h + ". Coloque #include <" + x.h + "> no início do código";
      case "winmain": return "O programa não tem a função main | ou ela foi escrita errada, como Main ou mian |. Todo programa em C precisa de int main()";
      case "ld": return "Mensagem do linker, que junta as partes do programa. Ela aparece junto com o erro acima: corrija aquele e esta some";
      case "fmttype": return "O formato no printf não combina com o tipo da variável. Use %d para int, %f para float e double, %c para char e %s para texto";
      case "scanftype": return "O formato no scanf não combina com o tipo da variável. Use %d para int, %f para float, %lf para double e %s para texto";
      case "scanfamp": return "Faltou o & antes da variável no scanf. O certo é scanf(\"" + x.spec + "\", &" + (x.name || "variavel") + ");";
      case "fmtmissing": return "O texto do printf/scanf tem um " + x.spec + ", mas nenhuma variável foi passada para ele";
      case "fmtextra": return "Você passou mais variáveis do que formatos | %d, %f... | no texto";
      case "unused": return "A variável '" + x.name + "' foi criada mas nunca usada. Não impede o programa de rodar, é só um aviso";
      case "uninit": return "A variável '" + x.name + "' está sendo usada sem ter recebido valor. Ela vai mostrar um valor aleatório | lixo de memória |";
      case "noreturn": return "A função '" + x.name + "' deveria devolver um valor com return, mas termina sem return";
      case "argcount": return "A função '" + x.name + "' espera " + x.want + " valor(es), mas recebeu " + x.got + "";
      case "redecl": return "A variável '" + x.name + "' foi declarada duas vezes. Use outro nome ou apague uma das declarações";
      case "redef": return "A função '" + x.name + "' foi escrita duas vezes no mesmo arquivo";
      case "implicitint": return "Faltou o tipo da função. Escreva int main() em vez de só main()";
      case "escape": return "Sequência de escape desconhecida. As mais usadas são \\n | nova linha | e \\t | tabulação |";
      case "exprexp": return "O compilador esperava um valor ou uma variável neste ponto. Confira se não sobrou ou faltou algum símbolo";
      case "lvalue": return "Do lado esquerdo do = precisa ficar uma variável. Para comparar use == .";
      case "strtoint": return "Você colocou um texto entre aspas duplas numa variável que não é de texto. Para uma letra use aspas simples: 'L'. Para texto use char nome[20]";
      case "strlong": return "O texto é maior que o tamanho do vetor. Aumente o número entre [ ]";
      case "arrassign": return "Não dá para usar = para colocar texto num vetor de char depois de criado. Faça isso na declaração";
      case "div0": return "Divisão por zero. O programa vai travar ao executar essa conta";
      case "notfunc": return "'" + x.name + "' é uma variável, não uma função";
      case "fewargs": return "Faltam valores na chamada da função";
      case "voidvar": return "void significa \"vazio\": não dá para criar variável desse tipo";
      case "ppinside": return "O #include deve ficar no início do arquivo, fora da main";
      case "else": return "Esse else não tem um if antes dele. Confira as chaves { }";
      case "param": return "Os parâmetros da função precisam ter tipo, por exemplo int a, int b";
      case "declname": return "Depois do tipo deve vir o nome da variável";
    }
    return "";
  }

  /* ---------------- Execucao ---------------- */
  var CP = null;
  function setCodepage(map) { CP = map; }

  function Crash(code, msg) { this.code = code; this.msg = msg; }
  function Exit(code) { this.code = code; }

  function coerce(v, base, ptr) {
    if (ptr) return v;
    switch (base) {
      case "int": return Math.trunc(v) | 0;
      case "unsigned": return Math.trunc(v) >>> 0;
      case "short": return (Math.trunc(v) << 16) >> 16;
      case "ushort": return Math.trunc(v) & 0xffff;
      case "char": return (Math.trunc(v) << 24) >> 24;
      case "uchar": return Math.trunc(v) & 0xff;
      case "long": return Math.trunc(v) | 0;
      case "ulong": return Math.trunc(v) >>> 0;
      case "float": return Math.fround(v);
      default: return v;
    }
  }

  function fmtNum(v, prec, spec) {
    if (!isFinite(v)) return isNaN(v) ? "nan" : (v < 0 ? "-inf" : "inf");
    if (spec === "e" || spec === "E") { var s = v.toExponential(prec); s = s.replace(/e([+-])(\d)$/, "e$10$2"); return spec === "E" ? s.toUpperCase() : s; }
    if (spec === "g" || spec === "G") { var g = Number(v.toPrecision(prec || 6)).toString(); return g; }
    return v.toFixed(prec);
  }

  function cformat(fmt, args, getStr) {
    var out = "", ai = 0;
    var re = /%([-+ #0]*)(\d+|\*)?(?:\.(\d+|\*))?(hh|h|ll|l|L)?([diufFeEgGxXoscp%])/g, last = 0, m;
    while ((m = re.exec(fmt))) {
      out += fmt.slice(last, m.index); last = re.lastIndex;
      var flags = m[1], width = m[2], prec = m[3], spec = m[5], s;
      if (spec === "%") { out += "%"; continue; }
      if (width === "*") width = String(args[ai++] ? args[ai - 1].v : 0);
      if (prec === "*") prec = String(args[ai++] ? args[ai - 1].v : 0);
      var a = args[ai++];
      var v = a ? a.v : 0, t = a ? a.t : "int";
      var isF = t === "float" || t === "double";
      switch (spec) {
        case "d": case "i":
          if (!a) v = 4200736; else if (isF) v = garbageInt(v); else if (t === "str") v = 4214784;
          s = String(Math.trunc(v) | 0); if (m[4] === "l") s = String(Math.trunc(v)); break;
        case "u": if (isF) v = garbageInt(v); s = String(Math.trunc(v) >>> 0); break;
        case "x": case "X": s = (Math.trunc(v) >>> 0).toString(16); if (spec === "X") s = s.toUpperCase(); break;
        case "o": s = (Math.trunc(v) >>> 0).toString(8); break;
        case "f": case "F": case "e": case "E": case "g": case "G":
          if (!a || (!isF && t !== "double")) v = 0;
          s = fmtNum(v, prec === undefined ? 6 : parseInt(prec, 10), spec); break;
        case "c": s = String.fromCharCode(((Math.trunc(v) % 256) + 256) % 256); break;
        case "s": s = a ? (t === "str" ? String(v) : getStr(a)) : "(null)"; if (prec !== undefined) s = s.slice(0, parseInt(prec, 10)); break;
        case "p": s = "000000000061FE1C"; break;
      }
      if (flags.indexOf("+") >= 0 && /^[0-9]/.test(s) && "dieEfFgG".indexOf(spec) >= 0) s = "+" + s;
      if (width) {
        var w = parseInt(width, 10);
        if (s.length < w) {
          if (flags.indexOf("-") >= 0) s = s + new Array(w - s.length + 1).join(" ");
          else if (flags.indexOf("0") >= 0 && "sc".indexOf(spec) < 0) { var neg = s[0] === "-"; var body = neg ? s.slice(1) : s; s = (neg ? "-" : "") + new Array(w - s.length + 1).join("0") + body; }
          else s = new Array(w - s.length + 1).join(" ") + s;
        }
      }
      out += s;
    }
    return out + fmt.slice(last);
  }
  function garbageInt(v) { var x = Math.abs(Math.round(v * 1000003)) % 2147483647; return x || 1717986918; }

  function Runtime(compiled, io) {
    this.c = compiled; this.io = io; this.locale = false; this.inbuf = ""; this.steps = 0; this.callDepth = 0;
    this.frames = [];
  }
  Runtime.prototype = {
    write: function (s) {
      if (!this.locale && CP && /[^\x00-\x7f]/.test(s)) { this.mojibake = true; s = s.replace(/[^\x00-\x7f]/g, function (ch) { return CP[ch] || ch; }); }
      this.io.write(s);
    },
    readToken: function* (allowEmpty) {
      for (;;) {
        var m = /^\s*(\S+)/.exec(this.inbuf);
        if (m) { this.inbuf = this.inbuf.slice(m[0].length); return m[1]; }
        var line = yield { k: "input" };
        if (line === null || line === undefined) return null;
        this.inbuf += line + "\n";
      }
    },
    readChar: function* () {
      for (;;) {
        if (this.inbuf.length) { var c = this.inbuf[0]; this.inbuf = this.inbuf.slice(1); return c; }
        var line = yield { k: "input" };
        if (line === null || line === undefined) return null;
        this.inbuf += line + "\n";
      }
    },
    lookup: function (name) {
      var f = this.frames[this.frames.length - 1];
      for (var i = f.scopes.length - 1; i >= 0; i--) if (f.scopes[i].hasOwnProperty(name)) return f.scopes[i][name];
      if (this.globals.hasOwnProperty(name)) return this.globals[name];
      return null;
    },
    declVar: function (name, type, arr, value, line) {
      var f = this.frames[this.frames.length - 1];
      var v = { name: name, type: type, arr: arr, value: value, line: line };
      f.scopes[f.scopes.length - 1][name] = v;
      return v;
    },
    run: function* () {
      var prog = this.c.prog;
      this.funcs = {};
      var self = this;
      prog.funcs.forEach(function (f) { self.funcs[f.name] = f; });
      this.globals = {};
      this.frames.push({ name: "(global)", scopes: [this.globals] });
      for (var gi = 0; gi < prog.globals.length; gi++) yield* this.execDecl(prog.globals[gi], true);
      this.frames.pop();
      var main = this.funcs.main;
      var r = yield* this.callUser(main, [], main.line);
      return r ? coerce(r.v, "int") : 0;
    },
    callUser: function* (f, args, line) {
      if (this.callDepth > 2000) throw new Crash(-1073741571, "stack overflow");
      this.callDepth++;
      var scope = {};
      var frame = { name: f.name, scopes: [scope], line: line };
      for (var i = 0; i < f.params.length; i++) {
        var p = f.params[i], a = args[i] || { v: 0, t: "int" };
        if (!p.name) continue;
        scope[p.name] = { name: p.name, type: p.type, arr: null, value: p.type.ptr ? a.v : coerce(a.v, p.type.base), ref: a.ref };
        if (p.type.ptr && a.t === "str") scope[p.name].strval = a.v;
      }
      this.frames.push(frame);
      var res = yield* this.execBlock(f.body, true);
      this.frames.pop();
      this.callDepth--;
      if (res && res.type === "return") {
        if (f.ret.base === "void") return null;
        if (!res.v) return { v: 0, t: f.ret.base };
        return { v: coerce(res.v.v, f.ret.base, f.ret.ptr), t: f.ret.ptr ? "str" : f.ret.base };
      }
      if (f.ret.base === "void") return null;
      return { v: f.name === "main" ? 0 : 4200960, t: f.ret.base };
    },
    execBlock: function* (b, isFuncBody) {
      var f = this.frames[this.frames.length - 1];
      if (!isFuncBody) f.scopes.push({});
      try {
        for (var i = 0; i < b.body.length; i++) {
          var r = yield* this.exec(b.body[i]);
          if (r) return r;
        }
      } finally { if (!isFuncBody) f.scopes.pop(); }
      if (isFuncBody) yield { k: "line", line: this.endLine(b) };
      return null;
    },
    endLine: function (b) { var f = this.funcs; for (var n in f) if (f[n].body === b) return f[n].endLine; return b.line; },
    tick: function () { if (++this.steps > 3000000) throw new Crash(null, "loop"); },
    exec: function* (s) {
      this.tick();
      switch (s.k) {
        case "block": return yield* this.execBlock(s, false);
        case "decl": yield { k: "line", line: s.line }; yield* this.execDecl(s, false); return null;
        case "expr": yield { k: "line", line: s.line }; yield* this.eval(s.e); return null;
        case "empty": return null;
        case "return": {
          yield { k: "line", line: s.line };
          var v = s.e ? yield* this.eval(s.e) : null;
          return { type: "return", v: v };
        }
        case "if": {
          yield { k: "line", line: s.line };
          var c = yield* this.eval(s.c);
          if (this.truthy(c)) return yield* this.exec(s.th);
          else if (s.el) return yield* this.exec(s.el);
          return null;
        }
        case "while": {
          for (;;) {
            yield { k: "line", line: s.line };
            this.tick();
            var wc = yield* this.eval(s.c);
            if (!this.truthy(wc)) break;
            var r = yield* this.exec(s.body);
            if (r) { if (r.type === "break") break; if (r.type === "continue") continue; return r; }
          }
          return null;
        }
        case "do": {
          for (;;) {
            var r2 = yield* this.exec(s.body);
            if (r2) { if (r2.type === "break") break; if (r2.type !== "continue") return r2; }
            yield { k: "line", line: s.line };
            this.tick();
            var dc = yield* this.eval(s.c);
            if (!this.truthy(dc)) break;
          }
          return null;
        }
        case "for": {
          var fr = this.frames[this.frames.length - 1];
          fr.scopes.push({});
          try {
            yield { k: "line", line: s.line };
            if (s.init) { if (s.init.k === "decl") yield* this.execDecl(s.init, false); else yield* this.eval(s.init.e); }
            for (;;) {
              this.tick();
              if (s.c) { var fc = yield* this.eval(s.c); if (!this.truthy(fc)) break; }
              var r3 = yield* this.exec(s.body);
              if (r3) { if (r3.type === "break") break; if (r3.type !== "continue") return r3; }
              yield { k: "line", line: s.line };
              if (s.step) yield* this.eval(s.step);
            }
          } finally { fr.scopes.pop(); }
          return null;
        }
        case "switch": {
          yield { k: "line", line: s.line };
          var sv = yield* this.eval(s.e), start = -1;
          for (var i = 0; i < s.cases.length; i++) {
            var cs = s.cases[i];
            if (cs.def) continue;
            if (cs.v) { var cv = yield* this.eval(cs.v); if (cv.v === sv.v) { start = i; break; } }
          }
          if (start < 0) for (var j = 0; j < s.cases.length; j++) if (s.cases[j].def) { start = j; break; }
          if (start < 0) return null;
          for (var k = start; k < s.cases.length; k++) {
            for (var q = 0; q < s.cases[k].body.length; q++) {
              var r4 = yield* this.exec(s.cases[k].body[q]);
              if (r4) { if (r4.type === "break") return null; return r4; }
            }
          }
          return null;
        }
        case "break": yield { k: "line", line: s.line }; return { type: "break" };
        case "continue": yield { k: "line", line: s.line }; return { type: "continue" };
      }
      return null;
    },
    execDecl: function* (s, global) {
      for (var i = 0; i < s.items.length; i++) {
        var it = s.items[i];
        if (it.arr !== null && it.arr !== undefined) {
          var size = it.arr;
          if (typeof size === "object" && size !== null) { var sz = yield* this.eval(size); size = sz.v; }
          if (it.type.base === "char" && !it.type.ptr) {
            var sv = "";
            if (it.init && it.init.k === "str") sv = it.init.v;
            if (size === -1) size = sv.length + 1;
            if (sv.length > size) sv = sv.slice(0, size);
            this.declVar(it.name, it.type, size, sv, it.line);
          } else {
            var arr = [];
            if (it.init && it.init.k === "list") { for (var j = 0; j < it.init.items.length; j++) { var ev = yield* this.eval(it.init.items[j]); arr.push(coerce(ev.v, it.type.base)); } }
            if (size === -1) size = arr.length;
            while (arr.length < size) arr.push(it.init ? 0 : (global ? 0 : 0));
            this.declVar(it.name, it.type, size, arr, it.line);
          }
        } else {
          var val, uninit = false;
          if (it.init) {
            var e = yield* this.eval(it.init);
            if (it.type.ptr) val = e.v; else val = coerce(e.t === "str" ? 4214784 : e.v, it.type.base);
          } else if (global) val = 0;
          else { uninit = true; val = isFloatT(it.type.base) ? 0 : (it.type.base === "char" ? 0 : 16); }
          var v = this.declVar(it.name, it.type, null, val, it.line);
          v.uninit = uninit;
          if (it.type.ptr && it.init && it.init.k === "str") v.strval = it.init.v;
        }
      }
    },
    truthy: function (r) { return r.t === "str" ? true : r.v !== 0; },
    tOf: function (v) { return v.type.ptr ? "ptr" : v.type.base; },
    readVar: function (e) {
      var v = this.lookup(e.name);
      if (!v) {
        if (LIB_CONST[e.name]) return { v: LIB_CONST[e.name].v, t: "int" };
        throw new Crash(-1073741819, "undef");
      }
      if (v.arr !== null && v.arr !== undefined) {
        if (v.type.base === "char") return { v: v.value, t: "str", arrVar: v };
        return { v: 0, t: "ptr", arrVar: v, ref: { v: v } };
      }
      if (v.type.ptr) { if (v.strval !== undefined) return { v: v.strval, t: "str" }; return { v: v.value, t: "ptr", ref: v.ref }; }
      return { v: v.value, t: v.type.base };
    },
    store: function (lv, val) {
      if (lv.kind === "var") {
        var v = lv.v;
        if (v.type.ptr) { v.value = val.v; if (val.t === "str") v.strval = val.v; return { v: val.v, t: val.t }; }
        v.value = coerce(val.t === "str" ? 4214784 : val.v, v.type.base); v.uninit = false;
        return { v: v.value, t: v.type.base };
      }
      if (lv.kind === "elem") {
        var a = lv.v, i = lv.i;
        if (a.type.base === "char" && typeof a.value === "string") {
          var s = a.value; while (s.length < i) s += "\0";
          var ch = String.fromCharCode(((Math.trunc(val.v) % 256) + 256) % 256);
          a.value = s.slice(0, i) + ch + s.slice(i + 1);
          return { v: val.v, t: "char" };
        }
        a.value[i] = coerce(val.v, a.type.base);
        return { v: a.value[i], t: a.type.base };
      }
    },
    lvalue: function* (e) {
      if (e.k === "id") { var v = this.lookup(e.name); if (!v) throw new Crash(-1073741819); return { kind: "var", v: v }; }
      if (e.k === "index") {
        var av = this.lookup(e.a.name);
        var iv = yield* this.eval(e.i);
        return { kind: "elem", v: av, i: Math.trunc(iv.v) };
      }
      if (e.k === "un" && e.op === "*") { var p = yield* this.eval(e.e); if (p.ref && p.ref.v) return { kind: "var", v: p.ref.v }; throw new Crash(-1073741819); }
      throw new Crash(-1073741819);
    },
    getLv: function (lv) {
      if (lv.kind === "var") return { v: lv.v.value, t: lv.v.type.base };
      var a = lv.v;
      if (typeof a.value === "string") return { v: (a.value.charCodeAt(lv.i) || 0), t: "char" };
      return { v: a.value[lv.i] || 0, t: a.type.base };
    },
    arith: function (op, a, b, line) {
      var ft = (a.t === "double" || b.t === "double") ? "double" : ((a.t === "float" || b.t === "float") ? "float" : null);
      var x = a.v, y = b.v, r;
      if (a.t === "str" || b.t === "str") { x = typeof x === "string" ? 4214784 : x; y = typeof y === "string" ? 4214784 : y; }
      if (ft) {
        switch (op) {
          case "+": r = x + y; break; case "-": r = x - y; break; case "*": r = x * y; break;
          case "/": r = x / y; break;
          case "%": throw new Crash(null, "fmod");
        }
        if (ft === "float") r = Math.fround(r);
        return { v: r, t: ft };
      }
      var it = (a.t === "ulong" || b.t === "ulong") ? "ulong" : ((a.t === "long" || b.t === "long") ? "long" : ((a.t === "unsigned" || b.t === "unsigned") ? "unsigned" : "int"));
      switch (op) {
        case "+": r = x + y; break; case "-": r = x - y; break; case "*": r = Math.imul ? (it === "long" || it === "ulong" ? x * y : Math.imul(x, y)) : x * y; break;
        case "/": if (y === 0) throw new Crash(-1073741676, "div0"); r = Math.trunc(x / y); break;
        case "%": if (y === 0) throw new Crash(-1073741676, "div0"); r = x % y; break;
        case "<<": r = x << y; break; case ">>": r = x >> y; break;
        case "&": r = x & y; break; case "|": r = x | y; break; case "^": r = x ^ y; break;
      }
      return { v: coerce(r, it), t: it };
    },
    eval: function* (e) {
      switch (e.k) {
        case "num": return { v: e.v, t: e.chr ? "char" : (e.f ? (e.fl ? "float" : "double") : "int") };
        case "str": return { v: e.v, t: "str" };
        case "id": return this.readVar(e);
        case "comma": yield* this.eval(e.a); return yield* this.eval(e.b);
        case "tern": { var c = yield* this.eval(e.c); return this.truthy(c) ? yield* this.eval(e.a) : yield* this.eval(e.b); }
        case "cast": { var cv = yield* this.eval(e.e); if (e.type.ptr) return cv; return { v: coerce(cv.v, e.type.base), t: e.type.base }; }
        case "assign": {
          var lv = yield* this.lvalue(e.l);
          var rv = yield* this.eval(e.r);
          if (e.op !== "=") rv = this.arith(e.op[0], this.getLv(lv), rv, e.line);
          return this.store(lv, rv);
        }
        case "pre": case "post": {
          var l2 = yield* this.lvalue(e.e);
          var old = this.getLv(l2);
          var nv = this.arith(e.op[0], old, { v: 1, t: "int" });
          this.store(l2, nv);
          return e.k === "pre" ? this.getLv(l2) : old;
        }
        case "un": {
          if (e.op === "&") {
            if (e.e.k === "id") { var vv = this.lookup(e.e.name); return { v: 6422300, t: "ptr", ref: { v: vv }, arrRef: vv && vv.arr != null }; }
            if (e.e.k === "index") { var l3 = yield* this.lvalue(e.e); return { v: 6422300, t: "ptr", ref: { elem: l3 } }; }
            return { v: 0, t: "ptr" };
          }
          var x = yield* this.eval(e.e);
          if (e.op === "*") { if (x.ref && x.ref.v) return this.getLv({ kind: "var", v: x.ref.v }); throw new Crash(-1073741819, "deref"); }
          if (e.op === "-") return { v: coerce(-x.v, x.t === "char" || x.t === "short" ? "int" : x.t), t: (x.t === "char" || x.t === "short") ? "int" : x.t };
          if (e.op === "+") return x;
          if (e.op === "!") return { v: this.truthy(x) ? 0 : 1, t: "int" };
          if (e.op === "~") return { v: ~x.v, t: "int" };
          break;
        }
        case "bin": {
          if (e.op === "&&") { var a1 = yield* this.eval(e.l); if (!this.truthy(a1)) return { v: 0, t: "int" }; var b1 = yield* this.eval(e.r); return { v: this.truthy(b1) ? 1 : 0, t: "int" }; }
          if (e.op === "||") { var a2 = yield* this.eval(e.l); if (this.truthy(a2)) return { v: 1, t: "int" }; var b2 = yield* this.eval(e.r); return { v: this.truthy(b2) ? 1 : 0, t: "int" }; }
          var a = yield* this.eval(e.l), b = yield* this.eval(e.r);
          var av = a.t === "str" ? 4214784 : a.v, bv = b.t === "str" ? 4214784 : b.v;
          switch (e.op) {
            case "==": return { v: av === bv ? 1 : 0, t: "int" };
            case "!=": return { v: av !== bv ? 1 : 0, t: "int" };
            case "<": return { v: av < bv ? 1 : 0, t: "int" };
            case ">": return { v: av > bv ? 1 : 0, t: "int" };
            case "<=": return { v: av <= bv ? 1 : 0, t: "int" };
            case ">=": return { v: av >= bv ? 1 : 0, t: "int" };
          }
          return this.arith(e.op, a, b, e.line);
        }
        case "index": {
          var arr = this.lookup(e.a.name);
          var ix = yield* this.eval(e.i);
          var i = Math.trunc(ix.v);
          if (!arr) throw new Crash(-1073741819);
          if (arr.strval !== undefined) return { v: arr.strval.charCodeAt(i) || 0, t: "char" };
          if (typeof arr.value === "string") return { v: arr.value.charCodeAt(i) || 0, t: "char" };
          if (Array.isArray(arr.value)) return { v: arr.value[i] === undefined ? 0 : arr.value[i], t: arr.type.base };
          throw new Crash(-1073741819);
        }
        case "call": return yield* this.call(e);
      }
      return { v: 0, t: "int" };
    },
    strOf: function (a) {
      if (a.t === "str") return String(a.v).split("\0")[0];
      if (a.arrVar) return String(a.arrVar.value).split("\0")[0];
      return "";
    },
    call: function* (e) {
      var name = e.f.name, self = this;
      var uf = this.funcs[name];
      var args = [];
      for (var i = 0; i < e.args.length; i++) args.push(yield* this.eval(e.args[i]));
      if (uf) return (yield* this.callUser(uf, args, e.line)) || { v: 0, t: "void" };
      switch (name) {
        case "printf": {
          var fmt = this.strOf(args[0]);
          var out = cformat(fmt, args.slice(1), function (a) { return self.strOf(a); });
          this.write(out);
          return { v: out.length, t: "int" };
        }
        case "puts": { var s = this.strOf(args[0]) + "\n"; this.write(s); return { v: s.length, t: "int" }; }
        case "putchar": this.write(String.fromCharCode(args[0].v & 255)); return args[0];
        case "getchar": { var ch = yield* this.readChar(); return { v: ch === null ? -1 : ch.charCodeAt(0), t: "int" }; }
        case "scanf": {
          var f = this.strOf(args[0]), re = /%(\d+)?(hh|h|ll|l|L)?([diufeEgcs])/g, m, ai = 1, count = 0;
          while ((m = re.exec(f))) {
            var tgt = args[ai++];
            var tok;
            if (m[3] === "c") { var c1 = yield* this.readChar(); while (c1 === "\n" && /\s%c/.test(f)) c1 = yield* this.readChar(); tok = c1; }
            else tok = yield* this.readToken();
            if (tok === null) break;
            if (!tgt || tgt.t !== "ptr" && !(tgt.t === "str" && tgt.arrVar)) throw new Crash(-1073741819, "scanfamp");
            var num;
            if (m[3] === "s") {
              var av = tgt.arrVar || (tgt.ref && tgt.ref.v);
              if (av) { av.value = tok; }
              count++; continue;
            }
            if (m[3] === "c") num = tok.charCodeAt(0);
            else if ("dui".indexOf(m[3]) >= 0) { var mm = /^[+-]?\d+/.exec(tok); if (!mm) { this.inbuf = tok + " " + this.inbuf; break; } num = parseInt(mm[0], 10); if (mm[0].length < tok.length) this.inbuf = tok.slice(mm[0].length) + this.inbuf; }
            else { var mf = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(tok); if (!mf) { this.inbuf = tok + " " + this.inbuf; break; } num = parseFloat(mf[0]); if (mf[0].length < tok.length) this.inbuf = tok.slice(mf[0].length) + this.inbuf; }
            if (tgt.ref && tgt.ref.v) { var tv = tgt.ref.v; tv.value = coerce(num, tv.type.base); tv.uninit = false; }
            else if (tgt.ref && tgt.ref.elem) this.store(tgt.ref.elem, { v: num, t: "double" });
            count++;
          }
          return { v: count, t: "int" };
        }
        case "sqrt": return { v: Math.sqrt(args[0].v), t: "double" };
        case "pow": return { v: Math.pow(args[0].v, args[1].v), t: "double" };
        case "fabs": return { v: Math.abs(args[0].v), t: "double" };
        case "ceil": return { v: Math.ceil(args[0].v), t: "double" };
        case "floor": return { v: Math.floor(args[0].v), t: "double" };
        case "round": return { v: Math.round(args[0].v), t: "double" };
        case "abs": return { v: Math.abs(args[0].v) | 0, t: "int" };
        case "atoi": { var s1 = this.strOf(args[0]); var mi = /^\s*[+-]?\d+/.exec(s1); return { v: mi ? parseInt(mi[0], 10) | 0 : 0, t: "int" }; }
        case "atof": { var s2 = this.strOf(args[0]); var mf2 = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s2); return { v: mf2 ? parseFloat(mf2[0]) : 0, t: "double" }; }
        case "strlen": return { v: this.strOf(args[0]).length, t: "int" };
        case "setlocale": {
          var loc = args[1] ? this.strOf(args[1]) : null;
          if (loc !== null && (loc === "" || /portug|pt_br|pt-br/i.test(loc))) this.locale = true;
          return { v: loc === "" ? "Portuguese_Brazil.1252" : (loc || "C"), t: "str" };
        }
        case "system": {
          var cmd = this.strOf(args[0]).toLowerCase().trim();
          if (cmd === "pause") { this.write("Pressione qualquer tecla para continuar. . . "); yield { k: "pause" }; this.write("\n"); }
          else if (cmd === "cls") this.io.clear();
          return { v: 0, t: "int" };
        }
      }
      throw new Crash(-1073741819, "nofunc");
    },
    snapshot: function () {
      var f = this.frames[this.frames.length - 1];
      if (!f) return [];
      var out = [];
      f.scopes.forEach(function (s) {
        Object.keys(s).forEach(function (n) {
          var v = s[n], val;
          if (v.arr !== null && v.arr !== undefined) val = typeof v.value === "string" ? '"' + v.value + '"' : "{" + v.value.join(", ") + "}";
          else if (v.type.ptr) val = v.strval !== undefined ? '"' + v.strval + '"' : "0x61fe1c";
          else if (v.uninit) val = String(v.type.base === "float" || v.type.base === "double" ? "0" : "16") + " (lixo)";
          else if (v.type.base === "char") val = v.value + " '" + String.fromCharCode(v.value & 255) + "'";
          else if (isFloatT(v.type.base)) val = String(+v.value.toPrecision(7));
          else val = String(v.value);
          out.push({ name: n, type: typeName(v.type) + (v.arr != null ? " [" + v.arr + "]" : ""), value: val });
        });
      });
      return out;
    },
    stack: function () { return this.frames.map(function (f) { return f.name; }); }
  };

  var API = { compile: compile, explain: explain, Runtime: Runtime, Crash: Crash, setCodepage: setCodepage, cformat: cformat, typeName: typeName };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.CLab = API;
})(this);
