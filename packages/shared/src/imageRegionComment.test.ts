import { expect, it } from "vite-plus/test";
import {
  formatImageRegion,
  imageRegionLabel,
  replaceImageRegions,
  resolveRegionImage,
  pixelPoint,
} from "./imageRegionComment.ts";
const region = {
  threadId: "chat-1",
  messageId: "msg/1",
  attachmentId: "β",
  imageWidth: 420,
  imageHeight: 250,
  x: 38,
  y: 38,
  width: 223,
  height: 61,
};
it("keeps an exact pixel reference across reloads, resize and zoom", () => {
  const value = formatImageRegion(region);
  expect(value.startsWith("(38, 38) · 223 × 61 px")).toBe(true);
  expect(
    replaceImageRegions(JSON.parse(JSON.stringify(value)), (decoded) => {
      expect(decoded).toEqual(region);
      return imageRegionLabel(decoded);
    }),
  ).toBe("(38, 38) · 223 × 61 px");
  for (const scale of [0.5, 1, 3])
    expect(
      pixelPoint(
        38 * scale + 10,
        38 * scale + 20,
        { left: 10, top: 20, width: 420 * scale, height: 250 * scale },
        { width: 420, height: 250 },
      ),
    ).toEqual({ x: 38, y: 38 });
});
it("rejects stale, ambiguous and unauthorized matches, even with identical names", () => {
  const image = { id: "β", name: "photo.png", type: "image" };
  const msg = { id: region.messageId, attachments: [{ ...image, id: "a" }, image] };
  const resolve = (messages: (typeof msg)[]) =>
    resolveRegionImage(region, region.threadId, messages);
  expect(resolve([msg])).toBe(image);
  expect(resolveRegionImage(region, "other", [msg])).toBeNull();
  expect(resolve([msg, msg])).toBeNull();
  expect(resolve([{ ...msg, attachments: [image, image] }])).toBeNull();
  expect(resolve([])).toBeNull();
  expect(resolve([{ ...msg, id: "stale" }])).toBeNull();
});
it("leaves unrelated coordinates and damaged markers alone", () => {
  const value = formatImageRegion(region);
  for (const invalid of [
    imageRegionLabel(region),
    value.replace("223", "401"),
    value.replace("v1", "v2"),
    value.replace("38", "-5"),
    value.replace("msg", "%"),
    value.replace("msg", "\ud800"),
    value.replace("61", "0"),
  ]) {
    expect(replaceImageRegions(invalid, () => "bad")).toBe(invalid);
  }
});
