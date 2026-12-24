// 同一パスの複数タブは、読み取り・世代比較・書き込みを一つの排他トランザクションで行う。
const PaletteStore = (() => {
  'use strict';
  const disconnected = new WeakSet();
  function open() {
    return new Promise((resolve, reject) => {
      const q = indexedDB.open('TaskPalette-vault', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('documents');
      q.onsuccess = () => {
        const db = q.result;
        db.onversionchange = () => {
          disconnected.add(db);
          db.close();
        };
        db.onclose = () => disconnected.add(db);
        resolve(db);
      };
      q.onerror = () => reject(q.error);
      q.onblocked = () => reject(Error('他のタブを閉じて再試行してください。'));
    });
  }
  // ディレクトリURLと index.html、および大文字・小文字の揺れは同じ保存先。別の配布フォルダは独立。
  const scope = (pathname = location.pathname) =>
    pathname.replace(/\/index\.html$/i, '/').toLowerCase();
  const key = scope();
  function transaction(db, expected, next) {
    const write = next !== undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('documents', write ? 'readwrite' : 'readonly'),
        table = tx.objectStore('documents');
      let value, error;
      const req = table.get(key);
      req.onsuccess = () => {
        try {
          const row = req.result;
          if (
            row !== undefined &&
            (typeof row?.revision !== 'string' || typeof row?.json !== 'string')
          )
            throw Error('保存内容を読み取れません。');
          if (!write) {
            value = row ?? null;
            return;
          }
          if ((row?.revision ?? null) !== expected)
            throw Error(
              '別タブで更新されました。未保存分をJSON退避してから再読込してください。',
            );
          value = PaletteData.uid();
          table.put({ revision: value, json: next }, key);
        } catch (e) {
          error = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () =>
        reject(error || tx.error || Error('保存処理が中断されました。'));
    });
  }
  return {
    open,
    scope,
    closed: (db) => !db || disconnected.has(db),
    read: (db) => transaction(db),
    write: (db, revision, json) => transaction(db, revision, json),
  };
})();
