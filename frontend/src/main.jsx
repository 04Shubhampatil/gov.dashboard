import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import './index.css';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { GpProvider } from './context/GpContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ConfirmProvider } from './components/ui';

function ThemedToaster() {
  const { theme } = useTheme();
  return <Toaster theme={theme} position="top-right" richColors closeButton toastOptions={{ className: 'font-sans' }} />;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <GpProvider>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </GpProvider>
        </AuthProvider>
      </BrowserRouter>
      <ThemedToaster />
    </ThemeProvider>
  </React.StrictMode>
);
