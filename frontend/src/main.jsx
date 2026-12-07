import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import './App.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Suraksha Setu render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ minHeight: '100vh', padding: '40px', background: '#07182a', color: '#fff', fontFamily: 'Arial, sans-serif' }}>
          <h1>Suraksha Setu could not load</h1>
          <p>A frontend error occurred. Copy this message and send it for debugging:</p>
          <pre style={{ whiteSpace: 'pre-wrap', padding: '16px', background: '#142b42', borderRadius: '8px' }}>
            {this.state.error.stack || this.state.error.message}
          </pre>
          <button onClick={() => window.location.reload()} style={{ padding: '10px 16px', cursor: 'pointer' }}>
            Reload application
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Missing #root element. Check frontend/index.html.');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
