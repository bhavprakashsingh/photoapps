const grid = document.getElementById("grid");
const loadBtn = document.getElementById("loadBtn");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const loadHintEl = document.getElementById("loadHint");
const slideshowBtn = document.getElementById("slideshowBtn");
const prefixInput = document.getElementById("prefix");
const searchInput = document.getElementById("search");
const statusEl = document.getElementById("status");
const bucketNameEl = document.getElementById("bucketName");
const activePrefixEl = document.getElementById("activePrefix");
const photoCountEl = document.getElementById("photoCount");
const emptyStateEl = document.getElementById("emptyState");
const folderListEl = document.getElementById("folderList");
const folderEmptyEl = document.getElementById("folderEmpty");
const refreshFoldersBtn = document.getElementById("refreshFolders");

const slideshowEl = document.getElementById("slideshow");
const slideBackdrop = document.getElementById("slideBackdrop");
const slideImageEl = document.getElementById("slideImage");
const slideTitleEl = document.getElementById("slideTitle");
const slideCounterEl = document.getElementById("slideCounter");
const closeSlideBtn = document.getElementById("closeSlide");
const prevSlideBtn = document.getElementById("prevSlide");
const nextSlideBtn = document.getElementById("nextSlide");
const playSlideBtn = document.getElementById("playSlide");
const downloadSlideLink = document.getElementById("downloadSlide");
const slideSpeedSelect = document.getElementById("slideSpeed");
const fullscreenSlideBtn = document.getElementById("fullscreenSlide");

const PAGE_LIMIT = 20;

let allItems = [];
let viewItems = [];
let basePrefix = "";
let nextToken = null;
let isLoadingMore = false;
let slideIndex = 0;
let slideTimer = null;
let slideIntervalMs = parseInt(slideSpeedSelect?.value || "3000", 10) || 3000;

function setStatus(text) {
  statusEl.textContent = text;
}

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function describePrefix(prefix) {
  if (!prefix) return "(root)";
  return prefix.replace(/\/$/, "");
}

function displayFolderName(name) {
  const clean = String(name || "").replace(/\/$/, "");
  if (clean.toLowerCase() === "tilak image") {
    return "engagement image";
  }
  return clean;
}

function formatPrefixLabel(prefix) {
  if (!prefix) return "(root)";
  const trimmed = prefix.replace(/\/$/, "");
  const parts = trimmed.split("/").filter(Boolean);
  if (!parts.length) return "(root)";
  const last = displayFolderName(parts[parts.length - 1]);
  return parts.length === 1 ? last : `${parts.slice(0, -1).join("/")}/${last}`;
}

function render(items) {
  viewItems = items;
  grid.innerHTML = "";
  emptyStateEl.classList.toggle("hidden", items.length > 0);

  items.forEach((item, index) => {
    const card = document.createElement("article");
    card.className = "card";

    const image = document.createElement("img");
    image.src = item.viewUrl;
    image.alt = item.name;
    image.loading = "lazy";
    image.addEventListener("click", () => openSlide(index));

    const body = document.createElement("div");
    body.className = "body";

    const name = document.createElement("div");
    name.className = "name";
    name.textContent = item.name;

    const details = document.createElement("div");
    details.className = "details";
    const date = item.lastModified ? new Date(item.lastModified).toLocaleString() : "—";
    details.textContent = `${formatBytes(item.size)} • ${date}`;

    const actions = document.createElement("div");
    actions.className = "actions";

    const viewLink = document.createElement("a");
    viewLink.href = item.viewUrl;
    viewLink.target = "_blank";
    viewLink.rel = "noreferrer";
    viewLink.textContent = "Open";

    const downloadLink = document.createElement("a");
    downloadLink.href = item.downloadUrl;
    downloadLink.textContent = "Download";
    downloadLink.className = "primary-link";

    actions.appendChild(viewLink);
    actions.appendChild(downloadLink);

    body.appendChild(name);
    body.appendChild(details);
    body.appendChild(actions);

    card.appendChild(image);
    card.appendChild(body);

    grid.appendChild(card);
  });
}

