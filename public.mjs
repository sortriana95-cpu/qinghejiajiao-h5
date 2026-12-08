import { cities, isLive, readCatalog, route } from "./catalog.mjs";

const page = document.querySelector("#page");
const dialog = document.querySelector("#qr-dialog");
const dialogImage = dialog.querySelector("img");
const params = new URLSearchParams(location.search);
const city = cities.find(candidate => candidate.slug === params.get("city"));
const area = city?.areas.find(([id]) => id === params.get("area"));
const validRoute = (!params.has("city") || city) && (!params.has("area") || area);
const cityOrder = ["nanjing", "suzhou", "wuxi", "changzhou", "nantong", "xuzhou", "yangzhou",
  "zhenjiang", "taizhou", "yancheng", "huaian", "lianyungang", "suqian"];
let expiresTimer;
let groups = null;
let loading = false;

function closeImage() {
  if (typeof dialog.close === "function" && dialog.open) dialog.close();
  else dialog.removeAttribute("open");
}

dialog.querySelector(".close-button").addEventListener("click", closeImage);
dialog.addEventListener("click", event => {
  if (event.target === dialog) closeImage();
});

function openImage(name, source) {
  dialogImage.src = source;
  dialog.querySelector("h2").textContent = name + "家教群二维码";
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function renderHome(now) {
  page.innerHTML = `
    <section class="hero">
      <h1>在江苏，找到<br>同城的家教圈子</h1>
      <p>选择城市和区县，查找当地家教群。</p>
    </section>
    <section aria-labelledby="city-list-heading">
      <div class="section-heading">
        <h2 id="city-list-heading">选择城市</h2><p>${cities.length} 个地级市</p>
      </div>
      <div class="locations city-grid">${cityOrder.map(slug => {
        const entry = cities.find(candidate => candidate.slug === slug);
        const count = entry.areas.filter(([id]) => isLive(groups[id], now)).length;
        const status = count ? count + " 个群" : "待更新";
        return `<a class="location-card" href="${route(entry)}" aria-label="${entry.name} ${status}">
          <strong>${entry.name.replace(/市$/, "")}</strong>
          <small${count ? ' class="available"' : ""}>${status}</small>
        </a>`;
      }).join("")}</div>
    </section>`;
}

function renderCity(now) {
  const liveCount = city.areas.filter(([id]) => isLive(groups[id], now)).length;
  page.innerHTML = `
    <a class="back-link" href="./"><span class="chevron reverse" aria-hidden="true"></span>返回城市</a>
    <section class="area-intro">
      <h1>${city.name}</h1>
      <p>${city.areas.length} 个区县${liveCount ? " · " + liveCount + " 个家教群" : ""}</p>
      ${liveCount ? '<p class="area-help">微信内长按二维码识别，点击图片可放大。</p>' : ""}
    </section>
    <section aria-labelledby="area-list-heading">
      <div class="section-heading">
        <h2 id="area-list-heading">选择区县</h2>
      </div>
      <div class="district-list">${city.areas.map(([id, name]) => {
        const group = groups[id];
        const active = isLive(group, now);
        const url = route(city, id).replaceAll("&", "&amp;");
        return `<article class="district-row" data-area="${id}">
          ${active ? `<button class="district-qr" type="button" aria-label="放大${name}二维码" disabled>
            <img src="./${group.image}" alt="${name}微信群二维码" draggable="false">
          </button>` : '<span class="district-placeholder" aria-hidden="true"><span class="pin"></span></span>'}
          <a class="district-link" href="${url}">
            <strong>${name}</strong>
            ${active ? '<span class="district-group"></span><small class="district-description" hidden></small>' : '<small>待更新</small>'}
          </a>
          <span class="chevron" aria-hidden="true"></span>
        </article>`;
      }).join("")}</div>
    </section>`;
  for (const button of page.querySelectorAll(".district-qr")) {
    const row = button.closest(".district-row");
    const [id, name] = city.areas.find(([areaId]) => areaId === row.dataset.area);
    const group = groups[id];
    const title = row.querySelector(".district-group");
    title.textContent = group.title;
    title.hidden = !group.title || group.title === name + "家教群";
    const description = row.querySelector(".district-description");
    description.textContent = group.description;
    description.hidden = !group.description;
    const qr = button.querySelector("img");
    const ready = () => { button.disabled = false; };
    qr.addEventListener("load", ready);
    if (qr.complete && qr.naturalWidth) ready();
    qr.addEventListener("error", () => {
      button.classList.add("district-image-error");
      button.textContent = "图片加载失败";
    });
    button.addEventListener("click", () => {
      if (isLive(group)) openImage(name, qr.src);
      else render();
    });
  }
}

function renderArea(now) {
  const [id, name] = area;
  const group = groups[id];
  const ready = isLive(group, now);
  if (!ready) closeImage();
  page.innerHTML = `
    <a class="back-link" href="${route(city)}"><span class="chevron reverse" aria-hidden="true"></span>返回${city.name}</a>
    <div class="detail-intro"><p>${city.name} / ${name}</p><h1>${name}家教群</h1></div>
    ${ready ? `
      <section class="qr-card" aria-labelledby="group-title">
        <h2 id="group-title"></h2>
        <p class="description" hidden></p>
        <div class="qr-frame"><img class="qr-image" alt="${name}微信群二维码" draggable="false"></div>
        <p class="qr-error" role="status" hidden>二维码暂时无法加载，请稍后刷新页面。</p>
        <button class="primary-button zoom-button" type="button">放大二维码</button>
        <p class="qr-help">在微信中长按图片，选择「识别图中二维码」加入微信群。</p>
      </section>` : `
      <section class="empty-card">
        <span class="location-icon peach" aria-hidden="true"><span class="pin"></span></span>
        <h2>二维码待更新</h2>
        <p>该区县暂时没有可用的进群二维码，请稍后再来。</p>
        <a class="secondary-button" href="${route(city)}">查看其他区县</a>
      </section>`}`;
  if (!ready) return;

  page.querySelector("#group-title").textContent = group.title || name + "家教群";
  const description = page.querySelector(".description");
  description.textContent = group.description;
  description.hidden = !group.description;
  const qrImage = page.querySelector(".qr-image");
  const button = page.querySelector(".zoom-button");
  button.disabled = true;
  qrImage.addEventListener("load", () => { button.disabled = false; });
  qrImage.addEventListener("error", () => {
    qrImage.parentElement.hidden = true;
    button.hidden = true;
    page.querySelector(".qr-error").hidden = false;
    page.querySelector(".qr-help").hidden = true;
  });
  qrImage.src = "./" + group.image;
  button.addEventListener("click", () => {
    if (!isLive(group)) return render();
    openImage(name, qrImage.src);
  });
}

function render() {
  clearTimeout(expiresTimer);
  if (dialog.open) closeImage();
  const now = Date.now();
  page.removeAttribute("aria-busy");
  if (!validRoute) {
    page.innerHTML = '<section class="empty-card"><h1>没有找到这个地区</h1><a class="secondary-button" href="./">返回城市</a></section>';
    return;
  }
  document.title = [area?.[1] ?? city?.name, "江苏家教资源"].filter(Boolean).join(" · ");
  if (area) renderArea(now);
  else if (city) renderCity(now);
  else renderHome(now);
  const expiries = Object.values(groups).filter(group => isLive(group, now)).map(group => Date.parse(group.expiresAt));
  if (expiries.length) {
    expiresTimer = setTimeout(render, Math.min(Math.min(...expiries) - now, 2_147_483_647));
  }
}

async function loadCatalog() {
  if (loading) return;
  if (!validRoute) return render();
  loading = true;
  try {
    const response = await fetch("./groups.json", { cache: "no-store" });
    if (!response.ok) throw new Error("加载失败");
    const next = readCatalog(await response.json());
    if (JSON.stringify(groups) !== JSON.stringify(next)) {
      if (dialog.open) closeImage();
      groups = next;
      render();
    }
  } catch {
    if (groups) return render();
    page.removeAttribute("aria-busy");
    page.innerHTML = '<section class="empty-card"><h1>暂时无法加载二维码</h1><p>请检查网络连接后重试。</p><button class="secondary-button" type="button">重新加载</button></section>';
    page.querySelector("button").addEventListener("click", loadCatalog);
  } finally {
    loading = false;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (area && groups && !isLive(groups[area[0]]) && dialog.open) render();
  void loadCatalog();
});
void loadCatalog();
