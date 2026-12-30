"use client";

import { palette } from "@/lib/palette";
import { documentName } from "@/lib/document-name";
import { todayInIndia } from "@/lib/period";

import { Download, Paintbrush, Search } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import {
  barcodeEncoding,
  barcodeFormats,
  type BarcodeFormat,
} from "./barcode-encoding";
import { BarcodeCanvas, type LabelObject } from "./barcode-canvas";
import { saveItemBarcode } from "./barcode-actions";
import { authorizeExport } from "@/features/business-team/export-actions";
import { permits } from "@/features/business-team/permissions";
import { useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";

const barcode: LabelObject = {
  id: "barcode",
  kind: "barcode",
  text: "",
  x: 2,
  y: 8,
  width: 46,
  height: 16,
  color: palette.black,
  size: 2.8,
};
const title: LabelObject = {
  ...barcode,
  id: "title",
  kind: "text",
  text: "Item name",
  y: 2,
  height: 5,
  size: 3,
};
const initialPrint = {
  width: 50,
  height: 30,
  paperWidth: 210,
  paperHeight: 297,
  margin: 5,
  gap: 2,
  copies: 1,
};
const formats = {
  CODE128: "Code 128 (internal)",
  EAN13: "EAN-13",
  UPC: "UPC-A",
};

function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 500,
  step = 0.1,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        value={Number.isNaN(value) ? "" : value}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </label>
  );
}

