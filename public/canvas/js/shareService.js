import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore,
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebaseConfig.js?v=1";

const SHARES_COLLECTION = "shares";
const PAGES_SUBCOLLECTION = "pages";
const MAX_PAGES = 25;
const MAX_PAGE_BYTES = 900_000;
const MAX_TOTAL_BYTES = 10_000_000;
const SHARE_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try {
  db = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true
  });
} catch {
  db = getFirestore(app);
}
const textEncoder = new TextEncoder();

export function generateShareId(length = 12) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let id = "";
  for (let i = 0; i < length; i += 1) {
    id += SHARE_ID_ALPHABET[bytes[i] % SHARE_ID_ALPHABET.length];
  }
  return id;
}

export function buildShareUrl(shareId) {
  return `${window.location.origin}/s/${encodeURIComponent(shareId)}`;
}

export function decodeHtmlEntities(value) {
  if (!value || !String(value).includes("&")) return String(value || "");
  const textarea = document.createElement("textarea");
  textarea.innerHTML = String(value);
  return textarea.value;
}

export function extractHtmlTitle(html, fallback = "Untitled Snapshot") {
  const match = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return fallback;
  const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 120) : fallback;
}

function byteLength(value) {
  return textEncoder.encode(String(value || "")).length;
}

function encodePageDocId(pageName) {
  return String(pageName || "index.html")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "index_html";
}

function normalizePageName(rawName) {
  const base = String(rawName || "index.html")
    .trim()
    .replace(/\\/g, "/")
    .split("?")[0]
    .split("#")[0]
    .split("/")
    .pop()
    .toLowerCase();
  const withExt = base.endsWith(".htm")
    ? `${base.slice(0, -4)}.html`
    : base.endsWith(".html")
      ? base
      : `${base || "index"}.html`;
  const stem = withExt.slice(0, -5).replace(/[^a-z0-9_-]+/g, "-").replace(/^[-_]+|[-_]+$/g, "");
  return `${(stem || "index").slice(0, 48)}.html`;
}

function formatFirestoreError(err) {
  const code = err?.code || "";
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (code === "permission-denied") {
    return "Permission denied by Firestore rules. Publish firestore.rules in Firebase Console and make sure you're signed in.";
  }
  if (code === "failed-precondition" || code === "not-found") {
    return "Cloud Firestore is not initialized yet for this Firebase project. Enable Firestore in Firebase Console first.";
  }
  if (code === "unavailable") {
    const isOfflineMsg = /offline/i.test(rawMessage);
    if (isOfflineMsg) {
      return "Could not reach Cloud Firestore (client appears offline). Make sure Firestore Database is created in Firebase Console for project \"voice-vibe-coding\" and that ad blockers/firewalls aren't blocking firestore.googleapis.com.";
    }
    return `Firestore is temporarily unreachable (${rawMessage}). Check your connection, ad blocker, or Firebase Console.`;
  }
  return rawMessage;
}

/**
 * Publish an immutable read-only snapshot of the current site pages to Firestore.
 * Stores metadata at `shares/{shareId}` and each HTML page at `shares/{shareId}/pages/{docId}`
 * so multi-page sites can scale beyond Firestore's 1 MiB single-document limit.
 */
export async function publishSnapshot({ pages, activePage = "index.html", title = "" }) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("You must be signed in to publish a share link.");
  }

  const normalizedPages = {};
  for (const [rawKey, html] of Object.entries(pages || {})) {
    if (typeof html !== "string" || !html.trim()) continue;
    normalizedPages[normalizePageName(rawKey)] = html;
  }

  const pageNames = Object.keys(normalizedPages);
  if (pageNames.length === 0) {
    throw new Error("Generate a website first before publishing a snapshot.");
  }
  if (pageNames.length > MAX_PAGES) {
    throw new Error(`Too many pages (${pageNames.length}). Maximum supported is ${MAX_PAGES}.`);
  }

  // Sort with index.html first
  pageNames.sort((a, b) => {
    if (a === "index.html") return -1;
    if (b === "index.html") return 1;
    return a.localeCompare(b);
  });

  let totalBytes = 0;
  for (const name of pageNames) {
    const size = byteLength(normalizedPages[name]);
    if (size > MAX_PAGE_BYTES) {
      throw new Error(`"${name}" is ${(size / 1024).toFixed(0)} KB, exceeding the 900 KB per-page snapshot limit.`);
    }
    totalBytes += size;
  }
  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error("Snapshot exceeds the 10 MB total limit.");
  }

  const resolvedActivePage = normalizedPages[activePage]
    ? activePage
    : pageNames.includes("index.html")
      ? "index.html"
      : pageNames[0];

  const resolvedTitle =
    String(title || "").trim().slice(0, 120) ||
    extractHtmlTitle(normalizedPages[resolvedActivePage], "Untitled Snapshot");

  const shareId = generateShareId(12);
  const shareRef = doc(db, SHARES_COLLECTION, shareId);
  const batch = writeBatch(db);

  batch.set(shareRef, {
    id: shareId,
    title: resolvedTitle,
    ownerUid: user.uid,
    pageNames,
    activePage: resolvedActivePage,
    totalBytes,
    createdAt: serverTimestamp()
  });

  pageNames.forEach((name, idx) => {
    const html = normalizedPages[name];
    const pageDocRef = doc(db, SHARES_COLLECTION, shareId, PAGES_SUBCOLLECTION, encodePageDocId(name));
    batch.set(pageDocRef, {
      name,
      html,
      bytes: byteLength(html),
      order: idx
    });
  });

  try {
    await batch.commit();
  } catch (err) {
    throw new Error(formatFirestoreError(err));
  }

  return {
    id: shareId,
    url: buildShareUrl(shareId),
    title: resolvedTitle,
    pageNames,
    activePage: resolvedActivePage,
    totalBytes,
    createdAt: new Date()
  };
}

