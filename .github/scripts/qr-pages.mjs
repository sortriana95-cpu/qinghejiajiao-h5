import { copyFile, lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const maxImageBytes = 5 * 1024 * 1024;
const acceptedExtensions = ["png", "jpg", "jpeg", "webp", "gif"];

function extensionOf(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "jpg";
  const prefix = bytes.toString("ascii", 0, 12);
  if (/^GIF8[79]a/.test(prefix)) return "gif";
  if (prefix.startsWith("RIFF") && prefix.slice(8, 12) === "WEBP") return "webp";
  return null;
}

async function loadCatalog(root) {
  const { areas, isLive, readCatalog, sevenDays } = await import(pathToFileURL(join(root, "catalog.mjs")));
  const manifest = join(root, "groups.json");
  const groups = readCatalog(JSON.parse(await readFile(manifest, "utf8")));
  return { manifest, groups, areas, sevenDays, isLive };
}

function expiryTime(input, now, sevenDays) {
  const normalized = input?.trim().replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized ?? "")) {
    throw new Error("请填写微信显示的北京时间，格式 YYYY-MM-DD HH:mm。");
  }
  const time = Date.parse(normalized + ":00+08:00");
  if (!Number.isFinite(time) || new Date(time + 8 * 3_600_000).toISOString().slice(0, 16) !== normalized ||
      time <= now || time > now + sevenDays) {
    throw new Error("有效期必须是真实日期，且在未来 7 天内。");
  }
  return new Date(time).toISOString();
}

async function readUpload(root, areaId) {
  const incoming = join(root, "incoming");
  const candidates = (await readdir(incoming)).filter(name => {
    const [stem, ext, extra] = name.toLowerCase().split(".");
    return stem === areaId && !extra && acceptedExtensions.includes(ext);
  });
  if (candidates.length !== 1) {
    throw new Error("请在 incoming/ 放一张 " + areaId + ".png、.jpg、.jpeg、.webp 或 .gif。");
  }
  const path = join(incoming, candidates[0]);
  const info = await lstat(path);
  if (!info.isFile() || info.size > maxImageBytes) throw new Error("请上传 5 MB 以内的单张图片。");
  const buffer = await readFile(path);
  const extension = extensionOf(buffer);
  const suffix = candidates[0].split(".").at(-1).toLowerCase().replace(/^jpeg$/, "jpg");
  if (!extension || extension !== suffix) throw new Error("图片内容与文件扩展名不匹配。");
  return { path, buffer, extension };
}

export async function updateGroup(root, operation, { district, expires, title }, now = Date.now()) {
  const { manifest, groups, areas, sevenDays } = await loadCatalog(root);
  const area = areas.find(candidate => candidate.id === district?.trim());
  if (!area) throw new Error("区县代码不正确。");
  const previous = groups[area.id];
  if (operation === "publish") {
    const expiresAt = expiryTime(expires, now, sevenDays);
    const name = title?.trim() || previous?.title || area.name + "家教群";
    if (name.length > 50) throw new Error("群名称需在 50 个字符以内。");
    const upload = await readUpload(root, area.id);
    const image = "qr/" + area.id + "-" + randomUUID() + "." + upload.extension;
    await mkdir(join(root, "qr"), { recursive: true });
    await writeFile(join(root, image), upload.buffer, { flag: "wx" });
    groups[area.id] = { title: name, description: previous?.description ?? "", expiresAt, published: true, image };
    await unlink(upload.path);
    if (previous) await unlink(join(root, previous.image));
  } else if (operation === "unpublish") {
    if (!previous) throw new Error("该区县尚未上传二维码。");
    groups[area.id] = { ...previous, published: false };
  } else {
    throw new Error("不支持此操作。");
  }
  const pending = manifest + ".tmp";
  await writeFile(pending, JSON.stringify({ version: 1, groups }, null, 2) + "\n");
  await rename(pending, manifest);
  return area.name;
}

export async function buildPages(root, output) {
  const { groups, isLive } = await loadCatalog(root);
  await mkdir(join(output, "admin"), { recursive: true });
  await mkdir(join(output, "qr"), { recursive: true });
  for (const file of ["index.html", "catalog.mjs", "public.mjs", "styles.css", "groups.json", "admin/index.html"]) {
    await copyFile(join(root, file), join(output, file));
  }
  for (const group of Object.values(groups)) {
    if (!isLive(group)) continue;
    const source = join(root, group.image);
    if (!(await lstat(source)).isFile()) throw new Error("缺少二维码图片 " + group.image);
    await copyFile(source, join(output, group.image));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = process.cwd();
  const operation = process.argv[2];
  try {
    if (operation === "build") await buildPages(root, join(root, ".pages"));
    else {
      const { QR_DISTRICT: district, QR_EXPIRES: expires, QR_TITLE: title } = process.env;
      const name = await updateGroup(root, operation, { district, expires, title });
      console.log("已更新 " + name + " 群二维码。");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
