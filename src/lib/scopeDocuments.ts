import { isScopeWorkspace } from "./scopeWorkspace";

export const MAX_SCOPE_DOCUMENT_BYTES = 2 * 1024 * 1024;
const PARENT = "https://model.scope.cloud";
const CHANNEL = "scope.model.documents.v1";
const ID = /^[a-zA-Z0-9-]{1,80}$/;
const NAME = /^[^/\\\x00-\x1f\x7f]{1,115}\.shz$/i;
type Adapter = {
  status: () => { documentId: string; name: string; dirty?: boolean; fingerprint?: string; busy?: boolean } | Promise<{ documentId: string; name: string; dirty?: boolean; fingerprint?: string; busy?: boolean }>;
  capture: (expected?: string, forSave?: boolean) => Promise<{documentId: string; bytes: Uint8Array; saveToken?: string; fingerprint?: string}>;
  saved?: (documentId:string, token:string, name:string) => {documentId:string;clean:boolean};
  open: (name: string, bytes: Uint8Array) => Promise<{documentId: string; name: string}>;
};
const errors = new Set(["EDITOR_BUSY", "DOCUMENT_CHANGED", "MODEL_TOO_LARGE", "OPEN_CANCELLED_OR_FAILED", "INVALID_REQUEST"]);
export function installScopeDocuments(adapter: Adapter): (() => void) | undefined {
  if (!isScopeWorkspace()) return;
  let busy = false;
  let closed = false;
  const send = (requestId: string, result: object, transfer: Transferable[] = []) => {
    // Opening a file can involve a native unsaved prompt, so reply even if React replaced the listener.
    window.parent.postMessage({ type: CHANNEL, requestId, ...result }, PARENT, transfer);
  };
  const receive = async (event: MessageEvent) => {
    if (closed || event.source !== window.parent || event.origin !== PARENT) return;
    const d = event.data;
    if (!d || d.type !== CHANNEL || typeof d.requestId !== "string" || !ID.test(d.requestId)) return;
    if (d.action === "status") { try { send(d.requestId, {ok: true, ...await adapter.status()}); } catch { send(d.requestId,{ok:false,error:"EDITOR_REQUEST_FAILED"}); } return; }
    if (busy) { send(d.requestId, {ok: false, error: "EDITOR_BUSY"}); return; }
    busy = true;
    try {
      if (d.action === "capture") {
        if (d.documentId !== undefined && (typeof d.documentId !== "string" || !ID.test(d.documentId))) throw new Error("INVALID_REQUEST");
        const result = await adapter.capture(d.documentId, d.forSave === true);
        const bytes = new Uint8Array(result.bytes).buffer;
        const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(v=>v.toString(16).padStart(2,"0")).join("");
        if (d.previousDigest === hash) send(d.requestId, {ok: true, documentId: result.documentId, digest: hash, fingerprint: result.fingerprint, unchanged: true});
        else send(d.requestId, {ok: true, documentId: result.documentId, digest: hash, fingerprint:result.fingerprint, bytes, ...(result.saveToken ? {saveToken:result.saveToken} : {})}, [bytes]);
      } else if (d.action === "saved") {
        if (!adapter.saved || typeof d.documentId !== "string" || !ID.test(d.documentId) || typeof d.saveToken !== "string" || !ID.test(d.saveToken) || typeof d.name !== "string" || !NAME.test(d.name)) throw new Error("INVALID_REQUEST");
        send(d.requestId,{ok:true,...adapter.saved(d.documentId,d.saveToken,d.name)});
      } else if (d.action === "open") {
        if (typeof d.name !== "string" || !NAME.test(d.name) || !(d.bytes instanceof ArrayBuffer) || !d.bytes.byteLength || d.bytes.byteLength > MAX_SCOPE_DOCUMENT_BYTES) throw new Error("INVALID_REQUEST");
        send(d.requestId, {ok: true, ...await adapter.open(d.name, new Uint8Array(d.bytes))});
      } else throw new Error("INVALID_REQUEST");
    } catch(e) {
      const error = e instanceof Error && errors.has(e.message) ? e.message : "EDITOR_REQUEST_FAILED";
      send(d.requestId, {ok: false, error});
    } finally { busy = false; }
  };
  window.addEventListener("message", receive);
  return () => { closed = true; window.removeEventListener("message", receive); };
}