function renderFolders(folders) {
  folderListEl.innerHTML = "";

  const rootLabel = basePrefix ? `All in ${formatPrefixLabel(basePrefix)}` : "All photos";
  folderListEl.appendChild(createFolderButton(rootLabel, basePrefix));

  for (const folder of folders) {
    folderListEl.appendChild(createFolderButton(displayFolderName(folder.name), folder.prefix));
  }

  folderEmptyEl.classList.toggle("hidden", folders.length > 0);
}

function createFolderButton(label, prefix) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "folder-chip";
  button.textContent = label;
  button.addEventListener("click", () => {
    prefixInput.value = prefix || "";
    loadPhotos(prefix || "");
  });
  return button;
}

function applySearch() {
  const query = searchInput.value.trim().toLowerCase();
  if (!query) {
    render(allItems);
    return;
  }

  const filtered = allItems.filter((item) => item.name.toLowerCase().includes(query));
  render(filtered);
}

function updateLoadMore() {
  const shouldShow = Boolean(nextToken) && !isLoadingMore;
  loadMoreBtn.classList.toggle("hidden", !shouldShow);
  if (loadHintEl) {
    loadHintEl.classList.toggle("hidden", !shouldShow);
    if (shouldShow) {
      loadHintEl.textContent = `Showing first ${PAGE_LIMIT}. Click Load more to fetch the next page.`;
    }
  }
}

function updateSlideshowButton() {
  if (!slideshowBtn) return;
  slideshowBtn.disabled = allItems.length === 0;
}

async function fetchJson(url) {
  const response = await fetch(url);
  let data = {};

  try {
    data = await response.json();
  } catch (error) {
    data = {};
  }

  if (!response.ok) {
    const missing = Array.isArray(data.missing) ? ` Missing: ${data.missing.join(", ")}.` : "";
    const message = data.error ? `${data.error}${missing}` : "Request failed.";
    const err = new Error(message);
    err.details = data.details;
    throw err;
  }

  return data;
}

async function loadFolders() {
  try {
    setStatus("Loading folders...");
    const data = await fetchJson("/api/folders");
    basePrefix = data.prefix || "";
    renderFolders(data.folders || []);
    setStatus("Folders loaded");
  } catch (error) {
    console.error(error);
    folderListEl.innerHTML = "";
    folderEmptyEl.classList.remove("hidden");
    folderEmptyEl.textContent = error.message || "Could not load folders.";
    setStatus("Error loading folders");
  }
}

async function loadPhotos(prefixOverride, options = {}) {
  const prefix = typeof prefixOverride === "string" ? prefixOverride : prefixInput.value.trim();
  const isAppend = Boolean(options.append);

  if (!isAppend) {
    nextToken = null;
    allItems = [];
    render([]);
  }

  setStatus(isAppend ? "Loading more photos..." : "Loading photos...");

  try {
    const tokenParam = isAppend && nextToken ? `&continuationToken=${encodeURIComponent(nextToken)}` : "";
    const data = await fetchJson(
      `/api/photos?prefix=${encodeURIComponent(prefix)}&limit=${PAGE_LIMIT}${tokenParam}`
    );

    allItems = isAppend ? [...allItems, ...(data.items || [])] : data.items || [];
    nextToken = data.nextToken || null;

    bucketNameEl.textContent = data.bucket || "—";
    activePrefixEl.textContent = formatPrefixLabel(data.prefix || "");
    photoCountEl.textContent = String(allItems.length);

    applySearch();

    if (nextToken && !isAppend) {
      const firstBatch = Math.min(PAGE_LIMIT, allItems.length);
      setStatus(
        `Loaded ${allItems.length} photos (showing first ${firstBatch}). Load more for next page.`
      );
    } else if (nextToken) {
      setStatus(`Loaded ${allItems.length} photos so far. Load more for next page.`);
    } else {
      setStatus(`Loaded ${allItems.length} photos`);
    }

    updateLoadMore();
    updateSlideshowButton();
  } catch (error) {
    console.error(error);
    setStatus("Error loading photos");
    grid.innerHTML = "";
    emptyStateEl.classList.remove("hidden");
    const detail = error.details ? ` (${error.details})` : "";
    emptyStateEl.textContent = `${error.message || "Could not load photos."}${detail}`;
    nextToken = null;
    updateLoadMore();
    updateSlideshowButton();
  }
}

