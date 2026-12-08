import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider, ToastProvider, AuthProvider, CartProvider } from './context';
import { AppRoutes } from './router';
import ScrollToTop from './components/common/ScrollToTop';

/**
 * Ứng dụng Gốm Sứ Nghệ Thuật Hữu Nhật - Cấu trúc tầng Providers & Routing chuẩn mực Clean Code
 */
export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <AppRoutes />
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
