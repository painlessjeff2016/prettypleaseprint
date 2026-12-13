import "server-only";
import { z } from "zod";
import type { ImportListing } from "@/lib/import";
import { StoryProblem } from "@/lib/stories";

const API = "https://api.bambulab.com/v1/design-service";
const FILE_ORIGIN = "https://makerworld.bblmw.com";
const FALLBACK = "Download the file on MakerWorld and upload it here instead.";
const idSchema = z.union([z.number().int().positive().safe(), z.string().regex(/^[1-9]\d{0,11}$/)]).transform(String);
const profileSchema = z.object({
  id: idSchema,
  title: z.string().max(500),
});
const designSchema = z.object({
  id: idSchema,
  title: z.string().min(1).max(500),
  defaultInstanceId: z.union([z.string(), z.number()]).nullish(),
  instances: z.array(profileSchema).max(5000),
});
const linkSchema = z.object({ url: z.string().max(16000), name: z.string().max(500) });
type ReadCapped = (response: Response, limit: number) => Promise<Uint8Array | null>;
const problem = (status: number, message: string) => new StoryProblem(status, message + " " + FALLBACK);

async function request(path: string, readCapped: ReadCapped, authenticated = false): Promise<unknown> {
  const headers: Record<string, string> = {
    accept: "application/json",
    referer: "https://makerworld.com/",
  };
  if (authenticated) {
    const token = process.env.IMPORT_MAKERWORLD_TOKEN?.trim();
    if (!token) throw problem(503, "MakerWorld downloads are not configured.");
    headers.authorization = "Bearer " + token;
  }
  let response: Response;
  try {
    response = await fetch(API + path, { headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    throw problem(502, "MakerWorld could not be reached.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw problem(404, "MakerWorld could not find that model or profile.");
    if (response.status === 401 || response.status === 403) throw problem(503, "MakerWorld refused access. The session may need renewal or interactive verification.");
    if (response.status === 429) throw problem(503, "MakerWorld is limiting requests. Try again later.");
    throw problem(502, "MakerWorld answered HTTP " + response.status + ".");
  }
  const raw = await readCapped(response, 2 * 1024 * 1024).catch(() => null);
  if (!raw) throw problem(502, "MakerWorld sent an unreadable response.");
  try {
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw problem(502, "MakerWorld sent an unreadable response.");
  }
}

export async function listMakerworld(modelId: string, readCapped: ReadCapped): Promise<ImportListing> {
  if (!/^[1-9]\d{0,11}$/.test(modelId)) throw problem(404, "Invalid MakerWorld model ID.");
  const raw = await request("/design/" + modelId, readCapped);
  if (raw && typeof raw === "object" && "id" in raw && (raw.id === 0 || raw.id === "0")) {
    throw problem(404, "MakerWorld has no model at that link.");
  }
  const parsed = designSchema.safeParse(raw);
  if (!parsed.success || parsed.data.id !== modelId) throw problem(502, "MakerWorld returned unexpected model details.");
  const design = parsed.data;
  const profiles = [...design.instances].sort((a, b) =>
    Number(b.id === String(design.defaultInstanceId)) - Number(a.id === String(design.defaultInstanceId)));
  return {
    source: "makerworld",
    model: {
      id: modelId, name: design.title, url: "https://makerworld.com/en/models/" + modelId,
      author: null, license: null,
    },
    files: profiles.slice(0, 200).map(p => ({
      id: p.id,
      name: (p.title.trim() || "Profile " + p.id) + (p.id === String(design.defaultInstanceId) ? " (default)" : "") + ".3mf",
      size: null, tooLarge: false,
    })),
    otherFiles: 0,
  };
}

export async function mintMakerworldDownload(profileId: string, readCapped: ReadCapped): Promise<{url: URL; name: string}> {
  if (!/^[1-9]\d{0,11}$/.test(profileId)) throw problem(400, "Invalid MakerWorld profile ID.");
  const parsed = linkSchema.safeParse(await request("/instance/" + profileId + "/f3mf?type=download&fileType=", readCapped, true));
  if (!parsed.success) throw problem(502, "MakerWorld did not provide a download. Login, verification or download limits may apply.");
  let url: URL;
  try { url = new URL(parsed.data.url); }
  catch { throw problem(502, "MakerWorld returned an invalid download URL."); }
  if (url.origin !== FILE_ORIGIN || url.username || url.password) throw problem(502, "MakerWorld returned a download host that is not allowed.");
  const candidate = parsed.data.name;
  const name = /^[^/\\\u0000-\u001f]+\.3mf$/i.test(candidate) ? candidate : "makerworld-" + profileId + ".3mf";
  return { url, name };
}
