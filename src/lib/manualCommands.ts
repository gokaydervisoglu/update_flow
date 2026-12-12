export type ManualSource = "apt" | "snap" | "winget" | "windows-update";

/** Bu kalıba uyan ad komuta olduğu gibi yazılır (komut satırı enjeksiyonu riski yok). */
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** bash'te tek tırnak: adın içindeki her tek tırnak `'\''` olur. */
function singleQuote(name: string): string {
  return `'${name.replace(/'/g, "'\\''")}'`;
}

/** PowerShell'de çift tırnak: adın içindeki her çift tırnak, geri tırnak + tırnak olur. */
function doubleQuote(name: string): string {
  return `"${name.replace(/"/g, '`"')}"`;
}

/** Paket adını kabuk için güvenli bir argüman yapar. */
function argument(source: ManualSource, name: string): string {
  if (SAFE_NAME.test(name)) return name;
  return source === "winget" ? doubleQuote(name) : singleQuote(name);
}

/**
 * Bölümün (`source`) işini terminalde elle yapan komut. `selection` boşsa
 * "tümü" komutu; doluysa komut yalnız seçilenleri kapsar — adlar seçildikleri
 * sırayla, aralarında bir boşlukla yan yana yazılır. `windows-update` için
 * seçim yok sayılır.
 *
 * Uygulama bu komutları hiçbir zaman çalıştırmaz; yalnız gösterir ve panoya
 * yazar. Komutlar bilinçli olarak tanıdık biçimdedir (uygulamanın kendi
 * çalıştırdığı `-y`'li komutlar gösterilmez).
 */
export function manualCommand(source: ManualSource, selection: readonly string[]): string {
  if (source === "windows-update") return "Start-Process ms-settings:windowsupdate";
  const names = selection.map((name) => argument(source, name)).join(" ");
  if (source === "apt") {
    return names
      ? `sudo apt-get update && sudo apt-get install --no-remove --no-install-recommends --only-upgrade -- ${names}`
      : "sudo apt-get update && sudo apt-get upgrade --no-remove --no-install-recommends --with-new-pkgs";
  }
  if (source === "snap") {
    return names ? `sudo snap refresh ${names}` : "sudo snap refresh";
  }
  return names ? `winget upgrade --id ${names} --exact` : "winget upgrade --all";
}
