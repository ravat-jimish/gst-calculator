"use client";

import { palette } from "@/lib/palette";

import {
  Canvas,
  FabricObject,
  FabricText,
  FixedLayout,
  Group,
  LayoutManager,
  Rect,
} from "fabric";
import { useEffect, useEffectEvent, useRef } from "react";
import type { barcodeEncoding } from "./barcode-encoding";

export type LabelObject = {
  id: string;
  kind: "barcode" | "text" | "border";
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  size: number;
};

type Props = {
  width: number;
  height: number;
  objects: LabelObject[];
  encoding: ReturnType<typeof barcodeEncoding>;
  code: string;
  showCode: boolean;
  editable?: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
  onChange: (id: string, change: Partial<LabelObject>) => void;
};

const origin = { originX: "left", originY: "top" } as const;

function createObject(
  object: LabelObject,
  encoding: Props["encoding"],
  code: string,
  showCode: boolean,
) {
  const { width, height, color, size, kind } = object;
  const isBarcode = kind === "barcode";
  const background = new Rect({
    ...origin,
    width,
    height,
    strokeWidth: 0,
    fill: isBarcode ? palette.white : "transparent",
  });
  const group = new Group([background], {
    ...origin,
    left: 0,
    top: 0,
    layoutManager: new LayoutManager(new FixedLayout()),
    clipPath: new Rect({
      width,
      height,
      originX: "center",
      originY: "center",
      strokeWidth: 0,
    }),
    borderColor: palette.jade,
    cornerColor: palette.white,
    cornerStrokeColor: palette.jade,
    cornerStyle: "rect",
    transparentCorners: false,
    cornerSize: 7,
    touchCornerSize: 22,
    lockRotation: true,
    lockScalingFlip: true,
  });
  group.setControlsVisibility({
    mtr: false,
    ml: false,
    mt: false,
    mr: false,
    mb: false,
  });
  if (kind === "border")
    group.add(
      new Rect({
        ...origin,
        width: Math.max(0, width - 0.4),
        height: Math.max(0, height - 0.4),
        stroke: color,
        strokeWidth: 0.4,
        fill: "transparent",
      }),
    );
  if (isBarcode && encoding) {
    const barHeight = Math.max(0, height - (showCode ? size + 1 : 0));
    group.add(
      ...encoding.bars.map(
        (bar) =>
          new Rect({
            ...origin,
            left: (bar.x * width) / encoding.modules,
            width: (bar.width * width) / encoding.modules,
            height: barHeight,
            fill: palette.black,
            strokeWidth: 0,
          }),
      ),
    );
  }
  const text = isBarcode
    ? encoding
      ? showCode
        ? code
        : ""
      : "Enter a valid barcode"
    : object.text;
  if (kind !== "border" && text) {
    const fontSize = isBarcode && !encoding ? 2.5 : size;
    group.add(
      new FabricText(text, {
        ...origin,
        fontFamily: "sans-serif",
        fontSize,
        left: isBarcode ? width / 2 : 0,
        originX: isBarcode ? "center" : "left",
        top: isBarcode
          ? encoding
            ? height - fontSize - 0.5
            : (height - fontSize) / 2
          : 0,
        fill: isBarcode
          ? encoding
            ? palette.black
            : palette.secondaryInk
          : color,
      }),
    );
  }
  return group.set({ left: object.x, top: object.y });
}

export function BarcodeCanvas({
  width,
  height,
  objects,
  encoding,
  code,
  showCode,
  selectedId,
  onSelect,
  onChange,
  editable = true,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<Canvas | null>(null);
  const nodes = useRef(new Map<string, FabricObject>());
  const syncing = useRef(false);
  const select = useEffectEvent((target?: FabricObject) => {
    if (syncing.current) return;
    onSelect([...nodes.current].find(([, node]) => node === target)?.[0] ?? "");
  });
  const modified = useEffectEvent((target: FabricObject) => {
    const id = [...nodes.current].find(([, node]) => node === target)?.[0];
    const original = objects.find((object) => object.id === id);
    if (!original) return;
    const round = (value: number) => Math.round(value * 10) / 10;
    const nextWidth = Math.min(
      width,
      Math.max(0.5, round(target.width * target.scaleX)),
    );
    const nextHeight = Math.min(
      height,
      Math.max(0.5, round(target.height * target.scaleY)),
    );
    onChange(original.id, {
      width: nextWidth,
      height: nextHeight,
      x: Math.min(width - nextWidth, Math.max(0, round(target.left))),
      y: Math.min(height - nextHeight, Math.max(0, round(target.top))),
      size:
        original.kind === "border"
          ? original.size
          : Math.max(
              0.5,
              round((original.size * nextHeight) / original.height),
            ),
    });
  });
  const resize = useEffectEvent((instance: Canvas, available: number) => {
    if (available <= 0) return;
    const scale = Math.min(available / width, 512 / width, 272 / height);
    instance.setDimensions({
      width: Math.ceil(width * scale),
      height: Math.ceil(height * scale),
    });
    instance.setZoom(scale);
    instance.requestRenderAll();
  });

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    // A fresh element lets Fabric dispose its wrapper safely during React remounts.
    const mount = document.createElement("div");
    const element = document.createElement("canvas");
    element.setAttribute("aria-label", "Editable barcode label canvas");
    mount.append(element);
    container.append(mount);
    const instance = new Canvas(element, {
      backgroundColor: palette.white,
      selection: false,
      preserveObjectStacking: true,
      uniformScaling: true,
      uniScaleKey: null,
      allowTouchScrolling: false,
    });
    canvas.current = instance;
    const observer = new ResizeObserver(([entry]) =>
      resize(instance, entry.contentRect.width),
    );
    observer.observe(container);
    instance.on("selection:created", ({ selected }) => select(selected[0]));
    instance.on("selection:updated", ({ selected }) => select(selected[0]));
    instance.on("selection:cleared", () => select());
    instance.on("object:modified", ({ target }) => modified(target));
    return () => {
      observer.disconnect();
      canvas.current = null;
      void instance.dispose().finally(() => mount.remove());
    };
  }, []);

  const synchronizeSelection = useEffectEvent(() => {
    const instance = canvas.current;
    if (!instance) return;
    const wanted = editable ? nodes.current.get(selectedId) : undefined;
    if (wanted === instance.getActiveObject()) return;
    syncing.current = true;
    if (wanted) instance.setActiveObject(wanted);
    else instance.discardActiveObject();
    syncing.current = false;
    instance.requestRenderAll();
  });

  useEffect(() => {
    const instance = canvas.current;
    if (!instance) return;
    syncing.current = true;
    instance.discardActiveObject();
    instance.remove(...instance.getObjects());
    nodes.current.clear();
    const ordered = [
      ...objects.filter(({ kind }) => kind === "border"),
      ...objects.filter(({ kind }) => kind !== "border"),
    ];
    for (const object of ordered) {
      if (
        ![object.width, object.height, object.x, object.y, object.size].every(
          Number.isFinite,
        ) ||
        object.width <= 0 ||
        object.height <= 0 ||
        object.size <= 0
      )
        continue;
      const shape = createObject(object, encoding, code, showCode).set({
        selectable: editable,
        evented: editable,
      });
      nodes.current.set(object.id, shape);
      instance.add(shape);
    }
    syncing.current = false;
    synchronizeSelection();
    resize(instance, host.current?.clientWidth ?? 0);
  }, [width, height, objects, encoding, code, showCode, editable]);

  useEffect(() => synchronizeSelection(), [selectedId]);

  return <div className="barcode-fabric-host" ref={host} />;
}
