import { describe, expect, it } from "vitest";
import { localIconSrc, nvidiaFriendlyVersion } from "./api";

describe("nvidiaFriendlyVersion", () => {
  it("WDDM sürümünü bilinen biçime çevirir", () => {
    expect(nvidiaFriendlyVersion("32.0.15.6094")).toBe("560.94");
  });

  it("kısa sürüm dizisi için null döner", () => {
    expect(nvidiaFriendlyVersion("1.2")).toBeNull();
  });
});

describe("localIconSrc", () => {
  it("boş yol için null döner", () => {
    expect(localIconSrc("")).toBeNull();
  });

  it("Tauri ortamı yoksa (jsdom) null döner", () => {
    expect(localIconSrc("/usr/share/icons/foo.png")).toBeNull();
  });
});