async function loadMorePhotos() {
  if (!nextToken || isLoadingMore) return;
  isLoadingMore = true;
  loadMoreBtn.textContent = "Loading...";
  await loadPhotos(undefined, { append: true });
  loadMoreBtn.textContent = "Load more";
  isLoadingMore = false;
  updateLoadMore();
}

function openSlide(index) {
  if (!viewItems.length) return;
  slideIndex = Math.max(0, Math.min(index, viewItems.length - 1));
  updateSlide();
  slideshowEl.classList.remove("hidden");
}

function closeSlide() {
  stopPlayback();
  slideshowEl.classList.add("hidden");
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => undefined);
  }
}

function updateSlide() {
  const item = viewItems[slideIndex];
  if (!item) return;

  slideImageEl.src = item.viewUrl;
  slideTitleEl.textContent = item.name;
  slideCounterEl.textContent = `${slideIndex + 1} / ${viewItems.length}`;
  downloadSlideLink.href = item.downloadUrl;
  downloadSlideLink.download = item.name || "photo";
}

function nextSlide() {
  if (!viewItems.length) return;
  slideIndex = (slideIndex + 1) % viewItems.length;
  updateSlide();
}

function prevSlide() {
  if (!viewItems.length) return;
  slideIndex = (slideIndex - 1 + viewItems.length) % viewItems.length;
  updateSlide();
}

function startPlayback() {
  stopPlayback();
  slideTimer = setInterval(nextSlide, slideIntervalMs);
  playSlideBtn.textContent = "Pause";
}

function stopPlayback() {
  if (slideTimer) {
    clearInterval(slideTimer);
    slideTimer = null;
  }
  playSlideBtn.textContent = "Play";
}

function togglePlayback() {
  if (slideTimer) {
    stopPlayback();
  } else {
    startPlayback();
  }
}

function updateFullscreenLabel() {
  const isFullscreen = Boolean(document.fullscreenElement);
  fullscreenSlideBtn.textContent = isFullscreen ? "Exit Fullscreen" : "Fullscreen";
}

async function toggleFullscreen() {
  if (!document.fullscreenElement) {
    if (slideshowEl.requestFullscreen) {
      await slideshowEl.requestFullscreen();
    }
  } else {
    await document.exitFullscreen();
  }
  updateFullscreenLabel();
}

loadBtn.addEventListener("click", () => loadPhotos());
searchInput.addEventListener("input", applySearch);
refreshFoldersBtn.addEventListener("click", loadFolders);
loadMoreBtn.addEventListener("click", loadMorePhotos);
if (slideshowBtn) {
  slideshowBtn.addEventListener("click", () => {
    if (!allItems.length) return;
    openSlide(0);
    startPlayback();
  });
}

slideBackdrop.addEventListener("click", closeSlide);
closeSlideBtn.addEventListener("click", closeSlide);
prevSlideBtn.addEventListener("click", prevSlide);
nextSlideBtn.addEventListener("click", nextSlide);
playSlideBtn.addEventListener("click", togglePlayback);
fullscreenSlideBtn.addEventListener("click", () => {
  toggleFullscreen().catch(() => undefined);
});

if (slideSpeedSelect) {
  slideSpeedSelect.addEventListener("change", () => {
    slideIntervalMs = parseInt(slideSpeedSelect.value, 10) || 3000;
    if (slideTimer) startPlayback();
  });
}

document.addEventListener("fullscreenchange", updateFullscreenLabel);

window.addEventListener("keydown", (event) => {
  if (slideshowEl.classList.contains("hidden")) return;
  if (event.key === "Escape") closeSlide();
  if (event.key === "ArrowRight") nextSlide();
  if (event.key === "ArrowLeft") prevSlide();
  if (event.key.toLowerCase() === "f") {
    toggleFullscreen().catch(() => undefined);
  }
});

// Auto-load on first visit
loadFolders();
loadPhotos();
