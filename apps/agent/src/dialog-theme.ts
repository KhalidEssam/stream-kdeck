export const dialogStyle = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font: 14px/1.5 "Segoe UI", sans-serif; padding: 24px; background: #0d0d13; color: #f5f4fc; }
  header { display: flex; gap: 8px; align-items: center; margin-bottom: 20px; font-weight: 700; font-size: 18px; }
  h1 { font-size: 24px; line-height: 1.2; margin-bottom: 8px; letter-spacing: -.5px; }
  p { color: #c4c3d1; margin-bottom: 16px; }
  button, input { border-radius: 8px; color: inherit; min-height: 44px; padding: 10px 12px; }
  input { background: #16161f; border: 1px solid #737185; min-width: 0; width: 100%; font: 14px ui-monospace, Consolas, monospace; }
  input::placeholder { color: #abaaba; }
  button { border: none; font: inherit; font-weight: 600; cursor: pointer; background: #6546de; }
  button:hover { background: #5638c8; }
  button:disabled { cursor: wait; opacity: .7; }
  :focus-visible { outline: 2px solid #b4a2ff; outline-offset: 2px; }
  .full { width: 100%; margin-top: 16px; }
`;

export const dialogBrand = (port?: number) => `<header>
  <svg width="24" height="24" viewBox="0 0 34 32" aria-hidden="true">
    <path fill="#f5f4fc" d="M1 2H10V30H1Z"/>
    <path fill="#b4a2ff" d="M13 13 23 2H34L21 16 34 30H23L13 19Z"/>
  </svg>KDeck
  ${port === undefined ? '' : `<span class="port">Agent running · Port ${port}</span>`}
</header>`;
