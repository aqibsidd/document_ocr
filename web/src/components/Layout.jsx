import { NavLink } from "react-router-dom";

const navItems = [
  { to: "/", label: "Upload", end: true },
  { to: "/documents", label: "Documents" },
  { to: "/search", label: "Search" },
];

export default function Layout({ children }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">Document OCR</div>
        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="app-main">
        <header className="app-header">
          <h1>Document OCR</h1>
        </header>
        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}
