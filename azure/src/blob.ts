/**
 * The blob store on Azure (WORLD_STORE=azureblob, api/_blob.ts): the `ceo-state` container in the Function App's
 * storage account, reached with its managed identity through DefaultAzureCredential. No account key or connection
 * string: the account allows none (infra/resources.bicep). The container is private, so idea pictures stay private
 * and only come back through /api/foundry-image on a signed link, as on Vercel.
 *
 * Settings (set by the Bicep): AZURE_STORAGE_ACCOUNT or AZURE_STORAGE_BLOB_ENDPOINT, and AZURE_STORAGE_CONTAINER
 * (default `ceo-state`).
 */

import { Readable } from "node:stream";
import { DefaultAzureCredential } from "@azure/identity";
import { BlobSASPermissions, BlobServiceClient, generateBlobSASQueryParameters, SASProtocol, type ContainerClient, type UserDelegationKey } from "@azure/storage-blob";
import { BlobPreconditionError, type BlobBackend, type PutOptions } from "../../api/_blob.js";

type Env = Record<string, string | undefined>;

export const DEFAULT_CONTAINER = "ceo-state";

/** The account's blob endpoint: the one given, else the account's public one. */
export function blobEndpoint(env: Env): string {
  const given = env.AZURE_STORAGE_BLOB_ENDPOINT?.trim();
  if (given) return given.endsWith("/") ? given : `${given}/`;
  const account = env.AZURE_STORAGE_ACCOUNT?.trim() ?? "";
  if (!/^[a-z0-9]{3,24}$/.test(account)) throw new Error("AZURE_STORAGE_ACCOUNT is not a storage account name");
  return `https://${account}.blob.core.windows.net/`;
}

const statusOf = (e: unknown): number | undefined => (e && typeof e === "object" && "statusCode" in e ? Number((e as { statusCode: unknown }).statusCode) : undefined);

/** Whether Azure answered that the container itself isn't there (a 404 on a write, `ContainerNotFound`). */
export const containerMissing = (e: unknown): boolean => {
  if (statusOf(e) !== 404 || !e || typeof e !== "object") return false;
  const x = e as { code?: unknown; details?: { errorCode?: unknown } };
  return x.code === "ContainerNotFound" || x.details?.errorCode === "ContainerNotFound";
};

/** A name with a random part before its extension ("a.jpg" → "a-k3j9…x.jpg"), as Vercel Blob's random suffix. */
export function withRandomSuffix(path: string): string {
  const random = crypto.randomUUID().replace(/-/g, "").slice(0, 21);
  const m = /^(.*?)(\.[\w]+)?$/.exec(path)!;
  return `${m[1]}-${random}${m[2] ?? ""}`;
}

const toBytes = (body: string | ArrayBuffer | Uint8Array): Uint8Array =>
  typeof body === "string" ? new TextEncoder().encode(body) : body instanceof ArrayBuffer ? new Uint8Array(body) : body;

/**
 * The blob store over one container. The containers are the template's (infra/resources.bicep), but a deploy whose
 * identity can't apply it yet (the role paste, docs/AZURE.md) ships code before its container exists: `haven-meals`
 * (#687) went live that way and every photo write failed. So the first write that finds the container missing makes
 * it (private: no public access, which the account forbids anyway) and tries once more. Reads of a missing container
 * stay null, as for a missing file.
 */
