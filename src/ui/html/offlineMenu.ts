import "./settings.css";
import { t } from "@/data/strings";
import {
  clearAssetCache,
  downloadAllChapters,
  formatMegabytes,
  getCacheSummary,
  type CacheSummary,
  type DownloadAllProgress,
} from "@/core/assetCache";

export interface OfflineMenu {
  dispose(): void;
}

/**
 * Renders the "Downloads & Cache" section inside the Welcome Screen Settings
 * dialog so players can pre-download all chapters or clear cached assets.
 */
export function mountOfflineMenu(container: HTMLElement): OfflineMenu {
  const section = document.createElement("section");
  section.className = "settings-offline";
  section.setAttribute("aria-labelledby", "settings-offline-title");
  container.append(section);

  let disposed = false;
  let downloading = false;
  let controller: AbortController | null = null;
  let summary: CacheSummary | null = null;
  let progress: DownloadAllProgress | null = null;
  let statusNote = "";
  let progressTrack: HTMLElement | null = null;
  let progressFill: HTMLElement | null = null;
  let progressLabel: HTMLElement | null = null;
  let lastProgressPaint = 0;

  const paintProgress = (next: DownloadAllProgress) => {
    if (!progressTrack || !progressFill || !progressLabel) return;
    const ratio = next.totalBytes > 0 ? next.loadedBytes / next.totalBytes : 0;
    const pct = Math.min(100, Math.round(ratio * 100));
    progressTrack.setAttribute("aria-valuenow", String(pct));
    progressFill.style.width = `${pct}%`;
    progressLabel.textContent = `${next.groupLabel} · ${formatMegabytes(next.loadedBytes)} / ${formatMegabytes(next.totalBytes)} (${pct}%)`;
  };

  const render = () => {
    if (disposed) return;

    progressTrack = null;
    progressFill = null;
    progressLabel = null;
    section.replaceChildren();
    const heading = document.createElement("h3");
    heading.className = "settings-heading";
    heading.id = "settings-offline-title";
    heading.textContent = t("cache.title");

    const note = document.createElement("p");
    note.className = "settings-note";
    if (summary && !summary.supported) {
      note.textContent = t("cache.unsupported");
      section.append(heading, note);
      return;
    }

    if (summary) {
      note.textContent = t("cache.summary", {
        cached: summary.cachedCount,
        total: summary.totalCount,
        cachedSize: formatMegabytes(summary.cachedBytes),
        totalSize: formatMegabytes(summary.totalBytes),
      });
    } else {
      note.textContent = t("cache.checking");
    }

    const actions = document.createElement("div");
    actions.className = "settings-offline-actions";

    const downloadBtn = document.createElement("button");
    downloadBtn.type = "button";
    downloadBtn.className = "ui-button ui-button-primary";
    const allCached = !!summary && summary.cachedCount >= summary.totalCount;
    downloadBtn.textContent = t(
      downloading ? "cache.cancel" : allCached ? "cache.allCached" : "cache.downloadAll",
    );
    downloadBtn.disabled = !summary || (!downloading && allCached);

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "ui-button";
    clearBtn.textContent = t("cache.clear");
    clearBtn.disabled = !summary || downloading || summary.cachedCount === 0;

    actions.append(downloadBtn, clearBtn);
    section.append(heading, note, actions);

    if (downloading && progress) {
      const progressWrap = document.createElement("div");
      progressWrap.className = "settings-offline-progress";
      const track = document.createElement("div");
      track.className = "story-progress";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      const fill = document.createElement("div");
      fill.className = "story-progress-fill";
      track.appendChild(fill);

      const label = document.createElement("p");
      label.className = "settings-note";
      progressTrack = track;
      progressFill = fill;
      progressLabel = label;
      paintProgress(progress);
      progressWrap.append(track, label);
      section.append(progressWrap);
    } else if (statusNote) {
      const msg = document.createElement("p");
      msg.className = "settings-note";
      msg.textContent = statusNote;
      section.append(msg);
    }

    if (summary) {
      const list = document.createElement("ul");
      list.className = "settings-offline-list";
      for (const group of summary.groups) {
        const li = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = group.label;
        const state = document.createElement("span");
        state.className = "settings-offline-state";
        state.textContent =
          group.cachedCount >= group.totalCount
            ? t("cache.packCached", { size: formatMegabytes(group.totalBytes) })
            : group.cachedCount > 0
              ? `${group.cachedCount}/${group.totalCount} · ${formatMegabytes(group.cachedBytes)} / ${formatMegabytes(group.totalBytes)}`
              : formatMegabytes(group.totalBytes);
        li.append(name, state);
        list.append(li);
      }
      section.append(list);
    }

    downloadBtn.addEventListener("click", () => {
      if (downloading) {
        controller?.abort();
        return;
      }
      downloading = true;
      statusNote = "";
      controller = new AbortController();
      progress = {
        groupLabel: t("cache.starting"),
        loadedBytes: summary?.cachedBytes ?? 0,
        totalBytes: summary?.totalBytes ?? 0,
        completedFiles: summary?.cachedCount ?? 0,
        totalFiles: summary?.totalCount ?? 0,
      };
      lastProgressPaint = 0;
      render();
      void downloadAllChapters((next) => {
        const fileAdvanced = !progress || next.completedFiles !== progress.completedFiles;
        progress = next;
        const now = performance.now();
        if (!fileAdvanced && next.loadedBytes < next.totalBytes && now - lastProgressPaint < 80) {
          return;
        }
        lastProgressPaint = now;
        paintProgress(next);
      }, controller.signal)
        .then(() => {
          statusNote = t("cache.done");
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") {
            statusNote = t("cache.paused");
          } else {
            statusNote = t("cache.failed");
          }
        })
        .finally(() => {
          downloading = false;
          controller = null;
          progress = null;
          void refresh();
        });
    });

    clearBtn.addEventListener("click", () => {
      statusNote = "";
      void clearAssetCache().then(() => {
        statusNote = t("cache.cleared");
        return refresh();
      });
    });
  };

  const refresh = async () => {
    summary = await getCacheSummary();
    render();
  };

  render();
  void refresh();

  return {
    dispose() {
      disposed = true;
      controller?.abort();
      controller = null;
    },
  };
}
