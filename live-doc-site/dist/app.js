"use strict";

function documentLinks(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com" || url.port || url.username || url.password) {
    throw new Error("Use an HTTPS link from docs.google.com.");
  }
  if (/^\/spreadsheets\/d\/e\/[A-Za-z0-9_-]+\/pubhtml\/?$/.test(url.pathname)) {
    const open = url.href;
    const gid = url.searchParams.get("gid");
    if (url.searchParams.get("single") === "true" && /^\d+$/.test(gid ?? "")) {
      // Load the same tab URL that Google's publication wrapper uses internally.
      url.pathname = url.pathname.replace(/\/$/, "") + "/sheet";
      url.search = "";
      url.searchParams.set("gid", gid);
    } else {
      url.searchParams.set("widget", "true");
    }
    url.searchParams.set("headers", "false");
    return { open, embed: url.href, isSheet: true };
  }
  const published = url.pathname.match(/^\/document\/d\/e\/([A-Za-z0-9_-]+)\/pub\/?$/);
  if (published) {
    const base = `https://docs.google.com/document/d/e/${published[1]}/pub`;
    return { open: base, embed: `${base}?embedded=true` };
  }
  const regular = url.pathname.match(/^\/document\/d\/([A-Za-z0-9_-]+)(?:\/(?:edit|view|preview|pub))?\/?$/);
  if (!regular) throw new Error("Use a published Google Sheet or Google Docs link.");
  const base = `https://docs.google.com/document/d/${regular[1]}`;
  return { open: `${base}/edit`, embed: `${base}/preview` };
}

const config = window.DOCUMENT_CONFIG;
const frame = document.getElementById("document");
const status = document.getElementById("status");
const refresh = document.getElementById("refresh");
const auto = document.getElementById("auto");
let timer;
auto.disabled = true;
document.getElementById("title").textContent = config.title;
document.title = config.title + " · Live viewer";

if (config.url) {
  try {
    const links = documentLinks(config.url);
    const open = document.getElementById("open");
    open.href = links.open;
    frame.title = config.title;
    open.hidden = false;
    frame.hidden = false;
    document.getElementById("empty").hidden = true;
    const reload = () => {
      const source = new URL(links.embed);
      if (links.isSheet) source.searchParams.set("refresh", String(Date.now()));
      frame.src = source.href;
      status.textContent = "Last requested at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    };
    refresh.disabled = false;
    auto.disabled = false;
    refresh.addEventListener("click", reload);
    const scheduleRefresh = () => {
      clearInterval(timer);
      if (auto.checked && !document.hidden) timer = setInterval(reload, 300000);
    };
    auto.addEventListener("change", scheduleRefresh);
    document.addEventListener("visibilitychange", () => {
      if (auto.checked && !document.hidden) reload();
      scheduleRefresh();
    });
    scheduleRefresh();
    reload();
  } catch (error) {
    status.textContent = error.message;
  }
}
