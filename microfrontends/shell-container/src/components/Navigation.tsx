import '../App.css';

export default function App() {
  return (
    <div className="app">
      <header className="header">
        <nav className="navbar">
          <div className="logo">
            <span>🚀 SGAS</span>
          </div>
          <ul className="nav-links">
            <li>
              <a href="/">Home</a>
            </li>
            <li>
              <a href="/login">Login</a>
            </li>
            <li>
              <a href="/profile">Profile</a>
            </li>
          </ul>
        </nav>
      </header>
    </div>
  );
}
