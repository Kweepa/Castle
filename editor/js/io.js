// Project folder access. The page is opened from disk, so it asks for the folder and remembers it.

const HANDLE_DB = "castle-editor";
const HANDLE_STORE = "handles";
const PROJECT_KEY = "project";
const FOLDER = "assets";
const FILES = { graphics: "graphics.json", rooms: "rooms.json" };
const BUILD = "build", MEMORY = "memory.json"; // from tools/build.py
const MOCKUP = "castlewolf_beeb.png";

/** @type {FileSystemDirectoryHandle | null} */
let projectDir = null;
let lastText = {}; // each file as last read or written here (null: not there), to notice changes made elsewhere

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDLE_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(HANDLE_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, mode);
      const req = fn(tx.objectStore(HANDLE_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function storedProject() {
  try {
    return (await withStore("readonly", (s) => s.get(PROJECT_KEY))) || null;
  } catch {
    return null;
  }
}

export const isAllowed = async (dir) => (await dir.queryPermission({ mode: "readwrite" })) === "granted";
/** Needs a click: the browser shows its own permission prompt. */
export const askPermission = async (dir) =>
  (await isAllowed(dir)) || (await dir.requestPermission({ mode: "readwrite" })) === "granted";

/** The folder the user picks, or null if they cancel. */
export async function pickProject() {
  if (!window.showDirectoryPicker) throw new Error("This browser can't open a folder. Use Chrome or Edge");
  const startIn = projectDir || (await storedProject());
  try {
    return await window.showDirectoryPicker({ id: HANDLE_DB, mode: "readwrite", ...(startIn && { startIn }) });
  } catch (e) {
    if (e.name === "AbortError") return null;
    throw e;
  }
}

async function readText(dir, name, folder = FOLDER) {
  try {
    return await (await (await (await dir.getDirectoryHandle(folder)).getFileHandle(name)).getFile()).text();
  } catch (e) {
    if (e.name === "NotFoundError") return null;
    throw e;
  }
}

async function write(folder, name, text) {
  const handle = await folder.getFileHandle(name, { create: true });
  const w = await handle.createWritable();
  await w.write(text);
  await w.close();
}

/** Use this folder from now on, and return its documents. rooms is null before any have been saved. */
export async function openProject(dir) {
  const text = {}, docs = {};
  for (const [key, name] of Object.entries(FILES)) {
    text[key] = await readText(dir, name);
    docs[key] = text[key] === null ? null : JSON.parse(text[key]);
  }
  if (!docs.graphics) throw new Error(`${dir.name} has no ${FOLDER}/${FILES.graphics}. Choose the folder that contains ${MOCKUP}`);
  projectDir = dir;
  lastText = text;
  await withStore("readwrite", (s) => s.put(dir, PROJECT_KEY)).catch(() => {}); // only costs a prompt next time
  return docs;
}

/** Save some of {graphics, rooms}, keeping each previous version as .bak. False if one changed elsewhere, unless forced. */
export async function saveDocs(docs, force = false) {
  if (!(await askPermission(projectDir))) throw new Error("the browser wasn't given permission to write");
  const folder = await projectDir.getDirectoryHandle(FOLDER), old = {};
  for (const key of Object.keys(docs)) {
    old[key] = await readText(projectDir, FILES[key]);
    if (old[key] !== lastText[key] && !force) return false;
  }
  for (const [key, doc] of Object.entries(docs)) {
    if (old[key] !== null) await write(folder, FILES[key] + ".bak", old[key]);
    const text = JSON.stringify(doc, null, 1) + "\n";
    await write(folder, FILES[key], text);
    lastText[key] = text;
  }
  return true;
}

/** How many bytes the last build had room for, for sprites, tiles and rooms together. Null if it hasn't been built here. */
export async function roomForArt() {
  try {
    return JSON.parse(await readText(projectDir, MEMORY, BUILD))?.art ?? null;
  } catch {
    return null; // caught in the middle of being written, say
  }
}

export const reloadDocs = () => openProject(projectDir);

export async function mockupFile() {
  return (await projectDir.getFileHandle(MOCKUP)).getFile();
}
