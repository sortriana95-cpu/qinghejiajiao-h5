import { areas, cities, groupStatus, isLive, sevenDays } from "../catalog.mjs";
import { publishing } from "../config.mjs";
import { imageUpload, inspectImage, publicationClient, repositoryFromPages } from "./github.mjs";

const element = id => document.getElementById(id);
const connect = element("connect");
const dashboard = element("dashboard");
const rows = element("area-rows");
const cityChips = element("city-chips");
const areaFilter = element("area-filter");
const statusFilter = element("status-filter");
const editor = element("editor");
const fields = element("edit-fields");
const fileInput = element("image-file");
const dropZone = element("drop-zone");
const preview = element("image-preview");
const imageError = element("image-error");
const expiry = element("expiry");
const editorCity = element("editor-city");
const editorArea = element("editor-area");
const statuses = { active: "有效", soon: "7 天内到期", expired: "已过期", offline: "已下架", empty: "待上传" };
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const shanghaiInput = timestamp => new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
const sessionLifetime = 12 * 60 * 60 * 1000;
let client;
let groups = {};
let selected;
let original;
let upload;
let previewUrl;
let pendingImage = 0;
let validatingImage = false;
let sessionTimer;
let sessionEndsAt;
let busy = false;
let editTrigger;
let selectedCity = "";

const defaultRepository = publishing.repository || repositoryFromPages(location);
element("repository").value = defaultRepository;
for (const city of [{ name: "全部", slug: "" }, ...cities]) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.textContent = city.name.replace(/市$/, "");
  chip.setAttribute("aria-pressed", String(!city.slug));
  chip.addEventListener("click", () => {
    selectedCity = city.slug;
    cityChips.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
    chip.setAttribute("aria-pressed", "true");
    renderList();
  });
  cityChips.append(chip);
}

function notice(id, message, error = false) {
  const target = element(id);
  target.textContent = message;
  target.classList.toggle("field-error", error);
}

function setBusy(value) {
  busy = value;
  fields.disabled = value;
  element("close-editor").disabled = value;
  element("sign-out").disabled = value;
  element("refresh-list").disabled = value;
}

function renderList() {
  const now = Date.now();
  const values = Object.values(groups);
  element("live-count").textContent = values.filter(entry => isLive(entry, now)).length;
  element("soon-count").textContent = values.filter(entry => groupStatus(entry, now) === "soon").length;
  element("offline-count").textContent = values.filter(entry => groupStatus(entry, now) === "offline").length;

  const query = areaFilter.value.trim();
  const visible = areas.filter(area =>
    (!selectedCity || area.city.slug === selectedCity) &&
    (!query || area.name.includes(query)) &&
    (statusFilter.value ? statusFilter.value === groupStatus(groups[area.id], now) : Boolean(groups[area.id])),
  );
  rows.replaceChildren();
  element("new-group").disabled = values.length >= areas.length;
  for (const area of visible) {
    const group = groups[area.id];
    const status = groupStatus(group, now);
    const row = document.createElement("article");
    row.className = "resource-card";
    const thumbnail = document.createElement("span");
    thumbnail.className = "resource-thumbnail";
    if (group) {
      const image = new Image();
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove());
      image.src = "../" + group.image;
      thumbnail.append(image);
    }
    const place = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = group?.title || area.name;
    const detail = document.createElement("small");
    detail.textContent = [area.city.name + " · " + area.name,
      group && "有效期至 " + dateFormat.format(Date.parse(group.expiresAt))].filter(Boolean).join(" · ");
    place.append(name, detail);
    const label = document.createElement("span");
    label.className = "badge " + status;
    label.textContent = statuses[status];
    const button = document.createElement("button");
    button.className = "table-button";
    button.type = "button";
    button.textContent = group ? "编辑资源" : "上传二维码";
    button.setAttribute("aria-label", button.textContent + " · " + area.name);
    button.addEventListener("click", () => {
      if (busy) return;
      editTrigger = button;
      openEditor(area);
    });
    place.append(button);
    row.append(thumbnail, place, label);
    rows.append(row);
  }
  element("list-empty").hidden = visible.length > 0;
  element("list-empty").textContent = values.length ? "没有符合筛选条件的资源。" : "暂无群二维码。点击「新增资源」上传首张群码。";
}

