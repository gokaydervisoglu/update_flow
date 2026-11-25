import { useEffect } from "react";

/**
 * `active` iken belgede basılan Esc, `onClose`'u çağırır. Diyalogların ve
 * açılır menülerin ortak kapatma kısayolu (D5.6). Dinleyici temizlikte kaldırılır.
 * Erken dönüşü olan bileşenlerde kancayı return'den önce çağır.
 */
export function useEscape(active: boolean, onClose: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, onClose]);
}
