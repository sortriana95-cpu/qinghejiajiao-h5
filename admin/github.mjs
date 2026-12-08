import { readCatalog, validImagePath } from "../catalog.mjs";

export function repositoryFromPages(location) {
  const owner = /^([a-z\d-]+)\.github\.io$/i.exec(location.hostname)?.[1];
  if (!owner) return "";
  const parts = location.pathname.split("/").filter(Boolean);
  return owner + "/" + (parts.length <= 1 ? owner + ".github.io" : parts[0]);
}

export function publicationClient({ repository, token, branch, directory }, request = fetch) {
  if (!/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repository)) {
    throw new Error("请输入 owner/repo 格式的 GitHub 仓库。");
  }
  const prefix = directory ? directory.replace(/\/$/, "") + "/" : "";
  const path = name => prefix + name;
  const ref = branch.split("/").map(encodeURIComponent).join("/");
  const base = "https://api.github.com/repos/" + repository;

  async function api(endpoint, { method = "GET", body, raw = false } = {}) {
    let response;
    try {
      response = await request(base + endpoint, {
        method,
        headers: {
          Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
          Authorization: "Bearer " + token,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body && { "Content-Type": "application/json" }),
        },
        ...(body && { body: JSON.stringify(body) }),
        cache: "no-store",
        redirect: "error",
      });
    } catch {
      throw new Error("无法连接 GitHub，请检查网络后重试。");
    }
    if (!response.ok) {
      const messages = {
        401: "GitHub 令牌无效或已过期，请重新连接。",
        403: "GitHub 拒绝操作，请检查仓库权限、令牌的 Contents 写权限或 API 限流。",
        404: "未找到仓库、发布分支或二维码配置，请核对令牌范围和部署设置。",
        409: "发布分支发生变更，请关闭编辑面板并刷新列表后重试。",
        422: "GitHub 拒绝提交，请检查分支保护设置，或刷新列表后重试。",
      };
      throw new Error(messages[response.status] ?? "GitHub 请求失败（" + response.status + "）。");
    }
    return response.json();
  }

  async function snapshot() {
    const head = await api("/git/ref/heads/" + ref);
    const sha = head.object.sha;
    const manifest = path("groups.json").split("/").map(encodeURIComponent).join("/");
    const groups = readCatalog(await api("/contents/" + manifest + "?ref=" + sha, { raw: true }));
    return { sha, groups };
  }

  async function publish({ areaId, areaName, expected, record, image }) {
    const { sha, groups } = await snapshot();
    const previous = groups[areaId];
    if (JSON.stringify(previous ?? null) !== JSON.stringify(expected ?? null)) {
      throw new Error("此区县的资料已被修改，请关闭编辑面板，刷新后重新编辑。");
    }

    const commit = await api("/git/commits/" + sha);
    const tree = [];
    if (image) {
      const blob = await api("/git/blobs", {
        method: "POST", body: { content: image.base64, encoding: "base64" },
      });
      tree.push({ path: path(record.image), mode: "100644", type: "blob", sha: blob.sha });
    }
    if (previous && previous.image !== record?.image) {
      tree.push({ path: path(previous.image), mode: "100644", type: "blob", sha: null });
    }
    if (record) groups[areaId] = record;
    else delete groups[areaId];
    readCatalog({ version: 1, groups });
    tree.push({
      path: path("groups.json"), mode: "100644", type: "blob",
      content: JSON.stringify({ version: 1, groups }, null, 2) + "\n",
    });

    const nextTree = await api("/git/trees", { method: "POST", body: { base_tree: commit.tree.sha, tree } });
    const nextCommit = await api("/git/commits", {
      method: "POST",
      body: { message: (record ? "更新家教群二维码：" : "移除家教群二维码：") + areaName, tree: nextTree.sha, parents: [sha] },
    });
    await api("/git/refs/heads/" + ref, { method: "PATCH", body: { sha: nextCommit.sha, force: false } });
    return groups;
  }

  return { snapshot, publish };
}

export async function inspectImage(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("请选择 5 MB 以内的图片。");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = String.fromCharCode(...header);
  if (header[0] === 0x89 && ascii.slice(1, 8) === "PNG\r\n\x1a\n") return "png";
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return "jpg";
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) return "gif";
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") return "webp";
  throw new Error("请选择可读取的 JPG、PNG、WebP 或 GIF 图片。");
}

export async function imageUpload(areaId, file, extension) {
  const image = "qr/" + areaId + "-" + crypto.randomUUID() + "." + extension;
  if (!validImagePath(areaId, image)) throw new Error("二维码文件名无效。");
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result.split(",")[1]));
    reader.addEventListener("error", () => reject(new Error("图片读取失败，请重新选择。")));
    reader.readAsDataURL(file);
  });
  return { image, base64 };
}
