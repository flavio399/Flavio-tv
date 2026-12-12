/* Camada de persistência local do FLÁVIO TV.
   Mantém os nomes do banco, store e chave já usados pela versão publicada.
   Não migra, apaga nem renomeia dados existentes. */
(() => {
  "use strict";
  const DB_NAME = "flavio-tv-storage";
  const DB_STORE = "catalog";
  let saveQueue = Promise.resolve();

  function loadJSON(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function openChannelDB() {
    return new Promise((resolve, reject) => {
      if (!( "indexedDB" in window)) {
        reject(new Error("IndexedDB indisponível"));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(DB_STORE)) {
          request.result.createObjectStore(DB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Falha ao abrir banco local"));
    });
  }

  async function readStoredChannels() {
    const db = await openChannelDB();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get("channels");
      request.onsuccess = () => {
        db.close();
        resolve(Array.isArray(request.result) ? request.result : null);
      };
      request.onerror = () => {
        db.close();
        reject(request.error);
      };
    });
  }

  function writeStoredChannels(value) {
    saveQueue = saveQueue.catch(() => {}).then(async () => {
      const db = await openChannelDB();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).put(value, "channels");
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error || new Error("Falha ao salvar canais"));
          tx.onabort = () => reject(tx.error || new Error("Gravação cancelada"));
        });
      } finally {
        db.close();
      }
    });
    return saveQueue;
  }

  Object.defineProperty(window, "FlavioStorage", {
    value: Object.freeze({ loadJSON, openChannelDB, readStoredChannels, writeStoredChannels }),
    configurable: false,
    enumerable: false,
    writable: false
  });
})();
