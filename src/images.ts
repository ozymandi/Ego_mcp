// Loads images for place_images / set_image_fill: from http(s) URLs (the MCP
// server downloads them, so the plugin needs no network permission), from a
// workspace file, or from a workspace folder + pattern.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { WorkspaceRegistry } from "./workspaces.js";

export const DEFAULT_MAX_BYTES = 20 * 1024 * 1024;

export const imageSource = z
  .object({
    url: z.string().optional().describe("http(s) URL of a PNG/JPG/GIF/WEBP."),
    workspace: z.string().optional().describe("Workspace name for path or folder."),
    path: z.string().optional().describe("File inside the workspace."),
    folder: z.string().optional().describe("Folder inside the workspace; with pattern places every match, sorted by name."),
    pattern: z.string().optional().describe('Glob for folder, e.g. "*.png" (default all images).'),
  })
  .describe("One of: {url}, {workspace, path}, {workspace, folder, pattern}.");
export type ImageSource = z.infer<typeof imageSource>;

export interface LoadedImage {
  name: string;
  bytes: Buffer;
  mime: string;
}

export interface SourceError {
  source: string;
  error: string;
}

/** Image type from magic bytes, or null. */
export function sniffImage(b: Buffer): string | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && b.toString("ascii", 0, 4) === "GIF8") return "image/gif";
  if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;

/** Minimal glob: * and ? only, case-insensitive. */
export function globToRegExp(glob: string): RegExp {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${esc}$`, "i");
}

function nameFromUrl(u: URL): string {
  const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "");
  const clean = last.replace(/=.*$/, "");
  return clean || u.hostname;
}

async function fromUrl(url: string, maxBytes: number): Promise<LoadedImage> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("not a valid URL");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("only http(s) URLs");
  const res = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new Error(`larger than ${Math.round(maxBytes / 1048576)} MB`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error(`larger than ${Math.round(maxBytes / 1048576)} MB`);
  const mime = sniffImage(bytes);
  if (!mime) {
    const ct = res.headers.get("content-type") ?? "unknown";
    throw new Error(
      `not an image (got ${ct.split(";")[0]}); if this is a Google Flow link that needs a sign-in, download the image with the google-flow skill first and place it from the flow workspace`,
    );
  }
  return { name: nameFromUrl(u), bytes, mime };
}

function fromFile(full: string, maxBytes: number): LoadedImage {
  const st = statSync(full);
  if (!st.isFile()) throw new Error("not a file");
  if (st.size > maxBytes) throw new Error(`larger than ${Math.round(maxBytes / 1048576)} MB`);
  const bytes = readFileSync(full);
  const mime = sniffImage(bytes);
  if (!mime) throw new Error("not a PNG, JPG, GIF or WEBP image");
  return { name: path.basename(full), bytes, mime };
}

function label(s: ImageSource): string {
  return s.url ?? [s.workspace, s.path ?? (s.folder ? `${s.folder}/${s.pattern ?? "*"}` : "")].filter(Boolean).join(":");
}

/**
 * Loads every source in order. Folder sources expand to several images.
 * A failing source is reported and skipped; the rest still load.
 */
export async function loadImages(
  sources: ImageSource[],
  workspaces: WorkspaceRegistry,
  maxBytes = DEFAULT_MAX_BYTES,
): Promise<{ images: LoadedImage[]; errors: SourceError[] }> {
  const images: LoadedImage[] = [];
  const errors: SourceError[] = [];
  for (const s of sources) {
    try {
      const kinds = [s.url ? 1 : 0, s.path ? 1 : 0, s.folder !== undefined ? 1 : 0].reduce((a, b) => a + b, 0);
      if (kinds !== 1) throw new Error("give exactly one of url, path or folder");
      if (s.url) {
        images.push(await fromUrl(s.url, maxBytes));
        continue;
      }
      if (!s.workspace) throw new Error("path and folder need workspace");
      if (s.path) {
        images.push(fromFile(workspaces.resolveInside(s.workspace, s.path), maxBytes));
        continue;
      }
      const dir = workspaces.resolveInside(s.workspace, s.folder || ".");
      const re = s.pattern ? globToRegExp(s.pattern) : IMAGE_EXT;
      const names = readdirSync(dir)
        .filter((n) => re.test(n) && IMAGE_EXT.test(n))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!names.length) throw new Error("no matching images in the folder");
      for (const n of names) {
        try {
          images.push(fromFile(path.join(dir, n), maxBytes));
        } catch (err) {
          errors.push({ source: `${label(s)} -> ${n}`, error: (err as Error).message });
        }
      }
    } catch (err) {
      errors.push({ source: label(s), error: (err as Error).message });
    }
  }
  return { images, errors };
}
