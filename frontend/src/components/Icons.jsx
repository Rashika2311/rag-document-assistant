// Small inline icons, so there are no image files to manage.
const base = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };

export const Logo = () => (
  <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
    <path d="M6 3h11l6 6v16H6z" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
    <path d="M17 3v6h6" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
    <rect x="9" y="14" width="11" height="4" rx="1" fill="var(--mark)" />
    <path d="M9 21h8" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
export const UploadIcon = () => (<svg {...base}><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>);
export const FileIcon = () => (<svg {...base}><path d="M6 3h8l5 5v13H6zM14 3v5h5" /></svg>);
export const TrashIcon = () => (<svg {...base} width="18" height="18"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>);
export const SendIcon = () => (<svg {...base}><path d="M4 12l16-8-6 16-3-7z" /></svg>);
export const BackIcon = () => (<svg {...base} width="18" height="18"><path d="M15 5l-7 7 7 7" /></svg>);
export const ThumbUp = ({ filled }) => (<svg {...base} width="17" height="17" fill={filled ? "currentColor" : "none"}><path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2 3l-.5 3H19a2 2 0 012 2.3l-1 6A2 2 0 0118 20H7" /></svg>);
export const ThumbDown = ({ filled }) => (<svg {...base} width="17" height="17" fill={filled ? "currentColor" : "none"}><path d="M17 13V4h3v9zM17 13l-4 7c-1.5 0-2.5-1-2-3l.5-3H5a2 2 0 01-2-2.3l1-6A2 2 0 016 4h11" /></svg>);