/**
 * Fetch a published read-only snapshot and all its HTML pages.
 * Works without authentication for public share links.
 */
export async function fetchSnapshot(shareId) {
  const cleanId = String(shareId || "").trim();
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(cleanId)) {
    return null;
  }

  const shareRef = doc(db, SHARES_COLLECTION, cleanId);
  let shareSnap;
  try {
    shareSnap = await getDoc(shareRef);
  } catch (err) {
    throw new Error(formatFirestoreError(err));
  }

  if (!shareSnap.exists()) {
    return null;
  }

  const meta = shareSnap.data();
  const pagesSnap = await getDocs(collection(db, SHARES_COLLECTION, cleanId, PAGES_SUBCOLLECTION));

  const pageDocs = [];
  pagesSnap.forEach((d) => {
    const data = d.data();
    if (data && typeof data.name === "string" && typeof data.html === "string") {
      pageDocs.push(data);
    }
  });
  pageDocs.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const pages = {};
  const pageNames = [];
  for (const item of pageDocs) {
    pages[item.name] = item.html;
    pageNames.push(item.name);
  }

  const createdAt =
    meta.createdAt && typeof meta.createdAt.toDate === "function"
      ? meta.createdAt.toDate()
      : null;

  return {
    id: cleanId,
    title: meta.title || "Untitled Snapshot",
    pageNames: pageNames.length ? pageNames : meta.pageNames || [],
    activePage: pages[meta.activePage] ? meta.activePage : pageNames[0] || "index.html",
    totalBytes: meta.totalBytes || 0,
    createdAt,
    pages
  };
}

/**
 * List snapshots published by the currently signed-in user, newest first.
 */
export async function listMySnapshots() {
  const user = auth.currentUser;
  if (!user) return [];

  try {
    const q = query(
      collection(db, SHARES_COLLECTION),
      where("ownerUid", "==", user.uid)
    );
    const snap = await getDocs(q);
    const items = [];
    snap.forEach((d) => {
      const data = d.data();
      const createdAt =
        data.createdAt && typeof data.createdAt.toDate === "function"
          ? data.createdAt.toDate()
          : null;
      items.push({
        id: data.id || d.id,
        url: buildShareUrl(data.id || d.id),
        title: data.title || "Untitled Snapshot",
        pageNames: Array.isArray(data.pageNames) ? data.pageNames : ["index.html"],
        activePage: data.activePage || "index.html",
        totalBytes: data.totalBytes || 0,
        createdAt
      });
    });
    items.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
    return items;
  } catch (err) {
    throw new Error(formatFirestoreError(err));
  }
}

/**
 * Permanently delete (revoke) a published snapshot and its page documents.
 */
export async function deleteSnapshot(shareId) {
  const cleanId = String(shareId || "").trim();
  if (!cleanId) return;

  const user = auth.currentUser;
  if (!user) {
    throw new Error("You must be signed in to delete a snapshot.");
  }

  try {
    const pagesSnap = await getDocs(collection(db, SHARES_COLLECTION, cleanId, PAGES_SUBCOLLECTION));
    const batch = writeBatch(db);
    pagesSnap.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, SHARES_COLLECTION, cleanId));
    await batch.commit();
  } catch (err) {
    throw new Error(formatFirestoreError(err));
  }
}
