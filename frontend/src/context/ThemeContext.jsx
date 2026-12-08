import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';

/**
 * Xác định giao diện tự động theo giờ địa phương của người dùng:
 * - 06:00 đến 17:59 (6 <= hour < 18): Ban ngày -> Giao diện Sáng ('light')
 * - 18:00 đến 05:59: Ban đêm -> Giao diện Tối than nung ('dark')
 */
export const getAutoThemeByTime = () => {
  const currentHour = new Date().getHours();
  return currentHour >= 6 && currentHour < 18 ? 'light' : 'dark';
};

const ThemeContext = createContext({
  theme: 'dark',
  isDark: true,
  isAuto: true,
  themeMode: 'auto',
  toggleTheme: () => {},
  setTheme: () => {},
  resetToAuto: () => {},
});

export const ThemeProvider = ({ children }) => {
  // Trạng thái chế độ: 'auto' (mặc định theo giờ) hoặc 'manual' (người dùng tự chọn)
  const [themeMode, setThemeMode] = useState(() => {
    try {
      return localStorage.getItem('ceramic_theme_mode') || 'auto';
    } catch {
      return 'auto';
    }
  });

  const [theme, setThemeState] = useState(() => {
    try {
      const mode = localStorage.getItem('ceramic_theme_mode');
      const storedTheme = localStorage.getItem('ceramic_theme');
      // Nếu người dùng đã chủ động chọn thủ công trước đó, tôn trọng lựa chọn thủ công
      if (mode === 'manual' && (storedTheme === 'light' || storedTheme === 'dark')) {
        return storedTheme;
      }
    } catch {
      // Bỏ qua lỗi truy cập localStorage
    }
    // Mặc định quét theo giờ thực tế máy khách
    return getAutoThemeByTime();
  });

  const isDark = theme === 'dark';
  const isAuto = themeMode === 'auto';

  // Đồng bộ class trên thẻ html và lưu cấu hình
  useEffect(() => {
    const root = document.documentElement;

    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    try {
      localStorage.setItem('ceramic_theme', theme);
    } catch {
      // Ignore localStorage errors
    }
  }, [theme]);

  // Theo dõi thời gian thực nếu đang ở chế độ 'auto' (tự động chuyển khi bước qua mốc 6h hoặc 18h)
  useEffect(() => {
    if (themeMode !== 'auto') return;

    const checkSchedule = () => {
      const scheduledTheme = getAutoThemeByTime();
      setThemeState((current) => (current !== scheduledTheme ? scheduledTheme : current));
    };

    // Kiểm tra định kỳ mỗi 30 giây
    const intervalId = setInterval(checkSchedule, 30000);

    // Kiểm tra ngay khi người dùng quay lại tab trình duyệt
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkSchedule();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [themeMode]);

  // Khi người dùng bấm đổi giao diện -> Chuyển sang chế độ thủ công (manual)
  const toggleTheme = useCallback(() => {
    setThemeMode('manual');
    try {
      localStorage.setItem('ceramic_theme_mode', 'manual');
    } catch {
      // Ignore localStorage errors
    }
    setThemeState((current) => (current === 'dark' ? 'light' : 'dark'));
  }, []);

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme === 'light' || nextTheme === 'dark') {
      setThemeMode('manual');
      try {
        localStorage.setItem('ceramic_theme_mode', 'manual');
      } catch {
        // Ignore localStorage errors
      }
      setThemeState(nextTheme);
    }
  }, []);

  // Trở về chế độ tự động theo giờ
  const resetToAuto = useCallback(() => {
    setThemeMode('auto');
    try {
      localStorage.removeItem('ceramic_theme_mode');
    } catch {
      // Ignore localStorage errors
    }
    setThemeState(getAutoThemeByTime());
  }, []);

  const value = useMemo(
    () => ({
      theme,
      isDark,
      isAuto,
      themeMode,
      toggleTheme,
      setTheme,
      resetToAuto,
    }),
    [theme, isDark, isAuto, themeMode, toggleTheme, setTheme, resetToAuto]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export default ThemeContext;
