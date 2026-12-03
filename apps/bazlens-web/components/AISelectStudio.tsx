"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";

type Point = { x: number; y: number };
type Selection = {
  x: number;
  y: number;
  width: number;
  height: number;
  paths: Point[][];
};
const EMPTY: Selection = { x: 0, y: 0, width: 0, height: 0, paths: [] };
const ACTIONS = [
  ["remove-object", "Remove object"],
  ["remove-person", "Remove person"],
  ["remove-background", "Remove background"],
  ["replace-background", "Replace background"],
  ["remove-reflection", "Remove reflection"],
  ["remove-shadow", "Remove shadow"],
  ["generative-fill", "Generative fill"],
];

export default function AISelectStudio({ file }: { file: File | null }) {
const __bzEffectGuard0=useSyncGuard();

  const canvas = useRef<HTMLCanvasElement>(null),
    source = useRef<HTMLImageElement | null>(null),
    drag = useRef<Point | null>(null),
    request = useRef<AbortController | null>(null),
    generation = useRef(0),
    sourceGeneration = useRef(0),
    mounted = useRef(true);
  const [selection, setSelection] = useState<Selection>(EMPTY),
    [tool, setTool] = useState<"rectangle" | "brush">("rectangle"),
    [brush, setBrush] = useState(30),
    [working, setWorking] = useState<File | null>(file),
    [action, setAction] = useState("remove-object"),
    [prompt, setPrompt] = useState(""),
    [connected, setConnected] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [imageReady, setImageReady] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [history, setHistory] = useState<File[]>([]),
    [position, setPosition] = useState(0),
    [before, setBefore] = useState(false);

  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    mounted.current = true;
    const controller = new AbortController();
    void fetch("/api/edit", { cache: "no-store", signal: controller.signal })
      .then((response) => response.json())
      .then((data) => ((value:Parameters<typeof setConnected>[0])=>__bzEffectCurrent0()?setConnected(value):undefined)(data.configured === true))
      .catch(() => ((value:Parameters<typeof setConnected>[0])=>__bzEffectCurrent0()?setConnected(value):undefined)(false));
    return () => {
      mounted.current = false;
      generation.current++;
      request.current?.abort();
      controller.abort();
    };
  }, [],["records"],{...({baseUrl:'',key:'file-records'}),onAccessLost:()=>{__bzEffectGuard0();setConnected(false);setImageReady(false);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice("");setHistory([]);setPosition(0);setBefore(false);}});
  useEffect(() => {
    generation.current++;
    request.current?.abort();
    request.current = null;
    setBusy(false);
    source.current = null;
    setImageReady(false);
    drag.current = null;
    setWorking(file);
    setHistory(file ? [file] : []);
    setPosition(0);
    setSelection(EMPTY);
    setError("");
    setNotice("");
    setConfirmed(false);
    setBefore(false);
  }, [file]);
  useEffect(() => {
    const value = before ? file : working,
      version = ++sourceGeneration.current;
    source.current = null;
    setImageReady(false);
    drag.current = null;
    if (!value) return;
    let cancelled = false;
    const url = URL.createObjectURL(value),
      image = new Image();
    image.onload = () => {
      if (cancelled || version !== sourceGeneration.current) return;
      if (
        image.naturalWidth * image.naturalHeight > 24_000_000 ||
        !image.naturalWidth ||
        !image.naturalHeight
      ) {
        setError("Choose an image with at most 24 million pixels.");
        return;
      }
      source.current = image;
      setImageReady(true);
      draw();
    };
    image.onerror = () => {
      if (!cancelled) {
        source.current = null;
        setImageReady(false);
        setError("Could not decode this image. The original is preserved.");
      }
    };
    image.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [working, before, file]);
  useEffect(() => {
    draw();
  }, [selection, brush]);

  function draw() {
    const image = source.current,
      element = canvas.current;
    if (!image || !element) return;
    element.width = image.naturalWidth;
    element.height = image.naturalHeight;
    const context = element.getContext("2d");
    if (!context) return;
    context.drawImage(image, 0, 0);
    context.strokeStyle = "#68e5d5";
    context.fillStyle = "rgba(104,229,213,.22)";
    context.lineWidth = Math.max(2, image.naturalWidth / 500);
    if (selection.width) {
      context.fillRect(
        selection.x,
        selection.y,
        selection.width,
        selection.height,
      );
      context.strokeRect(
        selection.x,
        selection.y,
        selection.width,
        selection.height,
      );
    }
    context.lineWidth = brush;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "rgba(104,229,213,.6)";
    for (const points of selection.paths) {
      context.beginPath();
      points.forEach((point, index) =>
        index
          ? context.lineTo(point.x, point.y)
          : context.moveTo(point.x, point.y),
      );
      if (points.length === 1) context.lineTo(points[0].x + 0.01, points[0].y);
      context.stroke();
    }
  }
  function point(event: PointerEvent<HTMLCanvasElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(
          event.currentTarget.width,
          ((event.clientX - box.left) / box.width) * event.currentTarget.width,
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          event.currentTarget.height,
          ((event.clientY - box.top) / box.height) * event.currentTarget.height,
        ),
      ),
    };
  }
  function begin(event: PointerEvent<HTMLCanvasElement>) {
    if (before || busy || !imageReady || !source.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const start = point(event);
    drag.current = start;
    setConfirmed(false);
    setNotice("");
    if (tool === "brush")
      setSelection((previous) => ({
        ...previous,
        paths: [...previous.paths, [start]],
      }));
    else setSelection({ ...EMPTY, x: start.x, y: start.y });
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current || busy || before) return;
    const current = point(event),
      start = drag.current;
    if (tool === "brush")
      setSelection((previous) => ({
        ...previous,
        paths: previous.paths.map((path, index) =>
          index === previous.paths.length - 1 ? [...path, current] : path,
        ),
      }));
    else
      setSelection({
        ...EMPTY,
        x: Math.min(start.x, current.x),
        y: Math.min(start.y, current.y),
        width: Math.abs(current.x - start.x),
        height: Math.abs(current.y - start.y),
      });
  }
  async function blobFor(
    mask = false,
    image = source.current,
    chosen = selection,
    size = brush,
  ) {
    if (!image) throw Error("Wait for your image to finish loading.");
    const element = document.createElement("canvas");
    element.width = image.naturalWidth;
    element.height = image.naturalHeight;
    const context = element.getContext("2d");
    if (!context) throw Error("Canvas is unavailable.");
    if (!mask) context.drawImage(image, 0, 0);
    else {
      context.fillStyle = "black";
      context.fillRect(0, 0, element.width, element.height);
      context.fillStyle = "white";
      context.fillRect(chosen.x, chosen.y, chosen.width, chosen.height);
      context.strokeStyle = "white";
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = size;
      for (const path of chosen.paths) {
        context.beginPath();
        path.forEach((value, index) =>
          index
            ? context.lineTo(value.x, value.y)
            : context.moveTo(value.x, value.y),
        );
        if (path.length === 1) context.lineTo(path[0].x + 0.01, path[0].y);
        context.stroke();
      }
    }
    return new Promise<Blob>((resolve, reject) =>
      element.toBlob(
        (value) =>
          value ? resolve(value) : reject(Error("Image export failed.")),
        "image/png",
      ),
    );
  }
  const selected =
    (selection.width >= 1 && selection.height >= 1) ||
    selection.paths.some((path) => path.length > 0);
  const locked = busy || before || !imageReady;
  async function apply() {
    if (!selected || !working || !confirmed || locked || !source.current || request.current)
      return;
    const requestId = ++generation.current,
      version = sourceGeneration.current,
      snapshot = source.current,
      chosen = {
        ...selection,
        paths: selection.paths.map((path) =>
          path.map((point) => ({ ...point })),
        ),
      },
      size = brush;
    const versions = history.slice(0, position + 1),
      controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const [image, mask] = await Promise.all([
        blobFor(false, snapshot, chosen, size),
        blobFor(true, snapshot, chosen, size),
      ]);
      if (generation.current !== requestId || !mounted.current) return;
      const body = new FormData();
      body.append("image", image, "selected-source.png");
      body.append("mask", mask, "selection.png");
      body.append("operation", action);
      body.append("prompt", prompt);
      body.append("confirmed", "true");
      const response = await fetch("/api/edit", {
        method: "POST",
        credentials: "same-origin",
        body,
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json();
        throw Error(data.message || "Could not edit image.");
      }
      const output = await response.blob();
      if (
        !["image/png", "image/webp"].includes(output.type) ||
        output.size > 16_000_000
      )
        throw Error(
          "The editing service returned an unsupported image. Your original is preserved.",
        );
      const decoded = await createImageBitmap(output);
      try {
        if (
          decoded.width !== snapshot.naturalWidth ||
          decoded.height !== snapshot.naturalHeight ||
          decoded.width * decoded.height > 24_000_000
        )
          throw Error(
            "The editing service returned different image dimensions. Your original is preserved.",
          );
      } finally {
        decoded.close();
      }
      if (
        generation.current !== requestId ||
        sourceGeneration.current !== version ||
        !mounted.current
      )
        return;
      const next = new File(
          [output],
          output.type === "image/webp"
            ? "bazaara-edited.webp"
            : "bazaara-edited.png",
          { type: output.type },
        ),
        nextVersions = [...versions, next];
      setHistory(nextVersions);
      setPosition(nextVersions.length - 1);
      setWorking(next);
      setSelection(EMPTY);
      setConfirmed(false);
      setNotice("AI edit applied. Review the result before exporting.");
    } catch (caught) {
      if (
        generation.current === requestId &&
        mounted.current &&
        !controller.signal.aborted
      )
        setError(
          caught instanceof Error ? caught.message : "Image editing failed.",
        );
    } finally {
      if (generation.current === requestId && mounted.current) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function download(value: Blob, name: string) {
    const url = URL.createObjectURL(value),
      link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportImage() {
    if (locked) return;
    try {
      download(await blobFor(), "bazaara-image.png");
    } catch (caught) {
      setError(String(caught));
    }
  }
  async function exportSelection() {
    const image = source.current;
    if (!image || !selected || locked) return;
    const points = selection.paths.flat(),
      x = selection.width
        ? selection.x
        : Math.max(0, Math.min(...points.map((point) => point.x)) - brush / 2),
      y = selection.height
        ? selection.y
        : Math.max(0, Math.min(...points.map((point) => point.y)) - brush / 2),
      width =
        selection.width ||
        Math.max(...points.map((point) => point.x)) + brush / 2 - x,
      height =
        selection.height ||
        Math.max(...points.map((point) => point.y)) + brush / 2 - y;
    const element = document.createElement("canvas");
    element.width = Math.min(image.naturalWidth - x, Math.ceil(width));
    element.height = Math.min(image.naturalHeight - y, Math.ceil(height));
    const context = element.getContext("2d");
    if (!context || element.width < 1 || element.height < 1) return;
    context.drawImage(
      image,
      x,
      y,
      element.width,
      element.height,
      0,
      0,
      element.width,
      element.height,
    );
    element.toBlob((blob) => {
      if (blob) download(blob, "bazaara-selection.png");
    }, "image/png");
    setNotice(
      "Selection exported locally. Background removal requires the configured image service.",
    );
  }
  function version(index: number) {
    if (busy || index < 0 || index >= history.length) return;
    setPosition(index);
    setWorking(history[index]);
    setSelection(EMPTY);
    setConfirmed(false);
    setBefore(false);
  }
  function rectangle(field: "x" | "y" | "width" | "height", value: number) {
    const image = source.current;
    if (!image || locked || !Number.isFinite(value)) return;
    setSelection((previous) => {
      const next = {
        ...previous,
        [field]: Math.max(0, Math.round(value)),
        paths: [],
      };
      next.x = Math.min(next.x, image.naturalWidth - 1);
      next.y = Math.min(next.y, image.naturalHeight - 1);
      next.width = Math.min(next.width, image.naturalWidth - next.x);
      next.height = Math.min(next.height, image.naturalHeight - next.y);
      return next;
    });
    setConfirmed(false);
  }
  return (
    <section
      className="bz17-select"
      aria-label="AI Select Everywhere"
      aria-busy={busy}
    >
      <header>
        <div>
          <small>BAZLENZ · AI SELECT</small>
          <h1>Choose what changes.</h1>
          <p>
            Circle a detail with the brush or draw a rectangle. Keep the
            original, refine your selection, and review every edit.
          </p>
        </div>
        <span>
          {connected
            ? "Editing service configured"
            : "Local selection · AI service required"}
        </span>
      </header>
      {error && (
        <p role="alert" className="bz17-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!file ? (
        <div className="bz17-select-empty">
          <h2>Your image, your choice.</h2>
          <p>
            Upload or capture an image in Explore, then return to AI Select.
          </p>
        </div>
      ) : (
        <>
          <div className="bz17-select-tools">
            <button
              disabled={locked}
              aria-pressed={tool === "rectangle"}
              onClick={() => setTool("rectangle")}
            >
              ▣ Rectangle
            </button>
            <button
              disabled={locked}
              aria-pressed={tool === "brush"}
              onClick={() => setTool("brush")}
            >
              ◌ Brush
            </button>
            <label>
              Brush size{" "}
              <input
                disabled={locked}
                type="range"
                min="4"
                max="200"
                value={brush}
                onChange={(event) => {
                  setBrush(Number(event.target.value));
                  setConfirmed(false);
                }}
              />
            </label>
            <button
              disabled={locked}
              onClick={() => {
                setSelection(EMPTY);
                setConfirmed(false);
              }}
            >
              Clear selection
            </button>
            <button
              disabled={position === 0 || busy || !imageReady}
              onClick={() => version(position - 1)}
            >
              Undo
            </button>
            <button
              disabled={position >= history.length - 1 || busy || !imageReady}
              onClick={() => version(position + 1)}
            >
              Redo
            </button>
            <button
              disabled={busy || !imageReady}
              aria-pressed={before}
              onClick={() => {
                setBefore(!before);
                setConfirmed(false);
              }}
            >
              View {before ? "after" : "before"}
            </button>
          </div>
          <div className="bz17-select-layout">
            <div className="bz17-select-canvas">
              {!imageReady && <p role="status">Loading your image…</p>}
              <canvas
                ref={canvas}
                aria-label="Draw a selection on your image"
                onPointerDown={begin}
                onPointerMove={move}
                onPointerUp={() => {
                  drag.current = null;
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
              />
              <p>
                <button
                  disabled={locked}
                  onClick={() => {
                    const image = source.current;
                    if (image) {
                      setSelection({
                        x: 0,
                        y: 0,
                        width: image.naturalWidth,
                        height: image.naturalHeight,
                        paths: [],
                      });
                      setConfirmed(false);
                    }
                  }}
                >
                  Select full image
                </button>
                . Pointer selections remain local until you apply an edit.
              </p>
              <details>
                <summary>Choose rectangle with keyboard</summary>
                <div className="bz17-rectangle-fields">
                  {(["x", "y", "width", "height"] as const).map((field) => (
                    <label key={field}>
                      {field === "x"
                        ? "Left"
                        : field === "y"
                          ? "Top"
                          : field === "width"
                            ? "Width"
                            : "Height"}{" "}
                      in pixels
                      <input
                        type="number"
                        min="0"
                        step="1"
                        disabled={locked}
                        value={Math.round(selection[field])}
                        onChange={(event) =>
                          rectangle(field, Number(event.target.value))
                        }
                      />
                    </label>
                  ))}
                </div>
              </details>
            </div>
            <aside>
              <h2>What would you like to do?</h2>
              <label>
                AI action
                <select
                  disabled={locked}
                  value={action}
                  onChange={(event) => {
                    setAction(event.target.value);
                    setConfirmed(false);
                  }}
                >
                  {ACTIONS.map(([id, label]) => (
                    <option value={id} key={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Describe the result
                <textarea
                  disabled={locked}
                  maxLength={1000}
                  value={prompt}
                  onChange={(event) => {
                    setPrompt(event.target.value);
                    setConfirmed(false);
                  }}
                  placeholder="Optional instruction for the selected area"
                />
              </label>
              <label className="bz17-consent">
                <input
                  disabled={locked}
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                Send this image and selection to the configured editing service
                for this action.
              </label>
              <button
                className="bz17-primary"
                disabled={!connected || !selected || !confirmed || locked}
                onClick={() => void apply()}
              >
                {busy ? "Applying your edit…" : "Apply AI edit"}
              </button>
              <button
                disabled={!selected || locked}
                onClick={() => void exportSelection()}
              >
                Export selection / sticker crop
              </button>
              <button disabled={locked} onClick={() => void exportImage()}>
                Export reviewed image
              </button>
              <button
                disabled={position === 0 || busy || !imageReady}
                onClick={() => version(0)}
              >
                Restore original
              </button>
              <p>
                Video cleanup requires a tracking and reconstruction provider.
                No changes are generated when an editing service is unavailable.
              </p>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
