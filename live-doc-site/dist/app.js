"use strict";

function documentLinks(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com" || url.port || url.username || url.password) {
    throw new Error("Use an HTTPS Google Docs document link.");
  }
  const published = url.pathname.match(/^\/document\/d\/e\/([A-Za-z0-9_-]+)\/pub\/?$/);
  if (published) {
    const base = `https://docs.google.com/document/d/e/${published[1]}/pub`;
    return { open: base, embed: `${base}?embedded=true` };
  }
  const regular = url.pathname.match(/^\/document\/d\/([A-Za-z0-9_-]+)(?:\/(?:edit|view|preview|pub))?\/?$/);
  if (!regular) throw new Error("Use a Google Docs document link or published document URL.");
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
document.title = config.title + " · Document Library";

if (config.url) {
  try {
    const links = documentLinks(config.url);
    const open = document.getElementById("open");
    open.href = links.open;
    open.hidden = false;
    frame.hidden = false;
    document.getElementById("empty").hidden = true;
    const reload = () => {
      frame.src = links.embed;
      status.textContent = "Document requested at " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    };
    refresh.disabled = false;
    auto.disabled = false;
    refresh.addEventListener("click", reload);
    auto.addEventListener("change", () => {
      clearInterval(timer);
      if (auto.checked) timer = setInterval(() => { if (!document.hidden) reload(); }, 300000);
    });
    reload();
  } catch (error) {
    status.textContent = error.message;
  }
}
