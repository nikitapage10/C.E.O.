import { BlobPreconditionError, type BlobBackend } from "../_blob.js";

/** The private store in memory, with ETags, for the usage tests. */
export function memoryBlob(): BlobBackend & { files: Map<string, string> } {
  const files = new Map<string, string>();
  let n = 1;
  const tags = new Map<string, number>();
  return {
    kind: "azureblob",
    files,
    get: async (p) => (files.has(p) ? { stream: new Response(files.get(p)!).body!, etag: String(tags.get(p)), contentType: "application/json" } : null),
    etag: async (p) => (files.has(p) ? String(tags.get(p)) : null),
    put: async (p, body, opts) => {
      if (opts.ifMatch && opts.ifMatch !== String(tags.get(p))) throw new BlobPreconditionError("changed");
      files.set(p, String(body));
      tags.set(p, n++);
      return { pathname: p };
    },
    del: async (p) => void files.delete(p),
  };
}
