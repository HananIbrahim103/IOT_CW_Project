// ================= INDEXEDDB DATABASE =================
// All saved data lives in one IndexedDB database called "CareHomeDB".
// It has three object stores (like tables):
//   residents - one record per resident, key = id
//   answered  - one record per answered help request, key = request key
//   settings  - small saved values (admin login, clearedBefore_X, lastSeen_X), key = name

const DB_NAME = "CareHomeDB";
const DB_VERSION = 1;

let dbPromise = null;

// Open the database (and create the stores the first time)
function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise(function (resolve, reject) {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = function () {
            const db = request.result;
            if (!db.objectStoreNames.contains("residents")) {
                db.createObjectStore("residents", { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains("answered")) {
                db.createObjectStore("answered", { keyPath: "key" });
            }
            if (!db.objectStoreNames.contains("settings")) {
                db.createObjectStore("settings", { keyPath: "name" });
            }
        };

        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
    });

    return dbPromise;
}

// Run one request on a store and wait for the result
async function runRequest(storeName, mode, makeRequest) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
        const store = db.transaction(storeName, mode).objectStore(storeName);
        const request = makeRequest(store);
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
    });
}

// Get one record by its key (undefined if it does not exist)
function dbGet(storeName, key) {
    return runRequest(storeName, "readonly", store => store.get(key));
}

// Get every record in a store
function dbGetAll(storeName) {
    return runRequest(storeName, "readonly", store => store.getAll());
}

// Add or replace a record
function dbPut(storeName, record) {
    return runRequest(storeName, "readwrite", store => store.put(record));
}

// Delete a record by its key
function dbDelete(storeName, key) {
    return runRequest(storeName, "readwrite", store => store.delete(key));
}

// Count the records in a store
function dbCount(storeName) {
    return runRequest(storeName, "readonly", store => store.count());
}

// Shortcuts for the "settings" store
async function getSetting(name) {
    const record = await dbGet("settings", name);
    return record ? record.value : null;
}

function setSetting(name, value) {
    return dbPut("settings", { name: name, value: value });
}
