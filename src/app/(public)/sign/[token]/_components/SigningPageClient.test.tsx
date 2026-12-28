// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SigningPageClient } from "./SigningPageClient";

const { sign } = vi.hoisted(() => ({ sign: vi.fn() }));
vi.mock("./signContract", () => ({ signContractAction: sign }));

let host: HTMLDivElement;
let root: Root;
const submit = () =>
  host.querySelector<HTMLButtonElement>("#sign-document-btn")!;

function enter(id: string, value: string) {
  const field = host.querySelector<HTMLInputElement>(id);
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set?.call(field, value);
  field?.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(async () => {
  sign.mockReset();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        private callback: (entries: { isIntersecting: boolean }[]) => void,
      ) {}
      observe() {
        this.callback([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(() =>
    root.render(
      <SigningPageClient
        contractId="contract"
        token="token"
        title="Terms"
        sanitizedHtml="<p>Terms</p>"
        signerEmail="client@example.com"
        emailSuffix=".com"
        org={{ name: "Agency", logoUrl: null }}
      />,
    ),
  );
  await act(() => enter("#email-ending", ".com"));
  await act(() =>
    [...host.querySelectorAll("button")]
      .find((button) => button.textContent?.trim() === "Confirm email")
      ?.click(),
  );
  await act(() => {
    enter("#signer-name", "Client Name");
    host.querySelector<HTMLInputElement>("#agree-checkbox")?.click();
  });
});

afterEach(async () => {
  await act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the canvas across mode switches", async () => {
  const draw = () =>
    host.querySelector<HTMLButtonElement>("#signature-tab-draw")?.click();
  await act(draw);
  const canvas = host.querySelector("canvas");
  expect(canvas).toBeTruthy();
  await act(() =>
    host.querySelector<HTMLButtonElement>("#signature-tab-type")?.click(),
  );
  await act(draw);
  expect(host.querySelector("canvas")).toBe(canvas);
});

it("rejects invisible canvas pixels even after a drawing gesture", async () => {
  await act(() =>
    host.querySelector<HTMLButtonElement>("#signature-tab-draw")?.click(),
  );
  const canvas = host.querySelector("canvas")!;
  const context = {
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 0]) }),
  };
  vi.spyOn(canvas, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(canvas, "toDataURL").mockReturnValue("data:image/png;base64,blank");
  canvas.setPointerCapture = vi.fn();
  await act(() => {
    canvas.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true, clientX: 10 }),
    );
    canvas.dispatchEvent(
      new MouseEvent("pointermove", { bubbles: true, clientX: 20 }),
    );
  });
  await act(() => submit().click());
  expect(sign).not.toHaveBeenCalled();
});

it("still submits a typed signature", async () => {
  await act(() => submit().click());
  expect(sign).toHaveBeenCalledWith(
    expect.objectContaining({
      tabMode: "type",
      signerName: "Client Name",
      signatureDataUrl: undefined,
    }),
  );
});