export function BarcodeDesigner({ businessName }: { businessName: string }) {
  const { items, commit, workspaceSelection, access } = useLedger();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [itemSearchOpen, setItemSearchOpen] = useState(false);
  const [activeItemIndex, setActiveItemIndex] = useState(-1);
  const itemOptionsId = useId();
  const [itemId, setItemId] = useState("");
  const [code, setCode] = useState("");
  const [format, setFormat] = useState<BarcodeFormat>("CODE128");
  const [objects, setObjects] = useState([title, barcode]);
  const [selectedId, setSelectedId] = useState(barcode.id);
  const businessId = workspaceSelection?.businessId;
  const businessAccess = businessId ? access[businessId] : undefined;
  const can = (action: string) =>
    !businessAccess || permits(businessAccess, "barcode." + action);
  const [print, setPrint] = useState(initialPrint);
  const [pending, setPending] = useState<"save" | "print">();
  const [showCode, setShowCode] = useState(true);
  const [preview, setPreview] = useState<"single" | "sheet">("single");
  const [paintOpen, setPaintOpen] = useState(false);
  const [paperPreset, setPaperPreset] = useState<
    "a4" | "letter" | "single" | "custom"
  >("a4");
  const [previewPage, setPreviewPage] = useState(0);
  const artworkId = useId();
  const canvas = useRef<SVGSVGElement>(null);

  const itemQuery = query.trim().toLowerCase();
  const suggestedItems = [...items.values()]
    .filter(
      (item) =>
        !itemQuery ||
        [item.name, item.sku, item.barcode].some((value) =>
          value?.toLowerCase().includes(itemQuery),
        ),
    )
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .slice(0, 5);
  const itemOptionsOpen = itemSearchOpen && !pending && !itemId;
  const selected = objects.find((object) => object.id === selectedId);
  const normalizedCode = code.trim();
  const encoding = useMemo(
    () => barcodeEncoding(normalizedCode, format),
    [normalizedCode, format],
  );
  const expectedDigits = format === "EAN13" ? 13 : format === "UPC" ? 12 : 0;
  let barcodeError: string | undefined;
  if (normalizedCode && !encoding) {
    if (!expectedDigits)
      barcodeError = "Use letters, digits, or punctuation without spaces.";
    else if (!/^\d+$/.test(normalizedCode))
      barcodeError = `${formats[format]} accepts digits only.`;
    else if (normalizedCode.length !== expectedDigits) {
      barcodeError = `${formats[format]} requires ${expectedDigits} digits. You entered ${normalizedCode.length}.`;
    } else
      barcodeError =
        "The check digit doesn’t match. Check the full number printed on the product.";
  }
  const { width, height, paperWidth, paperHeight, copies, margin, gap } = print;
  const validDimensions =
    [width, height, paperWidth, paperHeight].every(
      (value) => value >= 5 && value <= 500,
    ) &&
    margin >= 0 &&
    margin <= 250 &&
    gap >= 0 &&
    gap <= 250;
  const columns = validDimensions
    ? Math.max(
        0,
        Math.floor((paperWidth - 2 * margin + gap + 1e-8) / (width + gap)),
      )
    : 0;
  const rows = validDimensions
    ? Math.max(
        0,
        Math.floor((paperHeight - 2 * margin + gap + 1e-8) / (height + gap)),
      )
    : 0;
  const capacity = columns * rows;
  const validCopies = Number.isInteger(copies) && copies >= 1 && copies <= 500;
  const pageCount = capacity && validCopies ? Math.ceil(copies / capacity) : 0;
  const page = Math.min(previewPage, Math.max(0, pageCount - 1));
  const labelPosition = (index: number) => ({
    x: margin + (index % columns) * (width + gap),
    y: margin + Math.floor(index / columns) * (height + gap),
  });
  const clipped = objects.some(
    (object) =>
      ![object.x, object.y, object.width, object.height, object.size].every(
        Number.isFinite,
      ) ||
      object.x < 0 ||
      object.y < 0 ||
      object.width <= 0 ||
      object.height <= 0 ||
      object.size <= 0 ||
      object.x + object.width > width + 1e-8 ||
      object.y + object.height > height + 1e-8,
  );
  const barcodeBox = objects.find(({ kind }) => kind === "barcode")!;
  const narrow = encoding && barcodeBox.width / encoding.modules < 0.25;
  const short = barcodeBox.height - (showCode ? barcodeBox.size + 1 : 0) < 5;
  const issue = !encoding
    ? "Enter a valid barcode to print."
    : !capacity
      ? "The label does not fit on the selected paper."
      : !validCopies
        ? "Enter between 1 and 500 copies."
        : clipped
          ? "Move or resize objects so they fit inside the label."
          : narrow || short
            ? "Enlarge the barcode before printing."
            : null;

  function chooseItem(id: string) {
    const item = items.get(id);
    if (!item) return;
    setItemId(id);
    setQuery(item.name);
    setItemSearchOpen(false);
    setActiveItemIndex(-1);
    setCode(item?.barcode ?? "");
    const savedFormat = item?.barcodeFormat as BarcodeFormat;
    setFormat(barcodeFormats.includes(savedFormat) ? savedFormat : "CODE128");
    setObjects((current) =>
      current.map((object) =>
        object.id === title.id
          ? { ...object, text: item?.name ?? title.text }
          : object,
      ),
    );
  }

  function updateObject(id: string, change: Partial<LabelObject>) {
    if (!can("design")) return;
    setObjects((current) =>
      current.map((object) =>
        object.id === id ? { ...object, ...change } : object,
      ),
    );
  }

  function addObject(kind: "text" | "border", text = "Label text") {
    if (objects.length >= 20 || !can("design")) return;
    const id = crypto.randomUUID();
    setObjects((current) => [
      ...current,
      {
        ...title,
        id,
        kind,
        text,
        width: Math.max(1, Math.min(30, width - 4)),
        height: kind === "border" ? Math.max(1, Math.min(20, height - 4)) : 5,
      },
    ]);
    setSelectedId(id);
  }

  async function save() {
    if (!itemId || !encoding || pending || !can("save")) return;
    setPending("save");
    try {
      const result = await saveItemBarcode(
        itemId,
        normalizedCode,
        format,
        workspaceSelection?.businessId,
      );
      if (typeof result === "string") return toast(result, "error");
      commit({ kind: "item", value: result });
      setCode(result.barcode ?? "");
      toast("Barcode saved.");
    } catch {
      toast("Could not save the barcode. Try again.", "error");
    } finally {
      setPending(undefined);
    }
  }

  async function download() {
    if (issue || !canvas.current || pending) return;
    setPending("print");
    if (!businessId) {
      toast("Select a business first.", "error");
      setPending(undefined);
      return;
    }
    {
      const error = await authorizeExport(
        businessId,
        "barcode.download",
        copies,
      ).catch(() => "Could not authorize the export. Try again.");
      if (error) {
        toast(error, "error");
        setPending(undefined);
        return;
      }
    }
    const artwork = canvas.current.cloneNode(true) as SVGSVGElement;
    const resolution = Math.min(12, 3200 / Math.max(width, height));
    artwork.setAttribute("width", String(Math.ceil(width * resolution)));
    artwork.setAttribute("height", String(Math.ceil(height * resolution)));
    artwork.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const url = URL.createObjectURL(
      new Blob([artwork.outerHTML], { type: "image/svg+xml;charset=utf-8" }),
    );
    try {
      const [{ jsPDF }, image] = await Promise.all([
        import("jspdf"),
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = url;
        }),
      ]);
      const raster = document.createElement("canvas");
      raster.width = image.width;
      raster.height = image.height;
      const context = raster.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.drawImage(image, 0, 0);
      const pdf = new jsPDF({
        unit: "mm",
        format: [paperWidth, paperHeight],
        orientation: paperWidth > paperHeight ? "landscape" : "portrait",
        compress: true,
      });
      for (let index = 0; index < copies; index++) {
        const position = index % capacity;
        if (index && !position)
          pdf.addPage(
            [paperWidth, paperHeight],
            paperWidth > paperHeight ? "landscape" : "portrait",
          );
        const { x, y } = labelPosition(position);
        pdf.addImage(raster, "PNG", x, y, width, height, "stock-label", "FAST");
      }
      const item = items.get(itemId);
      const date = todayInIndia();
      pdf.save(
        documentName(
          businessName,
          "BARCODE-LABELS",
          date,
          date,
          item?.sku || item?.name || normalizedCode,
        ) + ".pdf",
      );
    } catch {
      toast("Could not prepare the label PDF. Try again.", "error");
    } finally {
      URL.revokeObjectURL(url);
      setPending(undefined);
    }
  }

  const renderArtwork = () => (
    <>
      <rect width={width} height={height} fill={palette.white} />
      {[
        ...objects.filter(({ kind }) => kind === "border"),
        ...objects.filter(({ kind }) => kind !== "border"),
      ].map((object) => {
        const isBarcode = object.kind === "barcode";
        const text = isBarcode
          ? showCode && encoding
            ? normalizedCode
            : ""
          : object.text;
        return (
          <svg
            key={object.id}
            x={object.x}
            y={object.y}
            width={Math.max(0, object.width)}
            height={Math.max(0, object.height)}
            overflow="hidden"
          >
            {object.kind === "border" && (
              <rect
                x={0.2}
                y={0.2}
                width={Math.max(0, object.width - 0.4)}
                height={Math.max(0, object.height - 0.4)}
                stroke={object.color}
                strokeWidth={0.4}
                fill="none"
              />
            )}
            {isBarcode && encoding && (
              <>
                <rect width="100%" height="100%" fill={palette.white} />
                {encoding.bars.map((bar) => (
                  <rect
                    key={bar.x}
                    x={(bar.x * object.width) / encoding.modules}
                    width={(bar.width * object.width) / encoding.modules}
                    height={Math.max(
                      0,
                      object.height - (showCode ? object.size + 1 : 0),
                    )}
                    fill={palette.black}
                  />
                ))}
              </>
            )}
            {object.kind !== "border" && text && (
              <text
                x={isBarcode ? object.width / 2 : 0}
                y={isBarcode ? object.height - 0.4 : object.size}
                textAnchor={isBarcode ? "middle" : "start"}
                fontFamily="sans-serif"
                fontSize={object.size}
                fill={isBarcode ? palette.black : object.color}
              >
                {text}
              </text>
            )}
          </svg>
        );
      })}
    </>
  );

  return (
    <div className="barcode-workspace">
      <section className="panel stack barcode-manage-panel">
        <h2>Manage barcodes</h2>
        <div className="barcode-manage-fields">
          <div className="barcode-item-search">
            <label className="invoice-index-search">
              <span className="visually-hidden">Search inventory items</span>
              <Search aria-hidden />
              <input
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={itemOptionsOpen}
                aria-controls={itemOptionsId}
                aria-activedescendant={
                  itemOptionsOpen && suggestedItems[activeItemIndex]
                    ? `${itemOptionsId}-${activeItemIndex}`
                    : undefined
                }
                autoComplete="off"
                placeholder="Search by name, SKU, or barcode"
                value={query}
                disabled={!!pending}
                onFocus={() => setItemSearchOpen(true)}
                onBlur={() => {
                  setItemSearchOpen(false);
                  setActiveItemIndex(-1);
                }}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setItemId("");
                  setItemSearchOpen(true);
                  setActiveItemIndex(-1);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setItemSearchOpen(false);
                    setActiveItemIndex(-1);
                  } else if (
                    !itemId &&
                    (event.key === "ArrowDown" || event.key === "ArrowUp") &&
                    suggestedItems.length
                  ) {
                    event.preventDefault();
                    setItemSearchOpen(true);
                    setActiveItemIndex((index) =>
                      event.key === "ArrowDown"
                        ? Math.min(index + 1, suggestedItems.length - 1)
                        : index <= 0
                          ? suggestedItems.length - 1
                          : index - 1,
                    );
                  } else if (event.key === "Enter" && itemOptionsOpen) {
                    const match =
                      suggestedItems[activeItemIndex] ??
                      (suggestedItems.length === 1
                        ? suggestedItems[0]
                        : undefined);
                    if (match) {
                      event.preventDefault();
                      chooseItem(match.id);
                    }
                  }
                }}
              />
            </label>
            <div className="barcode-item-results" hidden={!itemOptionsOpen}>
              <ul
                id={itemOptionsId}
                role="listbox"
                aria-label="Matching inventory items"
              >
                {suggestedItems.map((item, index) => (
                  <li
                    key={item.id}
                    id={`${itemOptionsId}-${index}`}
                    role="option"
                    aria-selected={index === activeItemIndex}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => chooseItem(item.id)}
                  >
                    <span>{item.name}</span>
                    {(item.sku || item.barcode) && (
                      <small className="muted">
                        {[item.sku, item.barcode].filter(Boolean).join(" · ")}
                      </small>
                    )}
                  </li>
                ))}
              </ul>
              {!suggestedItems.length && (
                <p className="muted" role="status">
                  {items.size
                    ? "No matching items."
                    : "No items in inventory yet."}
                </p>
              )}
            </div>
          </div>
          <label>
            Format
            <select
              value={format}
              disabled={!!pending || !can("edit")}
              onChange={(event) =>
                setFormat(event.target.value as BarcodeFormat)
              }
            >
              {barcodeFormats.map((value) => (
                <option key={value} value={value}>
                  {formats[value]}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label htmlFor="barcode-value">Barcode</label>
            <div className="barcode-entry-row">
              <input
                id="barcode-value"
                value={code}
                maxLength={48}
                disabled={!!pending || !can("edit")}
                onChange={(event) => setCode(event.target.value)}
                inputMode={expectedDigits ? "numeric" : "text"}
                aria-invalid={!!barcodeError}
                aria-describedby={
                  barcodeError ? "barcode-input-error" : undefined
                }
              />
              {format === "CODE128" && (
                <button
                  type="button"
                  className="secondary"
                  disabled={!!pending || !can("generate")}
                  onClick={() => {
                    setCode(
                      "I-" +
                        crypto
                          .randomUUID()
                          .replace(/-/g, "")
                          .slice(0, 12)
                          .toUpperCase(),
                    );
                  }}
                >
                  Generate
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="builder-party-actions">
          <button
            type="button"
            disabled={!itemId || !encoding || !!pending || !can("save")}
            onClick={() => void save()}
          >
            {pending === "save" ? "Saving…" : "Save barcode"}
          </button>
        </div>
        {barcodeError && (
          <p
            id="barcode-input-error"
            className="error barcode-feedback"
            role="status"
          >
            {barcodeError}
          </p>
        )}
        {format !== "CODE128" && !barcodeError && !code.trim() && (
          <p className="muted">
            Use all {expectedDigits} digits printed on the product.
          </p>
        )}
      </section>

      <section className="panel stack barcode-design-panel">
        <h2>Label designer</h2>
        <div className="barcode-preview-actions">
          <div
            className="barcode-segmented"
            role="group"
            aria-label="Preview mode"
          >
            <button
              type="button"
              className="secondary"
              aria-pressed={preview === "single"}
              onClick={() => setPreview("single")}
            >
              Single label
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={preview === "sheet"}
              disabled={!can("preview")}
              onClick={() => setPreview("sheet")}
            >
              Print preview
            </button>
          </div>
          <button
            type="button"
            className="icon-button secondary"
            aria-pressed={can("design") && paintOpen && preview === "single"}
            disabled={!can("design")}
            aria-label="Paint tools"
            title="Paint tools"
            onClick={() => {
              setPreview("single");
              setPaintOpen(preview === "sheet" || !paintOpen);
            }}
          >
            <Paintbrush aria-hidden />
          </button>
        </div>
        {paintOpen && preview === "single" && (
          <div className="builder-party-actions barcode-paint-tools">
            <button
              type="button"
              className="secondary"
              disabled={objects.length >= 20}
              onClick={() => addObject("text")}
            >
              Add text
            </button>
            <button
              type="button"
              className="secondary"
              disabled={objects.length >= 20}
              onClick={() => addObject("border")}
            >
              Add border
            </button>
            <button
              type="button"
              className="secondary"
              disabled={objects.length >= 20 || !itemId}
              onClick={() =>
                addObject(
                  "text",
                  items.get(itemId)?.sku || items.get(itemId)?.name,
                )
              }
            >
              Add item text
            </button>
          </div>
        )}
        <div className="barcode-editor">
          {width >= 5 && height >= 5 && width <= 500 && height <= 500 && (
            <div hidden>
              <svg
                ref={canvas}
                viewBox={`0 0 ${width} ${height}`}
                aria-hidden="true"
              >
                {renderArtwork()}
              </svg>
            </div>
          )}
          {preview === "single" && (
            <div className="barcode-preview barcode-label-stage">
              {width >= 5 && height >= 5 && width <= 500 && height <= 500 && (
                <BarcodeCanvas
                  width={width}
                  height={height}
                  objects={objects}
                  encoding={encoding}
                  code={normalizedCode}
                  selectedId={selectedId}
                  showCode={showCode}
                  editable={can("design")}
                  onSelect={setSelectedId}
                  onChange={updateObject}
                />
              )}
            </div>
          )}
          {preview === "sheet" && (
            <div className="stack barcode-print-preview">
              <div className="barcode-preview barcode-paper-stage">
                {pageCount && !issue ? (
                  <svg
                    className="barcode-artwork barcode-sheet"
                    viewBox={`0 0 ${paperWidth} ${paperHeight}`}
                    style={{
                      width: `min(100%, ${Math.min(384, (400 * paperWidth) / paperHeight)}px)`,
                    }}
                    role="img"
                    aria-label={`Print preview, page ${page + 1} of ${pageCount}`}
                  >
                    <defs>
                      <svg
                        id={artworkId}
                        width={width}
                        height={height}
                        viewBox={`0 0 ${width} ${height}`}
                      >
                        {renderArtwork()}
                      </svg>
                    </defs>
                    <rect
                      width={paperWidth}
                      height={paperHeight}
                      fill={palette.white}
                    />
                    {Array.from(
                      { length: Math.min(capacity, copies - page * capacity) },
                      (_, index) => {
                        const { x, y } = labelPosition(index);
                        return (
                          <use
                            href={`#${artworkId}`}
                            key={index}
                            x={x}
                            y={y}
                            width={width}
                            height={height}
                          />
                        );
                      },
                    )}
                  </svg>
                ) : (
                  <p className="muted">{issue}</p>
                )}
              </div>
              {!!pageCount && !issue && (
                <p className="barcode-sheet-caption">
                  {paperWidth} × {paperHeight} mm
                </p>
              )}
              {pageCount > 1 && !issue && (
                <div
                  className="barcode-pagination"
                  aria-label="Print preview pages"
                >
                  <button
                    type="button"
                    className="secondary"
                    disabled={page === 0}
                    onClick={() => setPreviewPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span aria-live="polite">
                    Page {page + 1} of {pageCount}
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    disabled={page + 1 >= pageCount}
                    onClick={() => setPreviewPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
          {preview === "single" && can("design") && (
            <div className="stack barcode-object-controls">
              <label>
                Selected object
                <select
                  value={selectedId}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  <option value="">Select an object</option>
                  {objects.map((object, index) => (
                    <option value={object.id} key={object.id}>
                      {object.kind === "barcode"
                        ? "Barcode"
                        : object.kind === "border"
                          ? `Border ${index + 1}`
                          : object.text || `Text ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <>
                  {selected.kind === "text" && (
                    <label>
                      Text
                      <input
                        value={selected.text}
                        maxLength={120}
                        onChange={(event) =>
                          updateObject(selected.id, {
                            text: event.target.value,
                          })
                        }
                      />
                    </label>
                  )}
                  {selected.kind === "barcode" && (
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={showCode}
                        onChange={(event) => setShowCode(event.target.checked)}
                      />{" "}
                      Show barcode number
                    </label>
                  )}
                  <div className="barcode-fields">
                    {(
                      [
                        ["x", "Left (mm)"],
                        ["y", "Top (mm)"],
                        ["width", "Width (mm)"],
                        ["height", "Height (mm)"],
                      ] as const
                    ).map(([key, label]) => (
                      <NumberField
                        key={key}
                        label={label}
                        value={selected[key]}
                        onChange={(value) =>
                          updateObject(selected.id, { [key]: value })
                        }
                      />
                    ))}
                    {selected.kind !== "border" && (
                      <NumberField
                        label="Text size (mm)"
                        value={selected.size}
                        min={0.5}
                        max={50}
                        onChange={(size) => updateObject(selected.id, { size })}
                      />
                    )}
                    {selected.kind !== "barcode" && (
                      <label>
                        Colour
                        <input
                          type="color"
                          value={selected.color}
                          onChange={(event) =>
                            updateObject(selected.id, {
                              color: event.target.value,
                            })
                          }
                        />
                      </label>
                    )}
                  </div>
                  {selected.kind !== "barcode" && (
                    <div>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          setObjects((current) =>
                            current.filter(
                              (object) => object.id !== selected.id,
                            ),
                          );
                          setSelectedId(barcode.id);
                        }}
                      >
                        Remove object
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </section>
      <section className="panel stack barcode-print-panel">
        <h2>Print settings</h2>
        <div className="barcode-segmented" role="group" aria-label="Paper size">
          <button
            type="button"
            className="secondary"
            aria-pressed={paperPreset === "a4"}
            disabled={!can("print_settings.edit")}
            onClick={() => {
              setPaperPreset("a4");
              setPreviewPage(0);
              setPrint({
                ...print,
                paperWidth: 210,
                paperHeight: 297,
                margin: 5,
              });
            }}
          >
            A4
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={paperPreset === "letter"}
            disabled={!can("print_settings.edit")}
            onClick={() => {
              setPaperPreset("letter");
              setPreviewPage(0);
              setPrint({
                ...print,
                paperWidth: 215.9,
                paperHeight: 279.4,
                margin: 5,
              });
            }}
          >
            Letter
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={paperPreset === "single"}
            disabled={!can("print_settings.edit")}
            onClick={() => {
              setPaperPreset("single");
              setPreviewPage(0);
              setPrint({
                ...print,
                paperWidth: width,
                paperHeight: height,
                margin: 0,
                gap: 0,
              });
            }}
          >
            One label per page
          </button>
        </div>
        <div className="barcode-fields">
          {(
            [
              ["width", "Label width (mm)"],
              ["height", "Label height (mm)"],
              ["paperWidth", "Paper width (mm)"],
              ["paperHeight", "Paper height (mm)"],
              ["margin", "Page margin (mm)"],
              ["gap", "Label gap (mm)"],
              ["copies", "Copies"],
            ] as const
          ).map(([key, label]) => (
            <NumberField
              key={key}
              label={label}
              value={print[key]}
              disabled={!can("print_settings.edit")}
              min={
                key === "copies" ? 1 : key === "margin" || key === "gap" ? 0 : 5
              }
              step={key === "copies" ? 1 : 0.1}
              onChange={(value) => {
                setPreviewPage(0);
                const single = paperPreset === "single";
                if (
                  key === "paperWidth" ||
                  key === "paperHeight" ||
                  key === "margin" ||
                  key === "gap"
                )
                  setPaperPreset("custom");
                setPrint({
                  ...print,
                  [key]: value,
                  ...(single && key === "width" ? { paperWidth: value } : {}),
                  ...(single && key === "height" ? { paperHeight: value } : {}),
                });
              }}
            />
          ))}
        </div>
        {capacity > 0 && (
          <p className="muted barcode-print-note">
            {validCopies
              ? `${pageCount} ${pageCount === 1 ? "page" : "pages"}. `
              : ""}
            Print at 100% scale.
          </p>
        )}
        {issue && (
          <p className="muted barcode-feedback" role="status">
            {issue}
          </p>
        )}
        <div className="barcode-print-actions">
          <button
            type="button"
            className="button-with-icon"
            disabled={
              !!issue ||
              !!pending ||
              (!!businessAccess && !permits(businessAccess, "barcode.download"))
            }
            onClick={() => void download()}
          >
            <Download aria-hidden />{" "}
            {pending === "print" ? "Preparing PDF…" : "Download PDF"}
          </button>
        </div>
      </section>
    </div>
  );
}