export function azureBlob(container: ContainerClient, service?: BlobServiceClient): BlobBackend {
  let creating: Promise<unknown> | null = null;
  // One user delegation key, good for a day and swapped an hour before it ends (#1263).
  let delegation: { key: UserDelegationKey; until: number } | null = null;
  const delegationKey = async (now: number) => {
    if (delegation && delegation.until - 3_600_000 > now) return delegation.key;
    const until = now + 24 * 3_600_000;
    const key = await service!.getUserDelegationKey(new Date(now - 5 * 60_000), new Date(until));
    delegation = { key, until };
    return key;
  };
  const ensureContainer = () => {
    creating ??= container.createIfNotExists().catch((e: unknown) => {
      creating = null;
      throw e;
    });
    return creating;
  };
  return {
    kind: "azureblob",
    async get(path) {
      try {
        const res = await container.getBlockBlobClient(path).download();
        const body = res.readableStreamBody;
        if (!body) return null;
        return {
          stream: Readable.toWeb(body as Readable) as unknown as ReadableStream<Uint8Array>,
          etag: res.etag ?? "",
          contentType: res.contentType ?? "",
        };
      } catch (e) {
        if (statusOf(e) === 404) return null;
        throw e;
      }
    },
    async etag(path) {
      try {
        return (await container.getBlockBlobClient(path).getProperties()).etag ?? null;
      } catch (e) {
        if (statusOf(e) === 404) return null;
        throw e;
      }
    },
    async put(path, body, opts: PutOptions) {
      const name = opts.addRandomSuffix ? withRandomSuffix(path) : path;
      const bytes = toBytes(body);
      // Vercel Blob's rules: ifMatch writes only over that version; otherwise overwrite only when allowed.
      const conditions = opts.ifMatch ? { ifMatch: opts.ifMatch } : opts.allowOverwrite ? undefined : { ifNoneMatch: "*" };
      const upload = () =>
        container.getBlockBlobClient(name).upload(bytes, bytes.byteLength, {
          blobHTTPHeaders: {
            blobContentType: opts.contentType,
            ...(opts.cacheControlMaxAge !== undefined && { blobCacheControl: `private, max-age=${opts.cacheControlMaxAge}` }),
          },
          ...(conditions && { conditions }),
        });
      try {
        try {
          await upload();
        } catch (e) {
          if (!containerMissing(e)) throw e;
          await ensureContainer();
          await upload();
        }
      } catch (e) {
        const status = statusOf(e);
        if (status === 412 || status === 409) throw new BlobPreconditionError(`blob ${status === 412 ? "changed" : "already exists"}`);
        throw e;
      }
      return { pathname: name };
    },
    async del(path) {
      await container.getBlockBlobClient(path).deleteIfExists();
    },
    async range(path, start, end) {
      const blob = container.getBlockBlobClient(path);
      try {
        const props = await blob.getProperties();
        const size = props.contentLength ?? 0;
        if (start >= size) return { stream: new Response(new Uint8Array(0)).body!, size, start, end: start - 1, contentType: props.contentType ?? "" };
        const last = Math.min(end ?? size - 1, size - 1);
        const res = await blob.download(start, last - start + 1);
        const body = res.readableStreamBody;
        if (!body) return null;
        return { stream: Readable.toWeb(body as Readable) as unknown as ReadableStream<Uint8Array>, size, start, end: last, contentType: props.contentType ?? "" };
      } catch (e) {
        if (statusOf(e) === 404) return null;
        throw e;
      }
    },
    async readUrl(path, ttlSec, opts = {}) {
      if (!service) return null;
      try {
        const now = Date.now();
        const ttl = Math.max(60, Math.min(ttlSec, 6 * 3600));
        const key = await delegationKey(now);
        const safe = opts.filename?.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
        const sas = generateBlobSASQueryParameters(
          {
            containerName: container.containerName,
            blobName: path,
            permissions: BlobSASPermissions.parse("r"),
            startsOn: new Date(now - 5 * 60_000),
            expiresOn: new Date(now + ttl * 1000),
            protocol: SASProtocol.Https,
            ...(safe ? { contentDisposition: `${opts.inline ? "inline" : "attachment"}; filename="${safe}"` } : {}),
            ...(opts.contentType ? { contentType: opts.contentType } : {}),
          },
          key,
          service.accountName,
        ).toString();
        return `${container.getBlockBlobClient(path).url}?${sas}`;
      } catch {
        return null;
      }
    },
    async join(path, sources, contentType) {
      // One block per source, read and staged one at a time (a part is ~24 MB), then committed in order.
      const target = container.getBlockBlobClient(path);
      const ids: string[] = [];
      let bytes = 0;
      for (const [i, src] of sources.entries()) {
        const buf = await container.getBlockBlobClient(src).downloadToBuffer();
        const id = Buffer.from(`part-${String(i).padStart(6, "0")}`).toString("base64");
        await target.stageBlock(id, buf, buf.byteLength);
        ids.push(id);
        bytes += buf.byteLength;
      }
      await target.commitBlockList(ids, { blobHTTPHeaders: { blobContentType: contentType, blobCacheControl: "private, max-age=3600" } });
      return { bytes };
    },
  };
}

/** The backend for these settings, signed in with the Function App's identity. */
export function azureBlobFromEnv(env: Env): BlobBackend {
  const service = new BlobServiceClient(blobEndpoint(env), new DefaultAzureCredential());
  return azureBlob(service.getContainerClient(env.AZURE_STORAGE_CONTAINER?.trim() || DEFAULT_CONTAINER), service);
}
