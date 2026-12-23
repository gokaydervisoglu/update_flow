import { useEffect, useRef } from "react";

/**
 * Açık katmanların Esc yığını (LIFO). Aynı anda birden fazla panel/menü açıksa
 * tek bir Esc basışı yalnızca en son açılan (en üstteki) katmanı kapatır.
 */
const escapeStack: Array<() => void> = [];

function handleDocumentKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape" || escapeStack.length === 0) return;
  const top = escapeStack[escapeStack.length - 1];
  top();
}

/**
 * `active` iken belgede basılan Esc, `onClose`'u çağırır. Diyalogların ve
 * açılır menülerin ortak kapatma kısayolu (D5.6). Dinleyici temizlikte kaldırılır.
 * Erken dönüşü olan bileşenlerde kancayı return'den önce çağır.
 */
export function useEscape(active: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const handler = () => onCloseRef.current();
    if (escapeStack.length === 0) {
      document.addEventListener("keydown", handleDocumentKeyDown);
    }
    escapeStack.push(handler);
    return () => {
      const idx = escapeStack.lastIndexOf(handler);
      if (idx !== -1) escapeStack.splice(idx, 1);
      if (escapeStack.length === 0) {
        document.removeEventListener("keydown", handleDocumentKeyDown);
      }
    };
  }, [active]);
}
