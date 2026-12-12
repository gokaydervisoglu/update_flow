import { describe, expect, it } from "vitest";
import { manualCommand } from "./manualCommands";

describe("manualCommand", () => {
  it("apt: seçim yokken tümü, seçim olunca yalnız seçilenler", () => {
    expect(manualCommand("apt", [])).toBe("sudo apt-get update && sudo apt-get upgrade --no-remove --no-install-recommends --with-new-pkgs");
    expect(manualCommand("apt", ["curl", "vim"])).toBe(
      "sudo apt-get update && sudo apt-get install --no-remove --no-install-recommends --only-upgrade -- curl vim",
    );
  });

  it("snap: seçim yokken tümü, seçim olunca yalnız seçilenler", () => {
    expect(manualCommand("snap", [])).toBe("sudo snap refresh");
    expect(manualCommand("snap", ["firefox"])).toBe("sudo snap refresh firefox");
  });

  it("winget: seçim yokken tümü, seçim olunca tek paket", () => {
    expect(manualCommand("winget", [])).toBe("winget upgrade --all");
    expect(manualCommand("winget", ["Git.Git"])).toBe("winget upgrade --id Git.Git --exact");
  });

  it("seçim sırası korunur; adlar aralarında bir boşlukla yan yana yazılır", () => {
    expect(manualCommand("apt", ["zsh", "curl", "vim"])).toBe(
      "sudo apt-get update && sudo apt-get install --no-remove --no-install-recommends --only-upgrade -- zsh curl vim",
    );
    expect(manualCommand("snap", ["b", "a"])).toBe("sudo snap refresh b a");
  });

  it("windows-update seçimi yok sayar; komut hep aynıdır", () => {
    expect(manualCommand("windows-update", [])).toBe("Start-Process ms-settings:windowsupdate");
    expect(manualCommand("windows-update", ["KB5001"])).toBe("Start-Process ms-settings:windowsupdate");
  });

  it("güvenli olmayan ad Linux kaynaklarında (bash) tek tırnakla yazılır", () => {
    expect(manualCommand("apt", ["curl; rm -rf /"])).toBe(
      "sudo apt-get update && sudo apt-get install --no-remove --no-install-recommends --only-upgrade -- 'curl; rm -rf /'",
    );
    // Adın içindeki tek tırnak '\'' biçiminde kaçılır.
    expect(manualCommand("snap", ["it's"])).toBe("sudo snap refresh 'it'\\''s'");
  });

  it("güvenli olmayan ad winget'te (PowerShell) çift tırnakla yazılır", () => {
    expect(manualCommand("winget", ["Bad Name"])).toBe('winget upgrade --id "Bad Name" --exact');
    expect(manualCommand("winget", ['He said "hi"'])).toBe(
      'winget upgrade --id "He said `"hi`"" --exact',
    );
  });
});