function signOut(message = "") {
  clearTimeout(sessionTimer);
  client = undefined;
  groups = {};
  rows.replaceChildren();
  closeEditor();
  dashboard.hidden = true;
  document.body.classList.add("is-login");
  element("login").hidden = false;
  element("sign-out").hidden = true;
  element("token").value = "";
  notice("connect-feedback", message);
}

function sessionValid() {
  if (client && Date.now() < sessionEndsAt) return true;
  signOut("会话已结束，请重新连接。");
  return false;
}

connect.addEventListener("submit", async event => {
  event.preventDefault();
  const button = connect.querySelector("button");
  const repository = element("repository").value.trim();
  const token = element("token").value.trim();
  if (!token || button.disabled) return;
  button.disabled = true;
  notice("connect-feedback", "正在连接 GitHub…");
  try {
    const connection = publicationClient({ ...publishing, repository, token });
    const snapshot = await connection.snapshot();
    client = connection;
    groups = snapshot.groups;
    element("token").value = "";
    sessionEndsAt = Date.now() + sessionLifetime;
    sessionTimer = setTimeout(() => signOut("会话已结束，请重新连接。"), sessionLifetime);
    element("login").hidden = true;
    element("sign-out").hidden = false;
    element("source-label").textContent = repository + " · " + publishing.branch;
    notice("publish-feedback", "");
    dashboard.hidden = false;
    document.body.classList.remove("is-login");
    renderList();
  } catch (error) {
    notice("connect-feedback", error.message, true);
  } finally {
    button.disabled = false;
  }
});

element("sign-out").addEventListener("click", () => signOut());
areaFilter.addEventListener("input", renderList);
statusFilter.addEventListener("change", renderList);
element("refresh-list").addEventListener("click", async () => {
  if (busy || !sessionValid()) return;
  setBusy(true);
  try {
    groups = (await client.snapshot()).groups;
    closeEditor();
    renderList();
    notice("publish-feedback", "列表已更新。");
  } catch (error) {
    notice("publish-feedback", error.message, true);
  } finally {
    setBusy(false);
  }
});

function releasePreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  preview.removeAttribute("src");
  preview.hidden = true;
}

function displayCurrentImage() {
  releasePreview();
  if (!original) return;
  preview.src = "../" + original.image;
  preview.hidden = false;
}

function openEditor(area, adding = false) {
  pendingImage++;
  validatingImage = false;
  selected = area;
  original = groups[area.id];
  upload = undefined;
  fileInput.value = "";
  imageError.hidden = true;
  element("image-hint").textContent = "支持拖放。JPG、PNG、WebP 或 GIF，最大 5 MB。";
  element("editor-title").textContent = original ? "更新二维码" : "上传二维码";
  element("editor-location").textContent = area.city.name + " / " + area.name;
  element("group-title").value = original?.title ?? area.name + "家教群";
  element("group-description").value = original?.description ?? "";
  expiry.max = shanghaiInput(Date.now() + sevenDays);
  expiry.value = original ? shanghaiInput(Date.parse(original.expiresAt)) : "";
  element("published").checked = original?.published ?? true;
  element("unpublished").checked = !element("published").checked;
  element("delete-group").hidden = !original;
  element("editor-region").hidden = !adding;
  notice("editor-feedback", "");
  displayCurrentImage();
  if (!editor.open) {
    editor.showModal();
    element("editor-title").focus();
  }
}

function closeEditor(restoreFocus = false) {
  pendingImage++;
  validatingImage = false;
  if (editor.open) editor.close();
  releasePreview();
  selected = undefined;
  original = undefined;
  upload = undefined;
  if (restoreFocus) editTrigger?.focus();
  editTrigger = undefined;
}

preview.addEventListener("error", () => {
  if (!preview.src) return;
  preview.hidden = true;
  if (!upload) element("image-hint").textContent = "当前发布版本暂无预览，可选择新图替换。";
});
element("close-editor").addEventListener("click", () => closeEditor(true));
element("cancel-editor").addEventListener("click", () => closeEditor(true));
editor.addEventListener("cancel", event => {
  event.preventDefault();
  if (!busy) closeEditor(true);
});

