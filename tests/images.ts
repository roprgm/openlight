import type { Page } from "@playwright/test";
import { expect, expectNear, expectPixels } from "./fixtures";

/** Read actual exported or downloaded pixels, independently of the renderer; `points` adds samples at those pixels. */
export async function readImage(
  page: Page,
  bytes?: Uint8Array,
  points?: readonly (readonly [number, number])[],
) {
  return page.evaluate(
    async ([bytes, points]) => {
      const file = bytes
        ? new Blob([new Uint8Array(bytes)])
        : await window.openlight.exportImage();
      const image = await createImageBitmap(file);
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Cannot read image pixels.");
      context.drawImage(image, 0, 0);
      image.close();
      return {
        size: [canvas.width, canvas.height],
        center: [
          ...context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1)
            .data,
        ],
        corner: [...context.getImageData(10, 10, 1, 1).data],
        samples: points?.map(([x, y]) => [
          ...context.getImageData(x, y, 1, 1).data,
        ]),
      };
    },
    [bytes ? [...bytes] : null, points] as const,
  );
}

type ImageReadout = Awaited<ReturnType<typeof readImage>>;

export function expectSameImage(actual: ImageReadout, expected: ImageReadout) {
  expect(actual.size).toEqual(expected.size);
  expectNear(actual.center, expected.center, 1);
  expectNear(actual.corner, expected.corner, 1);
  if (expected.samples) expectPixels(actual.samples, expected.samples, 1);
}

/** Sample the displayed canvas, including preview-only overlays; `offset` moves the sampled pixel from the center. */
export async function readPreview(page: Page, offset = [0, 0]) {
  const bytes = await page
    .getByRole("region", { name: "Image canvas" })
    .locator("canvas")
    .screenshot();
  return page.evaluate(
    async ([bytes, offset]) => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Cannot read preview pixels.");
      context.drawImage(image, 0, 0);
      image.close();
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let red = 0;
      let blue = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 0) {
          red++;
        }
        if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 255) {
          blue++;
        }
      }
      return {
        center: [
          ...context.getImageData(
            canvas.width / 2 + offset[0],
            canvas.height / 2 + offset[1],
            1,
            1,
          ).data,
        ],
        red,
        blue,
      };
    },
    [[...bytes], offset] as const,
  );
}

/** Mean red over green across a small square of the displayed canvas, `offset` from its center, as the mask overlay tints it. */
export async function redness(
  page: Page,
  offset: readonly [number, number] = [0, 0],
) {
  const bytes = await page
    .getByRole("region", { name: "Image canvas" })
    .locator("canvas")
    .screenshot();
  return page.evaluate(
    async ([bytes, [x, y]]) => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)]));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Cannot read preview pixels.");
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(
        image.width / 2 + x - 10,
        image.height / 2 + y - 10,
        21,
        21,
      );
      image.close();
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] - data[i + 1];
      return sum / (data.length / 4);
    },
    [[...bytes], offset] as const,
  );
}

export async function readPixel(page: Page, point: { x: number; y: number }) {
  const bytes = await page.screenshot({
    clip: { ...point, width: 1, height: 1 },
  });
  return (await readImage(page, bytes)).center;
}
