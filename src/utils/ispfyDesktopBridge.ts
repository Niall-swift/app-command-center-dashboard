export const ISPFY_OFFICIAL_WEB_URL = 'https://avltelecom.ispfycloud.com.br:8443/';

export type IspfyDockPlacement = 'right' | 'center';

let dockedWindowRef: Window | null = null;

export function isAvlDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.avlDesktop?.isDesktop);
}

export function supportsNativeWebviewTag(): boolean {
  return typeof window !== 'undefined' && Boolean(window.avlDesktop?.supportsWebviewTag);
}

/**
 * Fallback para navegador comum (fora do AVL Control Desktop):
 * abre/reutiliza janela lateral para evitar o erro de cross-origin do Vue do ISPFY.
 */
export function openIspfyDockedWindow(
  placement: IspfyDockPlacement = 'right',
  url = ISPFY_OFFICIAL_WEB_URL
): boolean {
  try {
    if (dockedWindowRef && !dockedWindowRef.closed) {
      dockedWindowRef.focus();
      return true;
    }

    const availW = window.screen?.availWidth || 1366;
    const availH = window.screen?.availHeight || 768;
    const width =
      placement === 'center'
        ? Math.max(920, Math.round(availW * 0.82))
        : Math.max(760, Math.round(availW * 0.56));
    const height = Math.max(620, Math.round(availH * 0.92));
    const left =
      placement === 'center'
        ? Math.max(0, Math.round((availW - width) / 2))
        : Math.max(0, availW - width);
    const top = Math.max(0, Math.round((availH - height) / 2));

    const win = window.open(
      url,
      'avl_ispfy_dock',
      `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (win) {
      dockedWindowRef = win;
      win.focus();
      return true;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    return false;
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
    return false;
  }
}