function setNewAreaOptions() {
  const available = areas.filter(area => area.city.slug === editorCity.value && !groups[area.id]);
  editorArea.replaceChildren(...available.map(area => new Option(area.name, area.id)));
  if (available.length) openEditor(available[0], true);
}

element("new-group").addEventListener("click", event => {
  if (busy || !sessionValid()) return;
  const available = cities.filter(city => city.areas.some(([id]) => !groups[id]));
  if (!available.length) return notice("publish-feedback", "所有区县均已有资源，可编辑现有记录。");
  editTrigger = event.currentTarget;
  editorCity.replaceChildren(...available.map(city => new Option(city.name, city.slug)));
  if (available.some(city => city.slug === selectedCity)) editorCity.value = selectedCity;
  setNewAreaOptions();
});
editorCity.addEventListener("change", setNewAreaOptions);
editorArea.addEventListener("change", () => {
  const area = areas.find(item => item.id === editorArea.value);
  if (area) openEditor(area, true);
});

async function pickImage(file) {
  if (!file || !selected || busy) return;
  const task = ++pendingImage;
  validatingImage = true;
  imageError.hidden = true;
  try {
    const extension = await inspectImage(file);
    const url = URL.createObjectURL(file);
    try {
      const check = new Image();
      check.src = url;
      await check.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("图片无法打开，请重新选择。");
    }
    if (task !== pendingImage) {
      URL.revokeObjectURL(url);
      return;
    }
    releasePreview();
    previewUrl = url;
    preview.src = url;
    preview.hidden = false;
    upload = { file, extension };
    element("image-hint").textContent = file.name;
    expiry.max = shanghaiInput(Date.now() + sevenDays);
    expiry.value = "";
  } catch (error) {
    if (task !== pendingImage) return;
    imageError.textContent = error.message;
    imageError.hidden = false;
    fileInput.value = "";
  } finally {
    if (task === pendingImage) validatingImage = false;
  }
}

fileInput.addEventListener("change", () => { void pickImage(fileInput.files[0]); });
for (const eventName of ["dragenter", "dragover", "dragleave", "drop"]) {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.toggle("dragging", eventName === "dragenter" || eventName === "dragover");
    if (eventName === "drop") void pickImage(event.dataTransfer.files[0]);
  });
}

async function save(remove = false) {
  if (!selected || busy || !sessionValid()) return;
  const area = selected;
  const expected = original;
  const target = client;
  let record;
  if (!remove) {
    if (validatingImage) return notice("editor-feedback", "正在读取图片，请稍后保存。");
    const title = element("group-title").value.trim();
    const time = Date.parse(expiry.value + "+08:00");
    const published = element("published").checked;
    if (!title) return notice("editor-feedback", "请输入群名称。", true);
    if (!upload && !expected) return notice("editor-feedback", "请选择二维码图片。", true);
    if (!Number.isFinite(time) || time > Date.now() + sevenDays || ((published || upload) && time <= Date.now())) {
      return notice("editor-feedback", "请选择正确的到期时间。上架或换码时，有效期须在未来 7 天内。", true);
    }
    record = {
      title, description: element("group-description").value.trim(),
      expiresAt: new Date(time).toISOString(), published, image: expected?.image,
    };
  }
  setBusy(true);
  notice("editor-feedback", "正在写入发布仓库…");
  try {
    const image = record && upload && await imageUpload(area.id, upload.file, upload.extension);
    if (image) record.image = image.image;
    const next = await target.publish({ areaId: area.id, areaName: area.name, expected, record, image });
    if (client !== target) return;
    groups = next;
    closeEditor();
    renderList();
    notice("publish-feedback", (remove ? "二维码已从发布分支移除。" : "已保存并提交。") + " GitHub Pages 构建完成后对访客生效。");
  } catch (error) {
    if (client === target) notice("editor-feedback", error.message, true);
  } finally {
    setBusy(false);
  }
}

expiry.max = shanghaiInput(Date.now() + sevenDays);
element("edit-form").addEventListener("submit", event => {
  event.preventDefault();
  void save();
});
element("delete-group").addEventListener("click", () => {
  if (selected && confirm("移除" + selected.name + "的二维码？发布后该区县将显示「待更新」。")) void save(true);
});
