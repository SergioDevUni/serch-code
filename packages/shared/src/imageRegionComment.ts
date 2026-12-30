export type ImageRegionSource = {
  readonly threadId: string;
  readonly messageId: string;
  readonly attachmentId: string;
};
export type PixelRect = { x: number; y: number; width: number; height: number };
export type ImageRegion = ImageRegionSource &
  PixelRect & {
    readonly imageWidth: number;
    readonly imageHeight: number;
  };

export function imageRegionLabel({ x, y, width, height }: PixelRect) {
  return `(${x}, ${y}) · ${width} × ${height} px`;
}

function valid(region: ImageRegion) {
  const { x, y, width, height, imageWidth, imageHeight } = region;
  return (
    [region.threadId, region.messageId, region.attachmentId].every(
      (id) => id.length > 0 && id.length <= 256 && id.isWellFormed() && !/\p{Cc}/u.test(id),
    ) &&
    [x, y, width, height, imageWidth, imageHeight].every(Number.isSafeInteger) &&
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= imageWidth &&
    y + height <= imageHeight &&
    imageWidth <= 1_000_000 &&
    imageHeight <= 1_000_000
  );
}

export function formatImageRegion(region: ImageRegion) {
  if (!valid(region)) throw new RangeError("Invalid image region");
  const ids = [region.threadId, region.messageId, region.attachmentId]
    .map((id) => encodeURIComponent(id).replaceAll("-", "%2D"))
    .join("/");
  return `${imageRegionLabel(region)} <!--serch-region:v1/${ids}/${region.imageWidth}x${region.imageHeight}-->`;
}

export function replaceImageRegions(text: string, render: (region: ImageRegion) => string) {
  if (!text.includes("<!--serch-region:v1/")) return text;
  return text.replace(
    /\((\d{1,7}), (\d{1,7})\) · (\d{1,7}) × (\d{1,7}) px <!--serch-region:v1\/([^/\s<>]{1,3072})\/([^/\s<>]{1,3072})\/([^/\s<>]{1,3072})\/(\d{1,7})x(\d{1,7})-->/g,
    (
      match: string,
      x: string,
      y: string,
      w: string,
      h: string,
      thread: string,
      message: string,
      attachment: string,
      iw: string,
      ih: string,
    ) => {
      let source: ImageRegionSource;
      try {
        source = {
          threadId: decodeURIComponent(thread),
          messageId: decodeURIComponent(message),
          attachmentId: decodeURIComponent(attachment),
        };
      } catch {
        return match;
      }
      const region = {
        ...source,
        x: Number(x),
        y: Number(y),
        width: Number(w),
        height: Number(h),
        imageWidth: Number(iw),
        imageHeight: Number(ih),
      };
      return valid(region) && formatImageRegion(region) === match ? render(region) : match;
    },
  );
}

export function resolveRegionImage<T extends { id: string; type: string }>(
  region: ImageRegion,
  threadId: string,
  messages: readonly { id: string; attachments?: readonly T[] | undefined }[],
) {
  if (threadId !== region.threadId || !valid(region)) return null;
  const matches = messages.filter((m) => m.id === region.messageId);
  if (matches.length !== 1) return null;
  const images = matches[0]?.attachments?.filter((a) => a.id === region.attachmentId);
  return images?.length === 1 && images[0]?.type === "image" ? images[0] : null;
}

export function pixelPoint(
  x: number,
  y: number,
  box: { left: number; top: number; width: number; height: number },
  size: { width: number; height: number },
) {
  const project = (v: number, span: number, full: number) =>
    Math.max(0, Math.min(full, Math.round((v / Math.max(1, span)) * full)));
  return {
    x: project(x - box.left, box.width, size.width),
    y: project(y - box.top, box.height, size.height),
  };
}
