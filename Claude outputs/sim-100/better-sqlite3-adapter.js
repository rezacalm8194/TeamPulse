const { DatabaseSync } = require('node:sqlite');
class Database {
  constructor(file) { this._db = new DatabaseSync(file === ':memory:' ? ':memory:' : file); this.open = true; }
  prepare(sql) {
    const st = this._db.prepare(sql);
    const wrap = {
      run: (...a) => { const r = st.run(...norm(a)); return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; },
      get: (...a) => st.get(...norm(a)),
      all: (...a) => st.all(...norm(a)),
      iterate: (...a) => st.iterate ? st.iterate(...norm(a)) : st.all(...norm(a))[Symbol.iterator](),
      pluck: () => { const o = { ...wrap, get: (...a) => { const r = st.get(...norm(a)); return r ? Object.values(r)[0] : undefined; }, all: (...a) => st.all(...norm(a)).map(r => Object.values(r)[0]) }; return o; },
      raw: () => wrap,
    };
    return wrap;
  }
  exec(sql) { this._db.exec(sql); return this; }
  pragma(s, opts) { try { const rows = this._db.prepare('PRAGMA ' + s).all(); if (opts && opts.simple) return rows[0] ? Object.values(rows[0])[0] : undefined; return rows; } catch (e) { return []; } }
  transaction(fn) {
    let depth = 0; const db = this._db;
    const t = (...args) => {
      if (this._inTx) return fn(...args);
      this._inTx = true; db.exec('BEGIN');
      try { const r = fn(...args); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; } finally { this._inTx = false; }
    };
    t.immediate = t; t.deferred = t; t.exclusive = t;
    return t;
  }
  function() { return this; }
  close() { this._db.close(); this.open = false; }
  backup() { return Promise.resolve(); }
}
function norm(a) {
  return a.map(v => {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v && typeof v === 'object' && !Buffer.isBuffer(v) && !(v instanceof Uint8Array) && !Array.isArray(v)) {
      const o = {}; for (const [k, x] of Object.entries(v)) o[k] = x === undefined ? null : (typeof x === 'boolean' ? (x ? 1 : 0) : x); return o;
    }
    return v;
  });
}
module.exports = Database;
